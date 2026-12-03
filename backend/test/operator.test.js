import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createOperatorStore } from '../src/config/operator-store.js';
import { openSqliteDocuments } from '../src/config/sqlite-documents.js';

function fakeFirestore() {
  const docs = new Map();
  let serial = 0;
  let pending = Promise.resolve();
  const snapshot = (ref) => {
    if (ref.kind === 'doc') {
      const value = docs.get(ref.key);
      return { id: ref.id, exists: value !== undefined, data: () => structuredClone(value) };
    }
    const values = [...docs.entries()].filter(([key, value]) => key.startsWith(`${ref.name}/`) &&
      (!ref.filter || value[ref.filter.field] === ref.filter.value));
    return {
      docs: values.map(([key, value]) => ({ id: key.split('/')[1], data: () => structuredClone(value) })),
      size: values.length
    };
  };
  const reference = (name, id) => ({
    kind: 'doc', name, id, key: `${name}/${id}`,
    get() { return Promise.resolve(snapshot(this)); },
    async set(value) { docs.set(this.key, structuredClone(value)); },
    async update(value) { docs.set(this.key, { ...docs.get(this.key), ...structuredClone(value) }); }
  });
  return {
    collection(name) {
      return {
        kind: 'collection', name,
        doc(id = `auto${++serial}`) { return reference(name, id); },
        get() { return Promise.resolve(snapshot(this)); },
        where(field, _op, value) {
          return { kind: 'collection', name, filter: { field, value }, get() { return Promise.resolve(snapshot(this)); } };
        }
      };
    },
    runTransaction(callback) {
      const run = pending.then(async () => {
        const writes = [];
        const tx = {
          get: async (ref) => snapshot(ref),
          create(ref, value) { writes.push(() => { if (docs.has(ref.key)) throw new Error('Already exists'); docs.set(ref.key, structuredClone(value)); }); },
          update(ref, value) { writes.push(() => docs.set(ref.key, { ...docs.get(ref.key), ...structuredClone(value) })); },
          set(ref, value) { writes.push(() => docs.set(ref.key, structuredClone(value))); }
        };
        const result = await callback(tx);
        writes.forEach((write) => write());
        return result;
      });
      pending = run.catch(() => {});
      return run;
    },
    seed(name, id, data) { docs.set(`${name}/${id}`, structuredClone(data)); }
  };
}

test('settings reads and saves return workspace fields and preserve unrelated stored metadata', async (t) => {
  const db = openSqliteDocuments(':memory:');
  t.after(() => db.close());
  const ref = db.collection('app_settings').doc('workspace');
  const operator = createOperatorStore(db);
  assert.deepEqual(await operator.getSettings(), { workspace_name: 'Service Desk' });
  const previous = { workspace_name: 'Training desk', updated_at: '2025-01-01T00:00:00.000Z' };
  const metadata = { import_batch: 'sample-1', preferences: { paper: 'A4' } };
  await ref.set({ ...previous, ...metadata });
  assert.deepEqual(await operator.getSettings(), previous);
  const saved = await operator.saveSettings({ workspace_name: 'Local desk' });
  assert.equal(new Date(saved.updated_at).toISOString(), saved.updated_at);
  assert.deepEqual(saved, { workspace_name: 'Local desk', updated_at: saved.updated_at });
  assert.deepEqual(await operator.getSettings(), saved);
  assert.deepEqual((await ref.get()).data(), { ...saved, ...metadata });
});

test('local operator APIs persist commands, sessions, diagnostics, reports, and settings', async () => {
  const db = fakeFirestore();
  db.seed('articles', 'KB-0001', { id: 'KB-0001', status: 'published', content: { title: 'Network issue' } });
  const operator = createOperatorStore(db);
  const server = createApp({ operator, knowledge: {}, corsOrigin: 'http://localhost:5173' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const request = (path, method = 'GET', body) => fetch(base + path, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) })
    });

    const command = await request('/commands', 'POST', {
      name: 'Check DNS', command: 'nslookup example.test', description: 'Resolve a hostname.',
      platform: 'Windows', tags: ['network']
    });
    assert.equal(command.status, 201);
    const commandId = (await command.json()).command.id;
    const updatedCommand = await request(`/commands/${commandId}`, 'PUT', {
      name: 'Check DNS', command: 'nslookup updated.test', description: 'Updated command.',
      platform: 'Windows', tags: ['network']
    });
    assert.equal(updatedCommand.status, 200);
    assert.equal((await request(`/commands/${commandId}/archive`, 'POST')).status, 204);
    assert.equal((await (await request('/commands')).json()).commands.length, 0);

    const started = await request('/sessions', 'POST', { article_id: 'KB-0001', client_ref: 'INC-44' });
    assert.equal(started.status, 201);
    const sessionId = (await started.json()).session.id;
    const added = await request(`/sessions/${sessionId}/diagnostics`, 'POST', {
      result: 'DNS lookup succeeded.', notes: 'Cache was flushed.', issue_resolved: true
    });
    assert.equal(added.status, 201);
    const session = await (await request(`/sessions/${sessionId}`)).json();
    assert.equal(session.session.diagnostics.length, 1);
    assert.equal(session.session.issue_resolved, true);

    assert.equal((await request(`/sessions/${sessionId}/complete`, 'POST')).status, 200);
    assert.equal((await request(`/sessions/${sessionId}/diagnostics`, 'POST', {
      result: 'Late entry', notes: '', issue_resolved: true
    })).status, 409);
    assert.equal((await request(`/sessions/${sessionId}`, 'PUT', {
      client_ref: 'INC-44', notes: 'Late edit', issue_resolved: true
    })).status, 409);
    const history = await (await request('/diagnostics')).json();
    assert.equal(history.diagnostics[0].client_ref, 'INC-44');
    assert.equal(history.diagnostics[0].session_status, 'completed');
    const report = await (await request('/reports')).json();
    assert.equal(report.reports.completed_sessions, 1);
    assert.equal(report.reports.resolved_sessions, 1);
    assert.equal(report.reports.diagnostic_records, 1);

    assert.equal((await request('/settings', 'PUT', { workspace_name: 'Home Lab' })).status, 200);
    assert.deepEqual((await (await request('/settings')).json()).settings.workspace_name, 'Home Lab');
    assert.equal((await request('/auth/me')).status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('sessions reject missing and archived articles', async () => {
  const db = fakeFirestore();
  db.seed('articles', 'KB-0002', { id: 'KB-0002', status: 'archived', content: { title: 'Old article' } });
  const operator = createOperatorStore(db);
  await assert.rejects(operator.createSession({ article_id: 'missing', client_ref: '' }), { code: 'INVALID_ARTICLE' });
  await assert.rejects(operator.createSession({ article_id: 'KB-0002', client_ref: '' }), { code: 'INVALID_ARTICLE' });
});

test('resolved fixes support older cases without case numbers, dates or client problem fields', async () => {
  const db = fakeFirestore();
  const legacy = {
    status: 'completed', issue_resolved: true, article_title: 'Printer offline',
    resolution: '  Reconnected the USB cable.  ', client_ref: 'Private fixture',
    notes: 'Fixture notes', guide_steps: [{ commands: ['fixture'] }]
  };
  db.seed('troubleshooting_sessions', 'legacy', legacy);
  db.seed('troubleshooting_sessions', 'nonboolean', { ...legacy, issue_resolved: 'true' });
  db.seed('troubleshooting_sessions', 'no-resolution', { ...legacy, resolution: null });
  db.seed('troubleshooting_sessions', 'object-resolution', { ...legacy, resolution: { note: 'Private fixture' } });
  const store = createOperatorStore(db);
  assert.deepEqual(await store.listResolvedFixes(), [{
    id: 'legacy', case_number: null, problem: 'Printer offline', article_title: 'Printer offline',
    resolution: 'Reconnected the USB cable.', completed_at: null
  }]);
});

test('later guide revisions cannot change a saved decision or impose one on a historical case', async () => {
  const db = fakeFirestore();
  const store = createOperatorStore(db);
  const article = { id: 'KB-0001', status: 'published' };
  const initial = { title: 'Wi-Fi guide', steps: [{ commands: ['ipconfig'] }] };
  const branched = { ...initial, decision: { question: 'Can another device connect?', yes_path: 'PC', no_path: 'Network' },
    steps: [{ path: 'yes', commands: ['ipconfig /all'] }, { path: 'no', commands: [] }] };
  db.seed('articles', article.id, { ...article, content: branched });
  db.seed('article_history', 'v1', { article_id: article.id, at: '2025-01-01', snapshot: { ...article, content: initial } });
  db.seed('troubleshooting_sessions', 'legacy', { id: 'legacy', article_id: article.id, created_at: '2025-05-01', status: 'active' });
  const old = await store.updateSession('legacy', { notes: 'Original checklist' });
  assert.deepEqual(old.guide_steps, initial.steps);
  assert.equal(old.guide_decision, undefined);
  const fresh = await store.createSession({ article_id: article.id, client_ref: '', branch_answer: 'yes' });
  db.seed('articles', article.id, { ...article, content: initial });
  const saved = await store.completeSession(fresh.id, { completed_steps: [0] });
  assert.deepEqual(saved.guide_decision, branched.decision);
  assert.deepEqual(saved.guide_steps, branched.steps);
  assert.equal(saved.branch_answer, 'yes');
});

test('the diagnostic timeline preserves entry order when multiple checks share a millisecond', async () => {
  const db = fakeFirestore();
  const at = '2026-01-01T00:00:00.000Z';
  db.seed('troubleshooting_sessions', 'case-1', {
    id: 'case-1', guide_steps: [], diagnostic_ids: ['second-key', 'first-key']
  });
  for (const id of ['first-key', 'second-key']) {
    db.seed('diagnostic_records', id, { id, session_id: 'case-1', created_at: at });
  }
  const result = await createOperatorStore(db).getSession('case-1');
  assert.deepEqual(result.diagnostics.map((record) => record.id), result.diagnostic_ids);
});

test('case numbers, guide snapshots, checklist edits and final outcomes survive independent requests', async () => {
  const db = fakeFirestore();
  const article = { id: 'KB-0001', status: 'published', content: { title: 'Wi-Fi', steps: [{ commands: ['ipconfig /all'] }, { commands: [] }] } };
  db.seed('articles', article.id, article);
  const store = createOperatorStore(db);
  const input = { article_id: article.id, client_ref: 'Device 1', problem: 'Wi-Fi is unavailable.' };
  const [first, second] = await Promise.all([store.createSession(input), store.createSession(input)]);
  assert.deepEqual([first.case_number, second.case_number], [1, 2]);
  db.seed('articles', article.id, { ...article, content: { title: 'Updated Wi-Fi guide', steps: [] } });
  assert.deepEqual((await store.getSession(first.id)).guide_steps, article.content.steps);
  await assert.rejects(store.updateSession(first.id, { completed_steps: [2] }), { code: 'INVALID_STEP' });
  const updated = await store.updateSession(first.id, { completed_steps: [1, 0, 0], expected_revision: 0 });
  assert.deepEqual(updated.completed_steps, [0, 1]);
  await assert.rejects(store.completeSession(first.id, { expected_revision: 0 }), { code: 'STALE_SESSION' });
  await store.addDiagnostic(first.id, { result: 'Internet restored', notes: 'Client confirmed.', issue_resolved: true, expected_revision: 1 });
  assert.equal((await store.getReports()).closed_resolved, 0);
  await store.completeSession(first.id, { issue_resolved: true, resolution: 'Client can connect.', expected_revision: 2 });
  await store.completeSession(second.id, { issue_resolved: false, resolution: 'Referred to network support.' });
  const resolved = await store.getSession(first.id);
  assert.equal(resolved.problem, input.problem);
  assert.equal(resolved.resolution, 'Client can connect.');
  assert.deepEqual(resolved.completed_steps, [0, 1]);
  assert.equal(resolved.diagnostics.length, 1);
  assert.equal((await store.getReports()).closed_resolved, 1);
  assert.equal((await store.getReports()).closed_unresolved, 1);
  assert.equal((await store.listSessions()).some((item) => 'guide_steps' in item), false);

  db.seed('troubleshooting_sessions', 'legacy', { id: 'legacy', article_id: article.id, status: 'active', notes: 'Existing notes' });
  const legacy = await store.updateSession('legacy', { resolution: 'Installed replacement adapter.' });
  assert.equal(legacy.notes, 'Existing notes');
  assert.deepEqual(legacy.guide_steps, []);
});
