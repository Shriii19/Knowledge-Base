import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openWorkspace } from '../src/config/workspace.js';
import { createKnowledgeStore } from '../src/config/knowledge-store.js';
import { createOperatorStore } from '../src/config/operator-store.js';
import { openSqliteDocuments } from '../src/config/sqlite-documents.js';
import { writeStarterLibrary } from '../src/config/starter-library.js';
import { articleSchema } from '../src/validators/knowledge.js';
import { commandSchema } from '../src/validators/operator.js';
import { createApp } from '../src/app.js';

test('first-run local library is editable, and guide changes and case outcomes survive reopening', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'support-workspace-'));
  const filename = join(directory, 'workspace.sqlite');
  let workspace = await openWorkspace({ filename });
  t.after(async () => {
    await workspace.close();
    await unlink(filename);
    await rmdir(directory);
  });
  const initial = await workspace.knowledge.listArticles();
  assert.equal(initial.length, 4);
  assert.ok(initial.every((article) => article.status === 'published' && articleSchema.safeParse(article.content).success));
  assert.ok(initial.every((article) => article.content.steps.length >= 4));
  const commands = await workspace.operator.listCommands();
  assert.deepEqual(new Set(commands.map((command) => command.platform)), new Set(['PowerShell', 'CMD']));
  for (const { name, command, description, platform, tags } of commands) {
    assert.ok(commandSchema.safeParse({ name, command, description, platform, tags }).success);
  }
  const [wifi] = initial;
  assert.deepEqual(wifi.content.steps.map((step) => step.path), [undefined, undefined, 'yes', 'yes', 'no', 'no', undefined]);
  for (const guide of initial.slice(1)) assert.equal(guide.content.decision, undefined);
  const session = await workspace.operator.createSession({ article_id: wifi.id, client_ref: 'LAB-001', problem: 'Wi-Fi is unavailable.' });
  await Promise.all(['Radio enabled.', 'Web access restored.'].map((result) =>
    workspace.operator.addDiagnostic(session.id, { result, notes: '', issue_resolved: true })));
  await workspace.operator.completeSession(session.id);
  await workspace.knowledge.transition(wifi.id, 'archive');
  await Promise.all([
    workspace.operator.archiveCommand(commands[0].id),
    workspace.operator.saveCommand(commands[0].id, { ...commands[0], description: 'Updated instructions' })
  ]);
  await workspace.operator.saveSettings({ workspace_name: 'Support Lab' });
  const newArticles = await Promise.all(['one', 'two'].map((slug) =>
    workspace.knowledge.saveArticle(null, { ...wifi.content, slug })));
  assert.deepEqual(newArticles.map((article) => article.id), ['KB-0005', 'KB-0006']);
  await workspace.close();
  workspace = await openWorkspace({ filename });

  assert.equal((await workspace.knowledge.listArticles()).length, 6);
  assert.equal((await workspace.knowledge.getArticle(wifi.id)).status, 'archived');
  assert.equal((await workspace.knowledge.getHistory(wifi.id)).length, 2);
  assert.equal((await workspace.operator.getSettings()).workspace_name, 'Support Lab');
  assert.equal((await workspace.operator.listCommands()).length, commands.length - 1);
  const saved = await workspace.operator.getSession(session.id);
  assert.equal(saved.diagnostics.length, 2);
  assert.equal(saved.status, 'completed');
  assert.equal(saved.issue_resolved, true);
  assert.equal((await workspace.operator.getReports()).resolved_sessions, 1);
});

// Create the record layout of a first-release seed, including its immutable
// publication event. Each test uses its own file and keeps the original snapshot.
async function legacyWifiWorkspace(t) {
  const directory = await mkdtemp(join(tmpdir(), 'wifi-rollout-'));
  const filename = join(directory, 'workspace.sqlite');
  const db = openSqliteDocuments(filename);
  t.after(async () => {
    await db.close();
    await unlink(filename);
    await rmdir(directory);
  });
  const knowledge = createKnowledgeStore(db);
  await knowledge.initialize(writeStarterLibrary);
  const ref = db.collection('articles').doc('KB-0001');
  const seeded = (await ref.get()).data();
  const { decision, ...content } = seeded.content;
  content.steps = content.steps.filter((step) => !step.path);
  const original = { ...seeded, content, published: { ...seeded.published, content } };
  const history = db.collection('article_history');
  const [event] = (await history.where('article_id', '==', ref.id).get()).docs;
  await ref.set(original);
  await history.doc(event.id).update({ snapshot: original });
  return { db, filename, knowledge, original };
}

test('startup upgrades only the untouched Wi-Fi publication once and keeps existing case and history snapshots', async (t) => {
  const { filename, db, original } = await legacyWifiWorkspace(t);
  const operator = createOperatorStore(db);
  const oldCase = await operator.createSession({ article_id: original.id, client_ref: 'Fixture' });
  await operator.updateSession(oldCase.id, { completed_steps: [1] });
  const originalCase = await operator.getSession(oldCase.id);
  const upgraded = await openWorkspace({ filename });
  try {
    const guide = await upgraded.knowledge.getArticle(original.id);
    assert.equal(guide.version, 2);
    assert.equal(guide.published.version, 2);
    assert.deepEqual(guide.content, guide.published.content);
    assert.equal(articleSchema.safeParse(guide.content).success, true);
    assert.deepEqual(guide.content.steps.map((step) => step.path), [undefined, undefined, 'yes', 'yes', 'no', 'no', undefined]);
    assert.deepEqual(guide.status_history[0], original.status_history[0]);
    const history = await upgraded.knowledge.getHistory(original.id);
    assert.equal(history.length, 2);
    assert.deepEqual(history.find((event) => event.snapshot.version === 1).snapshot, original);
    assert.deepEqual(await upgraded.operator.getSession(oldCase.id), originalCase);
  } finally { await upgraded.close(); }
  const reopened = await openWorkspace({ filename });
  try {
    assert.equal((await reopened.knowledge.getArticle(original.id)).version, 2);
    assert.equal((await reopened.knowledge.getHistory(original.id)).length, 2);
  } finally { await reopened.close(); }
});

test('starter rollout preserves a user edit even when the legacy starter version and status still match', async (t) => {
  const { filename, db, knowledge, original } = await legacyWifiWorkspace(t);
  const content = { ...original.content, verification: ['Retest the lab workstation.'] };
  const ref = db.collection('articles').doc(original.id);
  await ref.update({ content });
  const openAndCheck = async () => {
    const before = await knowledge.getArticle(original.id);
    const history = await knowledge.getHistory(original.id);
    const workspace = await openWorkspace({ filename });
    try {
      assert.deepEqual(await workspace.knowledge.getArticle(original.id), before);
      assert.deepEqual(await workspace.knowledge.getHistory(original.id), history);
    } finally { await workspace.close(); }
  };
  await openAndCheck();
  await knowledge.saveArticle(original.id, content);
  await openAndCheck();
});

test('default loopback origins and exact configured origin work for browser writes', async () => {
  for (const corsOrigin of [undefined, 'http://localhost:5173']) {
    const app = createApp({ operator: { saveSettings: async (settings) => settings, checkConnection: async () => {} }, corsOrigin, storage: 'sqlite' });
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const api = 'http://127.0.0.1:' + server.address().port + '/api';
    try {
      assert.deepEqual(await (await fetch(api + '/health/database')).json(), { status: 'connected', storage: 'sqlite' });
      for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173', 'http://127.0.0.1:9000', 'https://outside.example']) {
        const allowed = corsOrigin ? origin === corsOrigin : origin.endsWith(':5173');
        const response = await fetch(api + '/settings', {
          method: 'PUT',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ workspace_name: 'Local desk' })
        });
        assert.equal(response.status, allowed ? 200 : 403);
        assert.equal(response.headers.get('access-control-allow-origin'), allowed ? origin : null);
      }
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
});
