import type { UiScale } from '../types'

export const DEFAULT_UI_SCALE: UiScale = 'default'
export const UI_SCALE_STORAGE_PREFIX = 'hearth-ui-scale:'
export const UI_SCALE_LAST_STORAGE_KEY = 'hearth-ui-scale-last'

export interface UiScaleOption {
  id: UiScale
  label: string
  percentLabel: string
  percent: number
  description: string
}

export const UI_SCALE_OPTIONS: ReadonlyArray<UiScaleOption> = [
  {
    id: 'default',
    label: 'Default',
    percentLabel: '100%',
    percent: 100,
    description: 'Standard compact density',
  },
  {
    id: 'comfortable',
    label: 'Comfortable',
    percentLabel: '112.5%',
    percent: 112.5,
    description: 'Balanced larger text & controls',
  },
  {
    id: 'large',
    label: 'Large',
    percentLabel: '125%',
    percent: 125,
    description: 'Maximum readability across all views',
  },
]

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function isUiScale(value: unknown): value is UiScale {
  return value === 'default' || value === 'comfortable' || value === 'large'
}

export function normalizeUiScale(value: unknown): UiScale {
  return isUiScale(value) ? value : DEFAULT_UI_SCALE
}

export function normalizeScaleEmail(email?: string | null): string | null {
  const trimmed = email?.trim().toLowerCase() ?? ''
  return trimmed.length > 0 ? trimmed : null
}

export function getUiScaleStorageKey(email?: string | null): string | null {
  const normalized = normalizeScaleEmail(email)
  return normalized ? `${UI_SCALE_STORAGE_PREFIX}${normalized}` : null
}

export function getUiScaleMeta(scale: UiScale): UiScaleOption {
  return (
    UI_SCALE_OPTIONS.find((option) => option.id === scale) ??
    UI_SCALE_OPTIONS[0]
  )
}

export function readStoredUiScale(
  storage: StorageLike | null | undefined,
  email?: string | null
): UiScale {
  if (!storage) return DEFAULT_UI_SCALE
  try {
    const accountKey = getUiScaleStorageKey(email)
    const raw = accountKey
      ? storage.getItem(accountKey)
      : storage.getItem(UI_SCALE_LAST_STORAGE_KEY)
    return normalizeUiScale(raw)
  } catch {
    return DEFAULT_UI_SCALE
  }
}

export function writeStoredUiScale(
  storage: StorageLike | null | undefined,
  email: string | null | undefined,
  scale: UiScale
): void {
  if (!storage) return
  const normalized = normalizeUiScale(scale)
  try {
    const accountKey = getUiScaleStorageKey(email)
    if (accountKey) {
      storage.setItem(accountKey, normalized)
    }
    storage.setItem(UI_SCALE_LAST_STORAGE_KEY, normalized)
  } catch {
    // Ignore storage errors (e.g., private browsing quota)
  }
}
