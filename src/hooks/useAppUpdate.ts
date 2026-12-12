import { useCallback, useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
import {
  BACKGROUND_POLL_INTERVAL_MS,
  shouldPollInBackground,
  shouldRunUpdateCheck,
  type UpdateCheckReason,
} from '../utils/updateCheck'
import {
  compareVersions,
  CURRENT_CHANGELOG,
  CURRENT_RELEASED_AT,
  CURRENT_VERSION,
  normalizeVersion,
  type VersionManifest,
} from '../utils/version'

const POST_UPDATE_STORAGE_KEY = 'hearth-post-update'
const POST_UPDATE_MAX_AGE_MS = 10 * 60 * 1000

interface PostUpdatePayload {
  fromVersion: string
  toVersion: string
  timestamp: number
}

let cachedJustUpdated: boolean | null = null

function consumeJustUpdatedFlag(): boolean {
  if (cachedJustUpdated !== null) return cachedJustUpdated
  cachedJustUpdated = false
  if (typeof window === 'undefined') return false

  try {
    const raw = window.localStorage.getItem(POST_UPDATE_STORAGE_KEY)
    if (!raw) return false
    window.localStorage.removeItem(POST_UPDATE_STORAGE_KEY)

    const parsed = JSON.parse(raw) as Partial<PostUpdatePayload>
    if (
      typeof parsed.fromVersion === 'string' &&
      typeof parsed.timestamp === 'number' &&
      Date.now() - parsed.timestamp < POST_UPDATE_MAX_AGE_MS &&
      (compareVersions(CURRENT_VERSION, parsed.fromVersion) > 0 ||
        !parsed.toVersion ||
        compareVersions(parsed.toVersion, parsed.fromVersion) <= 0)
    ) {
      cachedJustUpdated = true
    }
  } catch {
    // Ignore storage errors
  }

  return cachedJustUpdated
}

export interface AppUpdateState {
  currentVersion: string
  currentChangelog: string
  currentReleasedAt: string
  remoteUpdate: VersionManifest | null
  updateAvailable: boolean
  showBanner: boolean
  isUpdating: boolean
  showWhatsNew: boolean
  justUpdated: boolean
  checkForUpdate: (reason?: UpdateCheckReason) => Promise<void>
  openWhatsNew: () => void
  closeWhatsNew: () => void
  dismissBanner: () => void
  applyUpdate: () => Promise<void>
}

export function useAppUpdate(): AppUpdateState {
  const [swNeedRefresh, setSwNeedRefresh] = useState(false)
  const [remoteUpdate, setRemoteUpdate] = useState<VersionManifest | null>(null)
  const [dismissedToken, setDismissedToken] = useState<string | null>(null)
  const [isUpdating, setIsUpdating] = useState(false)
  const [justUpdated] = useState<boolean>(consumeJustUpdatedFlag)
  const [showWhatsNew, setShowWhatsNew] = useState<boolean>(
    consumeJustUpdatedFlag
  )

  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(
    undefined
  )
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(
    null
  )
  const lastCheckRef = useRef<number>(0)
  const isCheckingRef = useRef<boolean>(false)

  const checkForUpdate = useCallback(
    async (reason: UpdateCheckReason = 'navigation') => {
      const isOnline =
        typeof navigator === 'undefined' ? true : navigator.onLine
      const isVisible =
        typeof document === 'undefined'
          ? true
          : document.visibilityState === 'visible'
      const now = Date.now()

      if (
        !shouldRunUpdateCheck({
          reason,
          now,
          lastCheckAt: lastCheckRef.current,
          isOnline,
          isVisible,
          isChecking: isCheckingRef.current,
        })
      ) {
        return
      }

      isCheckingRef.current = true
      lastCheckRef.current = now

      try {
        void registrationRef.current?.update().catch(() => {
          // Ignore background SW check errors
        })

        const response = await fetch(`/version.json?t=${now}`, {
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache',
          },
        })

        if (!response.ok) return
        const data = (await response.json()) as Partial<VersionManifest>
        if (
          typeof data?.version === 'string' &&
          compareVersions(data.version, CURRENT_VERSION) > 0
        ) {
          const normalizedNext = normalizeVersion(data.version)
          const nextChangelog = String(data.changelog ?? '').trim()
          const nextReleasedAt =
            typeof data.releasedAt === 'string' ? data.releasedAt : undefined

          setRemoteUpdate((prev) => {
            if (
              prev &&
              prev.version === normalizedNext &&
              prev.changelog === nextChangelog &&
              prev.releasedAt === nextReleasedAt
            ) {
              return prev
            }
            return {
              version: normalizedNext,
              changelog: nextChangelog,
              releasedAt: nextReleasedAt,
            }
          })
          setDismissedToken((prev) => {
            if (!prev) return null
            if (
              prev === '__sw__' ||
              compareVersions(normalizedNext, prev) > 0
            ) {
              return null
            }
            return prev
          })
        }
      } catch {
        // Ignore network / offline fetch errors
      } finally {
        isCheckingRef.current = false
      }
    },
    []
  )

  // Register Workbox prompt-mode Service Worker, background polling, and lifecycle checks
  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      updateSWRef.current = registerSW({
        immediate: true,
        onNeedRefresh() {
          setSwNeedRefresh(true)
          void checkForUpdate('manual')
        },
        onRegisteredSW(_swUrl, registration) {
          registrationRef.current = registration
          if (registration?.waiting) {
            setSwNeedRefresh(true)
          }
        },
      })
    }

    const initialTimer = window.setTimeout(() => {
      void checkForUpdate('initial')
    }, 0)

    let pollTimer: number | null = null

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer)
        pollTimer = null
      }
    }

    const syncPolling = () => {
      const canPoll = shouldPollInBackground({
        isVisible: document.visibilityState === 'visible',
        isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
      })

      if (!canPoll) {
        stopPolling()
        return
      }

      if (pollTimer === null) {
        pollTimer = window.setInterval(() => {
          void checkForUpdate('poll')
        }, BACKGROUND_POLL_INTERVAL_MS)
      }
    }

    syncPolling()

    const handleVisibilityChange = () => {
      syncPolling()
      if (document.visibilityState === 'visible') {
        void checkForUpdate('lifecycle')
      }
    }

    const handleFocus = () => {
      syncPolling()
      if (document.visibilityState === 'visible') {
        void checkForUpdate('lifecycle')
      }
    }

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        syncPolling()
        void checkForUpdate('lifecycle')
      }
    }

    const handleOnline = () => {
      syncPolling()
      void checkForUpdate('lifecycle')
    }

    const handleOffline = () => {
      stopPolling()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('focus', handleFocus)
    window.addEventListener('pageshow', handlePageShow)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.clearTimeout(initialTimer)
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('pageshow', handlePageShow)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [checkForUpdate])

  const updateAvailable = swNeedRefresh || remoteUpdate !== null
  const activeDismissToken = remoteUpdate?.version ?? '__sw__'
  const showBanner = updateAvailable && dismissedToken !== activeDismissToken

  const dismissBanner = useCallback(() => {
    setDismissedToken(activeDismissToken)
  }, [activeDismissToken])

  const openWhatsNew = useCallback(() => {
    setShowWhatsNew(true)
    void checkForUpdate('manual')
  }, [checkForUpdate])

  const closeWhatsNew = useCallback(() => {
    setShowWhatsNew(false)
  }, [])

  const applyUpdate = useCallback(async () => {
    if (isUpdating) return
    setIsUpdating(true)

    try {
      window.localStorage.setItem(
        POST_UPDATE_STORAGE_KEY,
        JSON.stringify({
          fromVersion: CURRENT_VERSION,
          toVersion: remoteUpdate?.version ?? CURRENT_VERSION,
          timestamp: Date.now(),
        } satisfies PostUpdatePayload)
      )
    } catch {
      // Ignore storage errors
    }

    const registration = registrationRef.current
    if (registration) {
      try {
        await registration.update()
      } catch {
        // Proceed even if registration update check fails
      }

      const installing = registration.installing
      if (installing) {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 3000)
          const onStateChange = () => {
            if (
              installing.state === 'installed' ||
              installing.state === 'redundant'
            ) {
              window.clearTimeout(timer)
              installing.removeEventListener('statechange', onStateChange)
              resolve()
            }
          }
          installing.addEventListener('statechange', onStateChange)
        })
      }
    }

    const hasWaitingSW = Boolean(registration?.waiting) || swNeedRefresh

    if (hasWaitingSW && updateSWRef.current) {
      if ('caches' in window) {
        try {
          const keys = await window.caches.keys()
          await Promise.all(
            keys
              .filter((key) => !key.startsWith('workbox-precache'))
              .map((key) => window.caches.delete(key))
          )
        } catch {
          // Ignore cache clear failures
        }
      }

      // Fallback reload if controllerchange does not fire on mobile browsers
      window.setTimeout(() => {
        window.location.reload()
      }, 3000)

      try {
        await updateSWRef.current(true)
      } catch {
        window.location.reload()
      }
      return
    }

    if ('caches' in window) {
      try {
        const keys = await window.caches.keys()
        await Promise.all(keys.map((key) => window.caches.delete(key)))
      } catch {
        // Ignore cache clear failures
      }
    }

    window.location.reload()
  }, [isUpdating, remoteUpdate, swNeedRefresh])

  return {
    currentVersion: CURRENT_VERSION,
    currentChangelog: CURRENT_CHANGELOG,
    currentReleasedAt: CURRENT_RELEASED_AT,
    remoteUpdate,
    updateAvailable,
    showBanner,
    isUpdating,
    showWhatsNew,
    justUpdated,
    checkForUpdate,
    openWhatsNew,
    closeWhatsNew,
    dismissBanner,
    applyUpdate,
  }
}
