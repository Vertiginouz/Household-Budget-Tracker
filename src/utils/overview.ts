import type { ExpenseCategory, TabId, Transaction } from '../types'
import { FAMILY_MEMBER_EMAIL } from './members.ts'
import { EXPENSE_CATEGORY_IDS, normalizeExpenseCategory } from './spending.ts'

export const DEFAULT_HOME_TAB: TabId = 'overview'
export const DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER = true
export const HOUSING_BILLS_CATEGORY: ExpenseCategory = 'Housing/Bills'
export const HOUSING_SIM_STORAGE_KEY = 'hearth-overview-housing-sim-amount'

export const LEFTOVER_EXCLUDED_SAVINGS_CATEGORIES: ReadonlySet<string> =
  new Set(['Pre-tax retirement'])

function normalizeZero(value: number): number {
  return Math.abs(value) < 1e-9 ? 0 : value
}

export function isExcludedFromLeftover(category: string): boolean {
  return LEFTOVER_EXCLUDED_SAVINGS_CATEGORIES.has(category)
}

export interface HousingSimStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const PLAIN_NON_NEGATIVE_CURRENCY_RE = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/
const GROUPED_NON_NEGATIVE_CURRENCY_RE = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/

export function parseHousingSimAmount(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const withoutSymbol = trimmed.replace(/^\$\s*/, '')
  if (
    !PLAIN_NON_NEGATIVE_CURRENCY_RE.test(withoutSymbol) &&
    !GROUPED_NON_NEGATIVE_CURRENCY_RE.test(withoutSymbol)
  ) {
    return null
  }
  const num = Number(withoutSymbol.replaceAll(',', ''))
  if (!Number.isFinite(num) || num < 0) return null
  return normalizeZero(Math.round(num * 100) / 100)
}

export function formatHousingSimInputValue(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '0'
  const rounded = normalizeZero(Math.round(amount * 100) / 100)
  if (rounded === 0) return '0'
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

export function readStoredHousingSimAmount(
  storage: HousingSimStorageLike | null | undefined
): string {
  if (!storage) return ''
  try {
    const raw = storage.getItem(HOUSING_SIM_STORAGE_KEY)
    if (typeof raw !== 'string') return ''
    const parsed = parseHousingSimAmount(raw)
    return parsed !== null ? formatHousingSimInputValue(parsed) : ''
  } catch {
    return ''
  }
}

export function writeStoredHousingSimAmount(
  storage: HousingSimStorageLike | null | undefined,
  raw: string
): void {
  if (!storage) return
  const parsed = parseHousingSimAmount(raw)
  if (parsed === null) return
  try {
    storage.setItem(HOUSING_SIM_STORAGE_KEY, formatHousingSimInputValue(parsed))
  } catch {
    // Ignore storage errors (e.g., private browsing quota)
  }
}

export interface OverviewSimulationOptions {
  housingBillsOverride?: number | null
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
  actualExpenses: number
  actualLeftover: number
  actualLeftoverRate: number
  actualIsPositive: boolean
  actualHousingBills: number
  effectiveHousingBills: number
  isHousingSimulated: boolean
  housingDelta: number
  leftoverDelta: number
}

export function computeOverviewLeftover(
  monthTransactions: ReadonlyArray<
    Pick<Transaction, 'type' | 'amount' | 'category'>
  >,
  includeSavingsInLeftover: boolean = DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER,
  options?: OverviewSimulationOptions
): OverviewLeftoverSummary {
  let totalIncome = 0
  let actualHousingBills = 0
  let otherExpenses = 0
  let totalSavings = 0
  let preTaxSavings = 0

  for (const tx of monthTransactions) {
    if (tx.type === 'income') {
      totalIncome += tx.amount
    } else if (tx.type === 'expense') {
      if (normalizeExpenseCategory(tx.category) === HOUSING_BILLS_CATEGORY) {
        actualHousingBills += tx.amount
      } else {
        otherExpenses += tx.amount
      }
    } else if (tx.type === 'savings') {
      totalSavings += tx.amount
      if (isExcludedFromLeftover(tx.category)) {
        preTaxSavings += tx.amount
      }
    }
  }

  actualHousingBills = normalizeZero(actualHousingBills)
  const actualExpenses = normalizeZero(otherExpenses + actualHousingBills)
  const nonPreTaxSavings = normalizeZero(totalSavings - preTaxSavings)
  const savingsDeductedFromLeftover = includeSavingsInLeftover
    ? nonPreTaxSavings
    : 0
  const actualLeftover = normalizeZero(
    totalIncome - actualExpenses - savingsDeductedFromLeftover
  )
  const actualIsPositive = actualLeftover >= 0
  const actualLeftoverRate =
    totalIncome > 0
      ? normalizeZero(Math.round((actualLeftover / totalIncome) * 100))
      : 0

  const rawOverride = options?.housingBillsOverride
  const isHousingSimulated =
    typeof rawOverride === 'number' &&
    Number.isFinite(rawOverride) &&
    rawOverride >= 0
  const effectiveHousingBills = isHousingSimulated
    ? normalizeZero(rawOverride)
    : actualHousingBills
  const housingDelta = isHousingSimulated
    ? normalizeZero(effectiveHousingBills - actualHousingBills)
    : 0
  const totalExpenses = isHousingSimulated
    ? normalizeZero(otherExpenses + effectiveHousingBills)
    : actualExpenses
  const leftover = normalizeZero(
    totalIncome - totalExpenses - savingsDeductedFromLeftover
  )
  const isPositive = leftover >= 0
  const leftoverRate =
    totalIncome > 0
      ? normalizeZero(Math.round((leftover / totalIncome) * 100))
      : 0
  const leftoverDelta = isHousingSimulated
    ? normalizeZero(leftover - actualLeftover)
    : 0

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
    actualExpenses,
    actualLeftover,
    actualLeftoverRate,
    actualIsPositive,
    actualHousingBills,
    effectiveHousingBills,
    isHousingSimulated,
    housingDelta,
    leftoverDelta,
  }
}

export interface OverviewExpenseCategoryTotal {
  category: ExpenseCategory
  amount: number
  pct: number
  isSimulated: boolean
}

export function computeOverviewExpenseCategories(
  monthTransactions: ReadonlyArray<
    Pick<Transaction, 'type' | 'amount' | 'category'>
  >,
  options?: OverviewSimulationOptions
): OverviewExpenseCategoryTotal[] {
  const totalsByCategory = new Map<ExpenseCategory, number>()

  for (const tx of monthTransactions) {
    if (tx.type !== 'expense') continue
    const category = normalizeExpenseCategory(tx.category)
    totalsByCategory.set(
      category,
      (totalsByCategory.get(category) ?? 0) + tx.amount
    )
  }

  const rawOverride = options?.housingBillsOverride
  const isHousingSimulated =
    typeof rawOverride === 'number' &&
    Number.isFinite(rawOverride) &&
    rawOverride >= 0

  if (isHousingSimulated) {
    totalsByCategory.set(HOUSING_BILLS_CATEGORY, normalizeZero(rawOverride))
  }

  const positiveCategories = EXPENSE_CATEGORY_IDS.map((category) => ({
    category,
    amount: normalizeZero(totalsByCategory.get(category) ?? 0),
  })).filter((entry) => entry.amount > 0)

  const totalExpenses = positiveCategories.reduce(
    (sum, entry) => sum + entry.amount,
    0
  )

  return positiveCategories
    .map((entry) => ({
      category: entry.category,
      amount: entry.amount,
      pct: totalExpenses > 0 ? (entry.amount / totalExpenses) * 100 : 0,
      isSimulated:
        isHousingSimulated && entry.category === HOUSING_BILLS_CATEGORY,
    }))
    .sort((a, b) => b.amount - a.amount)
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
