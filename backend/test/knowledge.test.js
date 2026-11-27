import test from 'node:test';
import assert from 'node:assert/strict';
import { createKnowledgeStore } from '../src/config/knowledge-store.js';
import { createApp } from '../src/app.js';
import { articleSchema } from '../src/validators/knowledge.js';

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
const user = (id, role) => ({ id, role, is_active: true, full_name: id });
function setup() {
  const db = fakeFirestore();
  for (const [id, role] of [['admin', 'ADMIN'], ['editor', 'EDITOR'], ['tech', 'TECHNICIAN']]) db.seed('users', id, user(id, role));
  return { db, knowledge: createKnowledgeStore(db) };
}

test('category guards, review workflow and approved revision visibility', async () => {
  const { db, knowledge } = setup();
  await Promise.all([knowledge.initialize(), knowledge.initialize()]);
  assert.equal((await knowledge.listCategories('ADMIN')).length, 9);
  const [first, second] = await Promise.all([
    knowledge.saveArticle('editor', null, content()),
    knowledge.saveArticle('editor', null, content('Second'))
  ]);
  assert.equal(first.id, 'KB-0001');
  assert.equal(second.id, 'KB-0002');
  assert.equal(await knowledge.getArticle(first.id, user('tech', 'TECHNICIAN')), null);
  await assert.rejects(knowledge.removeCategory('admin', 'windows-os', false), { code: 'CATEGORY_IN_USE' });
  await assert.rejects(knowledge.saveCategory('tech', null, { name: 'No', description: '', icon: '', parent_id: null }), { code: 'FORBIDDEN' });
  await knowledge.transition('editor', first.id, 'submit', '');
  await assert.rejects(knowledge.transition('editor', first.id, 'approve', ''), { code: 'FORBIDDEN' });
  await assert.rejects(knowledge.transition('admin', first.id, 'request_changes', ''), { code: 'NOTE_REQUIRED' });
  const published = await knowledge.transition('admin', first.id, 'approve', 'Looks good');
  assert.equal(published.version, 1);
  assert.equal((await knowledge.getArticle(first.id, user('tech', 'TECHNICIAN'))).content.title, 'Original');
  await knowledge.saveArticle('editor', first.id, content('Revised'));
  await knowledge.transition('editor', first.id, 'submit', '');
  const visible = await knowledge.getArticle(first.id, user('tech', 'TECHNICIAN'));
  assert.equal(visible.content.title, 'Original');
  assert.equal(visible.status, 'published');
  assert.equal(visible.status_history, undefined);
  await knowledge.transition('admin', first.id, 'request_changes', 'Please clarify');
  const draft = await knowledge.getArticle(first.id, user('editor', 'EDITOR'));
  assert.equal(draft.approval_note, 'Please clarify');
  await knowledge.saveArticle('editor', first.id, content('Revised'));
  await knowledge.transition('editor', first.id, 'submit', '');
  await knowledge.transition('admin', first.id, 'approve', '');
  assert.equal((await knowledge.getArticle(first.id, user('tech', 'TECHNICIAN'))).content.title, 'Revised');
  assert.equal((await knowledge.getHistory(first.id)).length, 9);
  await knowledge.transition('admin', first.id, 'archive', '');
  await knowledge.transition('admin', second.id, 'archive', '');
  await knowledge.removeCategory('admin', 'windows-os', true);
  assert.equal((await knowledge.listCategories('TECHNICIAN')).some((item) => item.id === 'windows-os'), false);
  db.seed('users', 'admin', user('admin', 'EDITOR'));
  await assert.rejects(knowledge.removeCategory('admin', 'networking', true), { code: 'FORBIDDEN' });
});

test('authors and revision editors cannot review their own submissions', async () => {
  const { knowledge } = setup();
  await knowledge.initialize();
  const item = await knowledge.saveArticle('admin', null, content());
  await knowledge.transition('admin', item.id, 'submit', '');
  await assert.rejects(knowledge.transition('admin', item.id, 'approve', ''), { code: 'SELF_APPROVAL' });
  await assert.rejects(knowledge.transition('admin', item.id, 'request_changes', 'fix'), { code: 'SELF_APPROVAL' });
});

test('nested categories validate ancestry and serialize against article creation', async () => {
  const { knowledge } = setup();
  await knowledge.initialize();
  const parent = await knowledge.saveCategory('admin', null, { name: 'Desktop', description: '', icon: 'folder', parent_id: 'windows-os' });
  const child = await knowledge.saveCategory('admin', null, { name: 'Updates', description: '', icon: 'folder', parent_id: parent.id });
  await assert.rejects(knowledge.removeCategory('admin', parent.id, true), { code: 'CATEGORY_CHILDREN' });
  await assert.rejects(knowledge.saveArticle('editor', null, { ...content(), category_id: 'networking', subcategory_id: child.id }), { code: 'INVALID_CATEGORY' });
  const [created, archived] = await Promise.allSettled([
    knowledge.saveArticle('editor', null, { ...content(), subcategory_id: child.id }),
    knowledge.removeCategory('admin', child.id, true)
  ]);
  assert.equal(created.status, 'fulfilled');
  assert.equal(archived.status, 'rejected');
  assert.equal(archived.reason.code, 'CATEGORY_IN_USE');
  assert.equal((await knowledge.listCategories('ADMIN')).find((item) => item.id === child.id).article_count, 1);
  assert.equal((await knowledge.listCategories('TECHNICIAN')).find((item) => item.id === child.id).article_count, 0);
  await assert.rejects(knowledge.saveArticle('editor', null, content()), { code: 'DUPLICATE_SLUG' });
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

test('API protects article and category operations by live role', async () => {
  const { knowledge, db } = setup();
  await knowledge.initialize();
  const identity = { async verifyIdToken(token) { return { uid: token, auth_time: 100 }; } };
  const store = { async getUser(id) { return (await db.collection('users').doc(id).get()).data(); }, async checkConnection() {} };
  const server = createApp({ identity, store, knowledge }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/api`;
    const request = (path, token, method = 'GET', body) => fetch(url + path, { method, headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
    assert.equal((await request('/categories', 'tech', 'POST', { name: 'x', description: '', icon: '', parent_id: null })).status, 403);
    assert.equal((await request('/articles', 'tech', 'POST', content())).status, 403);
    const created = await request('/articles', 'editor', 'POST', content());
    assert.equal(created.status, 201);
    assert.equal((await request('/articles/KB-0001', 'tech')).status, 404);
    assert.equal((await request('/articles/KB-0001/history', 'tech')).status, 403);
    assert.equal((await request('/articles/KB-0001/submit', 'editor', 'POST', { note: '' })).status, 200);
    assert.equal((await request('/articles/KB-0001/approve', 'editor', 'POST', { note: '' })).status, 403);
    assert.equal((await request('/articles/KB-0001/approve', 'admin', 'POST', { note: '' })).status, 200);
    assert.equal((await request('/articles/KB-0001', 'tech')).status, 200);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
