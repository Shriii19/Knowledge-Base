import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createKnowledgeStore } from './knowledge-store.js';
import { createOperatorStore } from './operator-store.js';

export function createFirebase(projectId = process.env.FIREBASE_PROJECT_ID) {
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID is required');
  const app = initializeApp({ credential: applicationDefault(), projectId });
  const db = getFirestore(app);
  return {
    knowledge: createKnowledgeStore(db),
    operator: createOperatorStore(db),
    db
  };
}
