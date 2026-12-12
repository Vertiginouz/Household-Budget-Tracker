import {
  AlertTriangle,
  Lock,
  LogOut,
  ShieldCheck,
  Wallet,
} from 'lucide-react'
import { useState } from 'react'
import {
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth'
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase'
import type { HouseholdUser } from '../types'
import { formatVersion } from '../utils/version'

interface AuthGateProps {
  loading: boolean
  user: HouseholdUser | null
  unauthorizedEmail: string | null
  appVersion?: string
  onOpenWhatsNew?: () => void
}

const REQUIRED_ENV_VARS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
]

export function AuthGate({
  loading,
  user,
  unauthorizedEmail,
  appVersion,
  onOpenWhatsNew,
}: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleGoogleSignIn = async () => {
    if (!auth) return
    setSigningIn(true)
    setError(null)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : ''
      // On iOS Safari / standalone PWAs, popups can be blocked — fall back to redirect
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider)
          return
        } catch (redirectErr) {
          setError(
            redirectErr instanceof Error
              ? redirectErr.message
              : 'Could not complete Google Sign-In.'
          )
        }
      } else if (code !== 'auth/popup-closed-by-user') {
        setError(
          err instanceof Error
            ? err.message
            : 'Sign-in failed. Please try again.'
        )
      }
    } finally {
      setSigningIn(false)
    }
  }

  const handleSignOut = async () => {
    if (!auth) return
    await signOut(auth)
  }

  // 1. Firebase not yet configured in Vercel / .env
  if (!isFirebaseConfigured) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8FAFC] p-4 dark:bg-[#090D16]">
        <div className="w-full max-w-md rounded-[22px] border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700/80 dark:bg-[#1E293B]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-50">
                Firebase Setup Required
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add your Firebase keys in Vercel Environment Variables
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            To enable Google Sign-In and real-time Cloud Firestore sync across
            both phones, add these 6 environment variables in Vercel and
            redeploy:
          </p>

          <ul className="mt-3 space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
            {REQUIRED_ENV_VARS.map((key) => (
              <li key={key}>{key}</li>
            ))}
          </ul>
        </div>
      </div>
    )
  }

  // 2. Checking existing auth session
  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#F8FAFC] p-4 dark:bg-[#090D16]">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-md shadow-indigo-600/20 dark:bg-indigo-500">
          <Wallet className="h-6 w-6 animate-pulse" />
        </div>
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Syncing your household budget…
        </p>
      </div>
    )
  }

  // 3. Signed in, but NOT one of the two allowed emails
  if (unauthorizedEmail) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8FAFC] p-4 dark:bg-[#090D16]">
        <div className="w-full max-w-md rounded-[22px] border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-700/80 dark:bg-[#1E293B]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-50">
            Access Restricted
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Signed in as{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {unauthorizedEmail}
            </span>
            . This private household tracker is locked to authorized members
            only.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign out and try another account
          </button>
        </div>
      </div>
    )
  }

  // 4. Not signed in — sleek Google Sign-In screen
  if (!user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F8FAFC] p-4 dark:bg-[#090D16]">
        <div className="w-full max-w-sm rounded-[24px] border border-slate-200 bg-white p-7 text-center shadow-sm dark:border-slate-700/80 dark:bg-[#1E293B]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/25 dark:bg-indigo-500">
            <Wallet className="h-7 w-7" strokeWidth={2.1} />
          </div>

          <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Hearth
          </h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            Shared household income &amp; expense tracker with real-time sync.
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          <button
            type="button"
            id="google-signin-btn"
            disabled={signingIn}
            onClick={handleGoogleSignIn}
            className="mt-6 flex w-full items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-semibold text-slate-900 shadow-xs transition-all hover:bg-slate-50 active:scale-[0.99] disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
              />
              <path
                fill="#EA4335"
                d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
              />
            </svg>
            <span>{signingIn ? 'Signing in…' : 'Continue with Google'}</span>
          </button>

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[0.6875rem] font-medium text-slate-400 dark:text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Private household access · Offline ready</span>
            {appVersion && (
              <>
                <span>·</span>
                <button
                  type="button"
                  onClick={onOpenWhatsNew}
                  className="font-semibold text-slate-500 transition-colors hover:text-indigo-500 dark:text-slate-400 dark:hover:text-indigo-400 cursor-pointer"
                >
                  {formatVersion(appVersion)}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  return null
}
