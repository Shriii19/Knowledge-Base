import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateArticleStatuses } from '../src/scripts/migrate-local-operator.js';

function fakeFirestore(articles) {
  const updated = [];
  return {
    updated,
    collection() {
      return {
        async get() {
          return {
            docs: Object.entries(articles).map(([id, data]) => ({
              id,
              ref: { id },
              data: () => structuredClone(data)
            }))
          };
        }
      };
    },
    batch() {
      const changes = [];
      return {
        update(ref, data) { changes.push({ id: ref.id, data }); },
        async commit() {
          for (const change of changes) {
            Object.assign(articles[change.id], change.data);
            updated.push(change);
          }
        }
      };
    }
  };
}

test('migration maps old review statuses and preserves other article data', async () => {
  const articles = {
    'KB-1': { status: 'pending_review', content: { title: 'Review me' }, status_history: [{ status: 'pending_review' }] },
    'KB-2': { status: 'changes_requested', content: { title: 'Keep history' } },
    'KB-3': { status: 'published', content: { title: 'Published' } }
  };
  const db = fakeFirestore(articles);
  assert.equal(await migrateArticleStatuses(db), 2);
  assert.equal(articles['KB-1'].status, 'draft');
  assert.deepEqual(articles['KB-1'].content, { title: 'Review me' });
  assert.deepEqual(articles['KB-1'].status_history, [{ status: 'pending_review' }]);
  assert.equal(articles['KB-2'].status, 'draft');
  assert.equal(articles['KB-3'].status, 'published');
});

test('migration rejects unknown statuses before writing any article', async () => {
  const articles = {
    'KB-1': { status: 'draft' },
    'KB-2': { status: 'needs_review' }
  };
  const db = fakeFirestore(articles);
  await assert.rejects(migrateArticleStatuses(db), /Unknown article status on KB-2/);
  assert.equal(db.updated.length, 0);
  assert.equal(articles['KB-1'].status, 'draft');
});
