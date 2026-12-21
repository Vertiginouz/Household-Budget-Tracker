import type { CategoryLimits, ExpenseCategory, Transaction } from '../types'

export const EXPENSE_CATEGORY_IDS: readonly ExpenseCategory[] = [
  'Groceries',
  'Dining Out',
  'Housing/Bills',
  'Transportation',
  'Shopping',
  'Health',
  'Pets',
  'Travel',
  'Entertainment',
  'Government',
  'Insurance',
  'Education',
  'Home Improvement',
  'Personal Care',
  'Services',
  'Other',
]

const EXPENSE_CATEGORY_SET = new Set<string>(EXPENSE_CATEGORY_IDS)

export const LEGACY_EXPENSE_CATEGORY_ALIASES: Readonly<
  Record<string, ExpenseCategory>
> = {
  'Health/Personal': 'Health',
}

export function normalizeExpenseCategory(
  category: string | null | undefined
): ExpenseCategory {
  if (typeof category !== 'string') return 'Other'
  const trimmed = category.trim()
  if (!trimmed) return 'Other'
  const resolved = Object.prototype.hasOwnProperty.call(
    LEGACY_EXPENSE_CATEGORY_ALIASES,
    trimmed
  )
    ? LEGACY_EXPENSE_CATEGORY_ALIASES[trimmed]
    : trimmed
  if (EXPENSE_CATEGORY_SET.has(resolved)) {
    return resolved as ExpenseCategory
  }
  return 'Other'
}

export function normalizeCategoryLimits(
  raw: Record<string, unknown> | CategoryLimits | null | undefined
): CategoryLimits {
  if (!raw || typeof raw !== 'object') return {}

  const normalized: CategoryLimits = {}
  const entries = Object.entries(raw)

  for (const [key, value] of entries) {
    if (
      EXPENSE_CATEGORY_SET.has(key) &&
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value > 0
    ) {
      normalized[key as ExpenseCategory] = value
    }
  }

  for (const [key, value] of entries) {
    if (
      Object.prototype.hasOwnProperty.call(
        LEGACY_EXPENSE_CATEGORY_ALIASES,
        key
      ) &&
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value > 0
    ) {
      const target = LEGACY_EXPENSE_CATEGORY_ALIASES[key]
      if (normalized[target] === undefined) {
        normalized[target] = value
      }
    }
  }

  return normalized
}

export interface DonutSegmentLayout<T extends { spent: number }> {
  seg: T
  visibleLength: number
  dashOffset: number
  startLength: number
  endLength: number
  gap: number
}

export interface DonutLayoutOptions {
  radius?: number
  gap?: number
  minVisibleLength?: number
}

export function computeDonutSegments<T extends { spent: number }>(
  segments: readonly T[],
  options: DonutLayoutOptions = {}
): Array<DonutSegmentLayout<T>> {
  const positive = segments.filter(
    (s) => Number.isFinite(s.spent) && s.spent > 0
  )
  const radius = options.radius ?? 68
  const circumference = 2 * Math.PI * radius

  if (positive.length === 0) return []

  if (positive.length === 1) {
    return [
      {
        seg: positive[0],
        visibleLength: circumference,
        dashOffset: 0,
        startLength: 0,
        endLength: circumference,
        gap: 0,
      },
    ]
  }

  const n = positive.length
  const baseGap = options.gap ?? 2.5
  const effectiveGap = Math.max(0, Math.min(baseGap, circumference / (n * 3)))
  const availablePaint = circumference - n * effectiveGap
  const baseMinVisible = options.minVisibleLength ?? 2.5
  const effectiveMinVisible = Math.max(
    0,
    Math.min(baseMinVisible, availablePaint / n)
  )

  const visibleLengths = new Array<number>(n).fill(0)
  const locked = new Array<boolean>(n).fill(false)
  let remainingPaint = availablePaint
  let remainingSpent = positive.reduce((sum, s) => sum + s.spent, 0)
  let unlockedCount = n

  while (unlockedCount > 0 && remainingSpent > 0) {
    let lockedAny = false
    for (let i = 0; i < n; i += 1) {
      if (locked[i]) continue
      const proportional = (positive[i].spent / remainingSpent) * remainingPaint
      if (proportional < effectiveMinVisible) {
        locked[i] = true
        visibleLengths[i] = effectiveMinVisible
        remainingPaint -= effectiveMinVisible
        remainingSpent -= positive[i].spent
        unlockedCount -= 1
        lockedAny = true
      }
    }
    if (!lockedAny) break
  }

  for (let i = 0; i < n; i += 1) {
    if (locked[i]) continue
    visibleLengths[i] =
      remainingSpent > 0
        ? Math.max(0, (positive[i].spent / remainingSpent) * remainingPaint)
        : Math.max(0, remainingPaint / unlockedCount)
  }

  const result: Array<DonutSegmentLayout<T>> = []
  let cursor = 0
  for (let i = 0; i < n; i += 1) {
    const visibleLength = visibleLengths[i]
    const startLength = cursor
    const endLength = startLength + visibleLength
    result.push({
      seg: positive[i],
      visibleLength,
      dashOffset: -startLength,
      startLength,
      endLength,
      gap: effectiveGap,
    })
    cursor = endLength + effectiveGap
  }

  return result
}

export type SpendingMemberFilter = 'all' | string

export function filterTransactionsByMember<
  T extends Pick<Transaction, 'loggedByEmail'>,
>(transactions: readonly T[], memberFilter: SpendingMemberFilter): T[] {
  const normalized = memberFilter.trim().toLowerCase()
  if (!normalized || normalized === 'all') {
    return [...transactions]
  }
  return transactions.filter(
    (tx) => tx.loggedByEmail.trim().toLowerCase() === normalized
  )
}
