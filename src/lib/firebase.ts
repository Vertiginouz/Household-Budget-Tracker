import { getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth'
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'

export const ALLOWED_EMAILS = [
  'awong605@gmail.com',
  'sokolovadi93@gmail.com',
] as const

export function isAllowedEmail(email?: string | null): boolean {
  if (!email) return false
  return (ALLOWED_EMAILS as readonly string[]).includes(email.toLowerCase())
}

export function getMemberTone(email: string): 'primary' | 'secondary' {
  return email.toLowerCase() === ALLOWED_EMAILS[0] ? 'primary' : 'secondary'
}

export function getShortName(displayName?: string | null, email?: string): string {
  const trimmed = displayName?.trim()
  if (trimmed) {
    return trimmed.split(/\s+/)[0]
  }
  if (email) {
    return email.split('@')[0]
  }
  return 'Member'
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
)

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null
const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)
  auth = getAuth(app)

  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    })
  } catch {
    // Fallback if persistent cache is unavailable (e.g. private browsing) or already initialized
    db = getFirestore(app)
  }
}

export { app, auth, db, googleProvider }
