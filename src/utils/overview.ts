import type { TabId, Transaction } from '../types'
import { FAMILY_MEMBER_EMAIL } from './members.ts'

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

export interface HouseholdSplitBucket {
  total: number
  member1Amount: number
  member2Amount: number
  familyAmount: number
  member1Pct: number
  member2Pct: number
  familyPct: number
}

export interface HouseholdSplitSummary {
  income: HouseholdSplitBucket
  expenses: HouseholdSplitBucket
  savings: HouseholdSplitBucket
}

function roundThreeWayPercentages(
  a: number,
  b: number,
  c: number
): [number, number, number] {
  const amounts = [Math.max(0, a), Math.max(0, b), Math.max(0, c)]
  const sum = amounts[0] + amounts[1] + amounts[2]
  if (sum <= 0) return [0, 0, 0]

  const exact = amounts.map((val) => (val / sum) * 100)
  const floors = exact.map((val) => Math.floor(val))
  let remaining = 100 - (floors[0] + floors[1] + floors[2])

  const order = [0, 1, 2]
    .filter((idx) => amounts[idx] > 0)
    .sort((i, j) => exact[j] - floors[j] - (exact[i] - floors[i]))

  let cursor = 0
  while (remaining > 0 && order.length > 0) {
    floors[order[cursor % order.length]] += 1
    remaining -= 1
    cursor += 1
  }

  return [floors[0], floors[1], floors[2]]
}

function buildSplitBucket(
  transactions: ReadonlyArray<Pick<Transaction, 'amount' | 'loggedByEmail'>>,
  member1Email: string,
  member2Email: string
): HouseholdSplitBucket {
  const m1 = member1Email.trim().toLowerCase()
  const m2 = member2Email.trim().toLowerCase()
  let total = 0
  let member1Amount = 0
  let member2Amount = 0
  let familyAmount = 0

  for (const tx of transactions) {
    total += tx.amount
    const email = tx.loggedByEmail.trim().toLowerCase()
    if (email === m1) {
      member1Amount += tx.amount
    } else if (email === m2) {
      member2Amount += tx.amount
    } else if (email === FAMILY_MEMBER_EMAIL) {
      familyAmount += tx.amount
    }
  }

  const [member1Pct, member2Pct, familyPct] = roundThreeWayPercentages(
    member1Amount,
    member2Amount,
    familyAmount
  )

  return {
    total,
    member1Amount,
    member2Amount,
    familyAmount,
    member1Pct,
    member2Pct,
    familyPct,
  }
}

export function computeHouseholdSplit(
  monthTransactions: ReadonlyArray<
    Pick<Transaction, 'type' | 'amount' | 'loggedByEmail'>
  >,
  member1Email: string,
  member2Email: string
): HouseholdSplitSummary {
  return {
    income: buildSplitBucket(
      monthTransactions.filter((t) => t.type === 'income'),
      member1Email,
      member2Email
    ),
    expenses: buildSplitBucket(
      monthTransactions.filter((t) => t.type === 'expense'),
      member1Email,
      member2Email
    ),
    savings: buildSplitBucket(
      monthTransactions.filter((t) => t.type === 'savings'),
      member1Email,
      member2Email
    ),
  }
}
