import test from 'node:test';
import assert from 'node:assert/strict';
import { createKnowledgeStore } from '../src/config/knowledge-store.js';
import { createApp } from '../src/app.js';
import { articleSchema } from '../src/validators/knowledge.js';
import { openSqliteDocuments } from '../src/config/sqlite-documents.js';

function fakeFirestore() {
  const docs = new Map();
  let serial = Promise.resolve();
  let sequence = 0;
  const snapshot = (ref) => {
    if (ref.kind === 'doc') return { id: ref.id, exists: docs.has(ref.key), data: () => structuredClone(docs.get(ref.key)) };
    const values = [...docs.entries()].filter(([key, value]) => key.startsWith(`${ref.name}/`) &&
      (!ref.filter || value[ref.filter.field] === ref.filter.value));
    return { docs: values.map(([key, value]) => ({ id: key.split('/')[1], data: () => structuredClone(value) })) };
  };
  return {
    collection(name) {
      return {
        kind: 'collection', name,
        doc(id = `auto${++sequence}`) { return { kind: 'doc', name, id, key: `${name}/${id}`, get() { return Promise.resolve(snapshot(this)); } }; },
        get() { return Promise.resolve(snapshot(this)); },
        where(field, _op, value) { return { kind: 'collection', name, filter: { field, value }, get() { return Promise.resolve(snapshot(this)); } }; }
      };
    },
    runTransaction(callback) {
      const run = serial.then(async () => {
        const writes = [];
        const tx = {
          get: async (ref) => snapshot(ref),
          create(ref, value) { writes.push(() => { if (docs.has(ref.key)) throw new Error('Already exists'); docs.set(ref.key, structuredClone(value)); }); },
          set(ref, value) { writes.push(() => docs.set(ref.key, structuredClone(value))); },
          update(ref, value) { writes.push(() => docs.set(ref.key, { ...docs.get(ref.key), ...structuredClone(value) })); },
          delete(ref) { writes.push(() => docs.delete(ref.key)); }
        };
        const result = await callback(tx);
        writes.forEach((write) => write());
        return result;
      });
      serial = run.catch(() => {});
      return run;
    },
    seed(name, id, data) { docs.set(`${name}/${id}`, data); }
  };
}
const rich = { type: 'doc', content: [{ type: 'paragraph' }] };
const content = (title = 'Original') => ({
  title, slug: title.toLowerCase(), short_description: '', category_id: 'windows-os', subcategory_id: null,
  problem: rich, symptoms: [], causes: [], operating_systems: [], prerequisites: [], tools: [],
  steps: [{ content: rich, commands: ['one\ntwo'], expected_outputs: ['ok'], warnings: [], information: [], checklist: [] }],
  resolution: rich, verification: [], tags: [], related_article_ids: []
});
function setup() {
  const db = fakeFirestore();
  return { db, knowledge: createKnowledgeStore(db) };
}

test('category guards, simple article statuses and history preservation', async () => {
  const { db, knowledge } = setup();
  await Promise.all([knowledge.initialize(), knowledge.initialize()]);
  assert.equal((await knowledge.listCategories()).length, 9);
  const [first, second] = await Promise.all([
    knowledge.saveArticle(null, content()),
    knowledge.saveArticle(null, content('Second'))
  ]);
  assert.equal(first.id, 'KB-0001');
  assert.equal(second.id, 'KB-0002');
  assert.equal((await knowledge.getArticle(first.id)).status, 'draft');
  await assert.rejects(knowledge.removeCategory('windows-os', false), { code: 'CATEGORY_IN_USE' });
  const published = await knowledge.transition(first.id, 'publish');
  assert.equal(published.version, 1);
  await knowledge.saveArticle(first.id, content('Revised'));
  assert.equal((await knowledge.getArticle(first.id)).status, 'draft');
  assert.equal((await knowledge.getArticle(first.id)).content.title, 'Revised');
  await knowledge.transition(first.id, 'publish');
  assert.equal((await knowledge.getArticle(first.id)).status, 'published');
  assert.equal((await knowledge.getHistory(first.id)).length, 4);
  await knowledge.transition(first.id, 'archive');
  await knowledge.transition(second.id, 'archive');
  assert.equal((await knowledge.getArticle(first.id)).status, 'archived');
  assert.equal((await knowledge.getArticle(second.id)).status, 'archived');
  await knowledge.removeCategory('windows-os', true);
  assert.equal((await knowledge.listCategories()).find((item) => item.id === 'windows-os').archived, true);
});

test('nested categories validate ancestry and serialize against article creation', async () => {
  const { knowledge } = setup();
  await knowledge.initialize();
  const parent = await knowledge.saveCategory(null, { name: 'Desktop', description: '', icon: 'folder', parent_id: 'windows-os' });
  const child = await knowledge.saveCategory(null, { name: 'Updates', description: '', icon: 'folder', parent_id: parent.id });
  await assert.rejects(knowledge.removeCategory(parent.id, true), { code: 'CATEGORY_CHILDREN' });
  await assert.rejects(knowledge.saveArticle(null, { ...content(), category_id: 'networking', subcategory_id: child.id }), { code: 'INVALID_CATEGORY' });
  const [created, archived] = await Promise.allSettled([
    knowledge.saveArticle(null, { ...content(), subcategory_id: child.id }),
    knowledge.removeCategory(child.id, true)
  ]);
  assert.equal(created.status, 'fulfilled');
  assert.equal(archived.status, 'rejected');
  assert.equal(archived.reason.code, 'CATEGORY_IN_USE');
  assert.equal((await knowledge.listCategories()).find((item) => item.id === child.id).article_count, 1);
  await assert.rejects(knowledge.saveArticle(null, content()), { code: 'DUPLICATE_SLUG' });
});

test('category counts follow the current guide while its published reference stays protected', async () => {
  const { knowledge } = setup();
  await knowledge.initialize();
  const guide = await knowledge.saveArticle(null, content());
  await knowledge.transition(guide.id, 'publish');
  await knowledge.saveArticle(guide.id, { ...content(), category_id: 'networking' });
  const categories = await knowledge.listCategories();
  assert.equal(categories.find((item) => item.id === 'windows-os').article_count, 0);
  assert.equal(categories.find((item) => item.id === 'networking').article_count, 1);
  await assert.rejects(knowledge.removeCategory('windows-os', true), { code: 'CATEGORY_IN_USE' });
});

test('article validation supports linear guides or a decision with steps for both answers', () => {
  const linear = content();
  assert.deepEqual(articleSchema.parse(linear), linear);
  const step = linear.steps[0];
  const decision = { question: ' Can another device connect? ', yes_path: 'Client PC', no_path: 'Network' };
  const steps = [step, { ...step, path: 'yes' }, { ...step, path: 'no' }, step];
  const parsed = articleSchema.parse({ ...linear, decision, steps });
  assert.equal(parsed.decision.question, 'Can another device connect?');
  assert.deepEqual(parsed.steps.map((item) => item.path), [undefined, 'yes', 'no', undefined]);
  for (const value of [
    { ...linear, steps },
    { ...linear, decision },
    { ...linear, decision, steps: [steps[1]] },
    { ...linear, decision, steps: [steps[2]] },
    { ...linear, decision, steps: [...steps, { ...step, path: 'maybe' }] },
    ...Object.keys(decision).map((key) => ({ ...linear, steps, decision: { ...decision, [key]: '  ' } }))
  ]) assert.equal(articleSchema.safeParse(value).success, false);
});

test('article validation rejects executable rich content and malformed steps', () => {
  assert.equal(articleSchema.safeParse(content()).success, true);
  assert.equal(articleSchema.safeParse({ ...content(), problem: { type: 'doc', content: [{ type: 'script', text: 'alert(1)' }] } }).success, false);
  assert.equal(articleSchema.safeParse({ ...content(), problem: { type: 'doc', content: [{ type: 'text', text: 'invalid' }] } }).success, false);
  assert.equal(articleSchema.safeParse({ ...content(), steps: 'unstructured' }).success, false);
  const command = '  echo test\n\n';
  const parsed = articleSchema.parse({ ...content(), steps: [{ ...content().steps[0], commands: [command] }] });
  assert.equal(parsed.steps[0].commands[0], command);
  assert.equal(articleSchema.safeParse({ ...content(), problem: { type: 'doc', content: [{ type: 'orderedList', attrs: { start: 1, type: null }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Test' }] }] }] }] } }).success, true);
});

test('archived references can be repaired while preserving old guide content and revision history', async (t) => {
  const db = openSqliteDocuments(':memory:');
  t.after(() => db.close());
  const knowledge = createKnowledgeStore(db);
  await knowledge.initialize();
  const linked = await knowledge.saveArticle(null, content('Linked'));
  const categoryFields = { name: 'Diagnostics', description: '', icon: 'folder', parent_id: 'windows-os' };
  const category = await knowledge.saveCategory(null, categoryFields);
  const paragraph = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const list = (type, attrs) => ({ type, ...(attrs && { attrs }), content: [{ type: 'listItem', content: [paragraph('Checklist entry')] }] });
  const richProblem = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Observed symptoms' }] },
    { type: 'paragraph', content: [
      { type: 'text', text: 'Selected', marks: [{ type: 'bold' }, { type: 'italic' }] },
      { type: 'hardBreak' }, { type: 'text', text: 'Older', marks: [{ type: 'strike' }] },
      { type: 'text', text: 'command', marks: [{ type: 'code' }] }
    ] },
    { type: 'blockquote', content: [paragraph('Client report')] },
    list('orderedList', { start: 3, type: null }), list('bulletList'), { type: 'horizontalRule' },
    { type: 'codeBlock', attrs: { language: null }, content: [{ type: 'text', text: 'ipconfig /all' }] }
  ] };
  const original = articleSchema.parse({ ...content(), subcategory_id: category.id, related_article_ids: [linked.id], problem: richProblem });
  const guide = await knowledge.saveArticle(null, original);
  const published = await knowledge.transition(guide.id, 'publish');
  const oldEvent = { status: 'pending_review', actor_id: 'original-author', at: published.created_at, note: 'Review requested' };
  await db.collection('articles').doc(guide.id).update({
    author_id: 'original-author', reviewer_id: 'original-reviewer',
    status_history: [oldEvent, ...published.status_history]
  });
  await knowledge.saveCategory(category.id, { ...categoryFields, name: 'PC diagnostics' });
  await assert.rejects(knowledge.removeCategory(category.id, true), { code: 'CATEGORY_IN_USE' });
  await knowledge.transition(linked.id, 'archive');
  await assert.rejects(knowledge.saveArticle(guide.id, original), { code: 'INVALID_RELATED' });
  assert.deepEqual((await knowledge.getArticle(guide.id)).content, original);
  assert.equal((await knowledge.getHistory(guide.id)).length, 2);

  const unlinked = { ...original, related_article_ids: [] };
  await knowledge.saveArticle(guide.id, unlinked);
  await knowledge.transition(guide.id, 'archive');
  await knowledge.removeCategory(category.id, true);
  await knowledge.removeCategory(category.id, false);
  await assert.rejects(knowledge.transition(guide.id, 'publish'), { code: 'INVALID_TRANSITION' });
  await assert.rejects(knowledge.saveArticle(guide.id, unlinked), { code: 'INVALID_CATEGORY' });
  const repaired = { ...unlinked, subcategory_id: null };
  await knowledge.saveArticle(guide.id, repaired);
  const updated = await knowledge.transition(guide.id, 'publish');
  assert.equal(updated.version, 2);
  assert.deepEqual(updated.content, repaired);
  assert.deepEqual(updated.published.content.problem, richProblem);
  assert.deepEqual(updated.status_history[0], oldEvent);
  assert.equal(updated.author_id, 'original-author');
  assert.equal(updated.reviewer_id, 'original-reviewer');
  const history = await knowledge.getHistory(guide.id);
  assert.equal(history.length, 6);
  assert.ok(history.some((entry) => entry.snapshot.status === 'archived'));
  assert.ok(history.some((entry) => entry.snapshot.content.subcategory_id === category.id));
  for (const entry of history) assert.deepEqual(entry.snapshot.content.problem, richProblem);
});

test('API exposes only local operator knowledge operations without auth endpoints', async () => {
  const { knowledge } = setup();
  await knowledge.initialize();
  const server = createApp({ knowledge, operator: { async checkConnection() {} }, corsOrigin: 'http://localhost:5173' }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/api`;
    const request = (path, method = 'GET', body) => fetch(url + path, { method, headers: body && { 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) });
    assert.equal((await request('/categories', 'POST', { name: 'x', description: '', icon: '', parent_id: null })).status, 201);
    const created = await request('/articles', 'POST', content());
    assert.equal(created.status, 201);
    assert.equal((await request('/articles/KB-0001')).status, 200);
    assert.equal((await request('/articles/KB-0001/history')).status, 200);
    assert.equal((await request('/articles/KB-0001/publish', 'POST')).status, 200);
    assert.equal((await request('/articles/KB-0001/submit', 'POST')).status, 400);
    assert.equal((await request('/auth/me')).status, 404);
    assert.equal((await request('/users')).status, 404);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
