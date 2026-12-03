import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { createFirebase } from '../config/firebase.js';

const statusMap = {
  draft: 'draft',
  pending_review: 'draft',
  changes_requested: 'draft',
  published: 'published',
  archived: 'archived'
};

export async function migrateArticleStatuses(db) {
  const collection = db.collection('articles');
  const snapshot = await collection.get();
  const changes = snapshot.docs.map((doc) => {
    const article = doc.data();
    const status = statusMap[article.status];
    if (!status) throw new Error(`Unknown article status on ${doc.id}; no documents were changed.`);
    return status === article.status ? null : { ref: doc.ref, status };
  }).filter(Boolean);

  for (let offset = 0; offset < changes.length; offset += 500) {
    const batch = db.batch();
    for (const change of changes.slice(offset, offset + 500)) batch.update(change.ref, { status: change.status });
    await batch.commit();
  }
  return changes.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { db } = createFirebase();
  const changed = await migrateArticleStatuses(db);
  console.log(`Migrated ${changed} article status${changed === 1 ? '' : 'es'}; article content, article_history, users, and legacy status history were preserved.`);
}
