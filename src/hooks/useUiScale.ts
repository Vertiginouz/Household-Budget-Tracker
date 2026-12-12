import { useCallback, useEffect, useState } from 'react'
import type { UiScale } from '../types'
import {
  normalizeScaleEmail,
  normalizeUiScale,
  readStoredUiScale,
  type StorageLike,
  UI_SCALE_LAST_STORAGE_KEY,
  writeStoredUiScale,
} from '../utils/uiScale'

function getSafeLocalStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function useUiScale(userEmail?: string | null) {
  const normalizedEmail = normalizeScaleEmail(userEmail)

  const [selection, setSelection] = useState<{
    email: string | null
    scale: UiScale
  }>(() => ({
    email: normalizedEmail,
    scale: readStoredUiScale(getSafeLocalStorage(), normalizedEmail),
  }))

  const uiScale =
    selection.email === normalizedEmail
      ? selection.scale
      : readStoredUiScale(getSafeLocalStorage(), normalizedEmail)

  const setUiScale = useCallback(
    (nextScale: UiScale) => {
      const validScale = normalizeUiScale(nextScale)
      writeStoredUiScale(getSafeLocalStorage(), normalizedEmail, validScale)
      setSelection({ email: normalizedEmail, scale: validScale })
    },
    [normalizedEmail]
  )

  useEffect(() => {
    document.documentElement.dataset.uiScale = uiScale
    if (normalizedEmail) {
      try {
        window.localStorage.setItem(UI_SCALE_LAST_STORAGE_KEY, uiScale)
      } catch {
        // Ignore storage errors
      }
    }
  }, [uiScale, normalizedEmail])

  return { uiScale, setUiScale }
}
