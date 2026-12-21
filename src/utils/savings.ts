import type { SavingsCategory, Transaction } from '../types.ts'
import { isExcludedFromLeftover } from './overview.ts'
import {
  computeDonutSegments,
  type DonutLayoutOptions,
  type DonutSegmentLayout,
} from './spending.ts'

export type SavingsBreakdownCategory = SavingsCategory | 'Savings'

export const DEFAULT_INCLUDE_PRETAX_RETIREMENT = false

export const CANONICAL_SAVINGS_CATEGORY_IDS: readonly SavingsCategory[] = [
  'Vacation',
  'House',
  'Cars',
  'Personal',
  'Guilt-free',
  'Pre-tax retirement',
  'After-tax retirement',
]

export const ALL_SAVINGS_CATEGORY_IDS: readonly SavingsBreakdownCategory[] = [
  ...CANONICAL_SAVINGS_CATEGORY_IDS,
  'Savings',
]

const SAVINGS_CATEGORY_SET = new Set<string>(ALL_SAVINGS_CATEGORY_IDS)

export function normalizeSavingsCategory(
  category: string | null | undefined
): SavingsBreakdownCategory {
  if (typeof category !== 'string') return 'Savings'
  const trimmed = category.trim()
  if (SAVINGS_CATEGORY_SET.has(trimmed)) {
    return trimmed as SavingsBreakdownCategory
  }
  return 'Savings'
}

export interface SavingsCategoryBreakdown {
  category: SavingsBreakdownCategory
  items: Transaction[]
  saved: number
  /** Alias for `computeDonutSegments` compatibility */
  spent: number
  pct: number
  isPreTax: boolean
}

export interface SavingsBreakdownResult {
  monthSavings: Transaction[]
  totalSaved: number
  preTaxTotal: number
  categories: SavingsCategoryBreakdown[]
  activeSegments: SavingsCategoryBreakdown[]
}

export function computeSavingsBreakdown(
  transactions: readonly Transaction[],
  selectedMonth: string,
  includePreTax: boolean = DEFAULT_INCLUDE_PRETAX_RETIREMENT
): SavingsBreakdownResult {
  const allMonthSavings = transactions
    .filter((t) => t.type === 'savings' && t.date.slice(0, 7) === selectedMonth)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)

  const preTaxTotal = allMonthSavings
    .filter((t) => isExcludedFromLeftover(normalizeSavingsCategory(t.category)))
    .reduce((sum, t) => sum + t.amount, 0)

  const monthSavings = includePreTax
    ? allMonthSavings
    : allMonthSavings.filter(
        (t) => !isExcludedFromLeftover(normalizeSavingsCategory(t.category))
      )

  const totalSaved = monthSavings.reduce((sum, t) => sum + t.amount, 0)

  const grouped = new Map<SavingsBreakdownCategory, Transaction[]>()
  for (const id of CANONICAL_SAVINGS_CATEGORY_IDS) {
    if (!includePreTax && isExcludedFromLeftover(id)) continue
    grouped.set(id, [])
  }

  for (const tx of monthSavings) {
    const cat = normalizeSavingsCategory(tx.category)
    const list = grouped.get(cat)
    if (list) {
      list.push(tx)
    } else {
      grouped.set(cat, [tx])
    }
  }

  const categories: SavingsCategoryBreakdown[] = Array.from(grouped.entries())
    .map(([category, items]) => {
      const saved = items.reduce((sum, t) => sum + t.amount, 0)
      const pct = totalSaved > 0 ? (saved / totalSaved) * 100 : 0
      return {
        category,
        items,
        saved,
        spent: saved,
        pct,
        isPreTax: isExcludedFromLeftover(category),
      }
    })
    .sort((a, b) => b.saved - a.saved)

  const activeSegments = categories.filter((c) => c.saved > 0)

  return {
    monthSavings,
    totalSaved,
    preTaxTotal,
    categories,
    activeSegments,
  }
}

export function computeSavingsDonutSegments<T extends { spent: number }>(
  segments: readonly T[],
  options: DonutLayoutOptions = {}
): Array<DonutSegmentLayout<T>> {
  return computeDonutSegments(segments, options)
}
