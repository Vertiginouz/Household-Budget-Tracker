import type { CategoryLimits, ExpenseCategory } from '../types'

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
  startAngle: number
  endAngle: number
  isFullCircle: boolean
}

export interface DonutLayoutOptions {
  radius?: number
  gap?: number
  minVisibleLength?: number
}

export interface DonutSegmentPathOptions {
  cx: number
  cy: number
  innerRadius: number
  outerRadius: number
  startAngle: number
  endAngle: number
  isFullCircle?: boolean
}

function formatSvgCoord(value: number): string {
  const rounded = Math.round(value * 10000) / 10000
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

export function describeDonutSegmentPath({
  cx,
  cy,
  innerRadius,
  outerRadius,
  startAngle,
  endAngle,
  isFullCircle = false,
}: DonutSegmentPathOptions): string {
  const sweep = endAngle - startAngle
  if (
    !Number.isFinite(cx) ||
    !Number.isFinite(cy) ||
    !Number.isFinite(innerRadius) ||
    !Number.isFinite(outerRadius) ||
    innerRadius < 0 ||
    outerRadius <= innerRadius ||
    (!isFullCircle && (!Number.isFinite(sweep) || sweep <= 0))
  ) {
    return ''
  }

  const f = formatSvgCoord
  if (isFullCircle || sweep >= Math.PI * 2 - 1e-6) {
    return [
      `M ${f(cx)} ${f(cy - outerRadius)}`,
      `A ${f(outerRadius)} ${f(outerRadius)} 0 1 1 ${f(cx)} ${f(cy + outerRadius)}`,
      `A ${f(outerRadius)} ${f(outerRadius)} 0 1 1 ${f(cx)} ${f(cy - outerRadius)}`,
      'Z',
      `M ${f(cx)} ${f(cy - innerRadius)}`,
      `A ${f(innerRadius)} ${f(innerRadius)} 0 1 0 ${f(cx)} ${f(cy + innerRadius)}`,
      `A ${f(innerRadius)} ${f(innerRadius)} 0 1 0 ${f(cx)} ${f(cy - innerRadius)}`,
      'Z',
    ].join(' ')
  }

  const largeArcFlag = sweep > Math.PI ? 1 : 0
  const x0Out = cx + outerRadius * Math.cos(startAngle)
  const y0Out = cy + outerRadius * Math.sin(startAngle)
  const x1Out = cx + outerRadius * Math.cos(endAngle)
  const y1Out = cy + outerRadius * Math.sin(endAngle)
  const x1In = cx + innerRadius * Math.cos(endAngle)
  const y1In = cy + innerRadius * Math.sin(endAngle)
  const x0In = cx + innerRadius * Math.cos(startAngle)
  const y0In = cy + innerRadius * Math.sin(startAngle)

  return [
    `M ${f(x0Out)} ${f(y0Out)}`,
    `A ${f(outerRadius)} ${f(outerRadius)} 0 ${largeArcFlag} 1 ${f(x1Out)} ${f(y1Out)}`,
    `L ${f(x1In)} ${f(y1In)}`,
    `A ${f(innerRadius)} ${f(innerRadius)} 0 ${largeArcFlag} 0 ${f(x0In)} ${f(y0In)}`,
    'Z',
  ].join(' ')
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
        startAngle: -Math.PI / 2,
        endAngle: (3 * Math.PI) / 2,
        isFullCircle: true,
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
      startAngle: -Math.PI / 2 + startLength / radius,
      endAngle: -Math.PI / 2 + endLength / radius,
      isFullCircle: false,
    })
    cursor = endLength + effectiveGap
  }

  return result
}
