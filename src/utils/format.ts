import { addDaysISO, isValidISODate } from './recurring'

interface MockDateWindow {
  __HEARTH_MOCK_MODE__?: boolean
  __HEARTH_MOCK_TODAY__?: string
}

const hasFirebaseEnv =
  typeof import.meta !== 'undefined' &&
  typeof import.meta.env !== 'undefined' &&
  Boolean(
    import.meta.env.VITE_FIREBASE_API_KEY &&
      import.meta.env.VITE_FIREBASE_AUTH_DOMAIN &&
      import.meta.env.VITE_FIREBASE_PROJECT_ID &&
      import.meta.env.VITE_FIREBASE_APP_ID
  )

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const compactCurrencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

export function formatCurrency(amount: number, compact = false): string {
  return compact
    ? compactCurrencyFormatter.format(amount)
    : currencyFormatter.format(amount)
}

export function getTodayISO(): string {
  if (!hasFirebaseEnv && typeof window !== 'undefined') {
    const mockWin = window as unknown as MockDateWindow
    if (
      mockWin.__HEARTH_MOCK_MODE__ === true &&
      typeof mockWin.__HEARTH_MOCK_TODAY__ === 'string' &&
      isValidISODate(mockWin.__HEARTH_MOCK_TODAY__)
    ) {
      return mockWin.__HEARTH_MOCK_TODAY__
    }
  }
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getCurrentMonthKey(): string {
  return getTodayISO().slice(0, 7)
}

export function getMonthKey(dateISO: string): string {
  return dateISO.slice(0, 7)
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-')
  const date = new Date(Number(yStr), Number(mStr) - 1 + delta, 1)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-')
  const date = new Date(Number(yStr), Number(mStr) - 1, 1)
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

export function formatDateGroupHeader(dateISO: string): string {
  const today = getTodayISO()
  if (dateISO === today) return 'Today'

  const yISO = addDaysISO(today, -1)
  if (dateISO === yISO) return 'Yesterday'

  const [y, m, d] = dateISO.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function formatShortDate(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

export function formatFullDate(dateISO: string): string {
  if (!isValidISODate(dateISO)) return dateISO
  const [y, m, d] = dateISO.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
