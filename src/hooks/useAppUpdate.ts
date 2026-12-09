import { useCallback, useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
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
const CHECK_THROTTLE_MS = 5000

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

  const checkForUpdate = useCallback(async (force = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return
    const now = Date.now()
    if (!force && now - lastCheckRef.current < CHECK_THROTTLE_MS) return
    if (isCheckingRef.current) return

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
        setRemoteUpdate({
          version: normalizedNext,
          changelog: String(data.changelog ?? '').trim(),
          releasedAt:
            typeof data.releasedAt === 'string' ? data.releasedAt : undefined,
        })
        setDismissedToken((prev) => {
          if (!prev) return null
          if (prev === '__sw__' || compareVersions(normalizedNext, prev) > 0) {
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
  }, [])

  // Register Workbox prompt-mode Service Worker and listen for foreground / online events
  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      updateSWRef.current = registerSW({
        immediate: true,
        onNeedRefresh() {
          setSwNeedRefresh(true)
          void checkForUpdate(true)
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
      void checkForUpdate(true)
    }, 0)

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate(false)
      }
    }

    const handleOnline = () => {
      void checkForUpdate(false)
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('online', handleOnline)

    return () => {
      window.clearTimeout(initialTimer)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('online', handleOnline)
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
  }, [])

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
    openWhatsNew,
    closeWhatsNew,
    dismissBanner,
    applyUpdate,
  }
}
