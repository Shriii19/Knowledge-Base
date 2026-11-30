import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

export const firebaseConfigError = Object.values(config).some((value) => !value)
  ? 'Firebase frontend configuration is incomplete. Copy frontend/.env.example to frontend/.env and set the VITE_FIREBASE_* values.'
  : '';
export const auth = firebaseConfigError ? null : getAuth(initializeApp(config));
