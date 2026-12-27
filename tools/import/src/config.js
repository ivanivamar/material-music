import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Repo root (D:\material-music) */
export const ROOT = path.resolve(here, '../../..');
export const SECRETS_DIR = path.join(ROOT, 'secrets');
export const CLIENT_FILE = path.join(SECRETS_DIR, 'client_desktop.json');
export const TOKEN_FILE = path.join(SECRETS_DIR, 'token.json');
export const TMP_DIR = path.join(ROOT, '.material-music-tmp');

export const DEFAULTS = {
  musicDir: 'C:\\Users\\ivani\\Music',
  driveRoot: 'Pelagic',
  opusBitrate: '160k',
  coverSize: 600,
  concurrency: 2,
};

// Full Drive access, same as the app (app/src/config.ts), so existing libraries can be discovered.
export const SCOPES = ['https://www.googleapis.com/auth/drive'];
/** The pre-step-40 catalogue on Drive: read once to copy it into Firestore; still used with --out. */
export const CATALOGUE_NAME = 'library.json';

/**
 * The catalogue lives in Firestore since step 40 (cloud.js). Same Firebase project and web app as
 * app/src/config.ts (public identifiers, not secrets); API_BASE serves /api/sync/token.
 */
export const API_BASE = 'https://material-music-app.web.app/';
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBUNcghrujaMenmRHNwA8YgpDkhVG2-RN4',
  appId: '1:1053700895476:web:6c8b8c8b8c8b8c8b8c8b8c',
  projectId: 'material-music-app',
  authDomain: 'material-music-app.firebaseapp.com',
};
export const CATALOGUE_VERSION = 1;
