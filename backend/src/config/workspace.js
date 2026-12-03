import { fileURLToPath } from 'node:url';
import { createKnowledgeStore } from './knowledge-store.js';
import { createOperatorStore } from './operator-store.js';

export async function openWorkspace({ projectId, filename } = {}) {
  if (projectId) {
    const { createFirebase } = await import('./firebase.js');
    const { operator, knowledge } = createFirebase(projectId);
    await knowledge.initialize();
    return { operator, knowledge, storage: 'firestore' };
  }

  const { openSqliteDocuments } = await import('./sqlite-documents.js');
  const { writeStarterLibrary, upgradeStarterWifi } = await import('./starter-library.js');
  const db = openSqliteDocuments(filename || fileURLToPath(new URL('../../data/workspace.sqlite', import.meta.url)));
  try {
    const knowledge = createKnowledgeStore(db);
    await knowledge.initialize(writeStarterLibrary, upgradeStarterWifi);
    return { knowledge, operator: createOperatorStore(db), storage: 'sqlite', close: () => db.close() };
  } catch (error) {
    await db.close();
    throw error;
  }
}
