import type { TabId, Transaction } from '../types'

export const DEFAULT_HOME_TAB: TabId = 'overview'
export const DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER = true

export const LEFTOVER_EXCLUDED_SAVINGS_CATEGORIES: ReadonlySet<string> =
  new Set(['Pre-tax retirement'])

export function isExcludedFromLeftover(category: string): boolean {
  return LEFTOVER_EXCLUDED_SAVINGS_CATEGORIES.has(category)
}

export interface OverviewLeftoverSummary {
  totalIncome: number
  totalExpenses: number
  totalSavings: number
  preTaxSavings: number
  nonPreTaxSavings: number
  savingsDeductedFromLeftover: number
  leftover: number
  leftoverRate: number
  isPositive: boolean
}

export function computeOverviewLeftover(
  monthTransactions: ReadonlyArray<
    Pick<Transaction, 'type' | 'amount' | 'category'>
  >,
  includeSavingsInLeftover: boolean = DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER
): OverviewLeftoverSummary {
  let totalIncome = 0
  let totalExpenses = 0
  let totalSavings = 0
  let preTaxSavings = 0

  for (const tx of monthTransactions) {
    if (tx.type === 'income') {
      totalIncome += tx.amount
    } else if (tx.type === 'expense') {
      totalExpenses += tx.amount
    } else if (tx.type === 'savings') {
      totalSavings += tx.amount
      if (isExcludedFromLeftover(tx.category)) {
        preTaxSavings += tx.amount
      }
    }
  }

  const nonPreTaxSavings = totalSavings - preTaxSavings
  const savingsDeductedFromLeftover = includeSavingsInLeftover
    ? nonPreTaxSavings
    : 0
  const rawLeftover =
    totalIncome - totalExpenses - savingsDeductedFromLeftover
  const leftover = Math.abs(rawLeftover) < 1e-9 ? 0 : rawLeftover
  const isPositive = leftover >= 0
  const leftoverRate =
    totalIncome > 0 ? Math.round((leftover / totalIncome) * 100) : 0

  return {
    totalIncome,
    totalExpenses,
    totalSavings,
    preTaxSavings,
    nonPreTaxSavings,
    savingsDeductedFromLeftover,
    leftover,
    leftoverRate,
    isPositive,
  }
}
