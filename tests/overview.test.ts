import assert from 'node:assert/strict'
import test from 'node:test'
import type { Transaction } from '../src/types.ts'
import {
  computeHouseholdSplit,
  computeOverviewLeftover,
  DEFAULT_HOME_TAB,
  DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER,
  isExcludedFromLeftover,
} from '../src/utils/overview.ts'

function makeTx(
  overrides: Partial<Pick<Transaction, 'type' | 'amount' | 'category'>>
): Pick<Transaction, 'type' | 'amount' | 'category'> {
  return {
    type: 'expense',
    amount: 100,
    category: 'Groceries',
    ...overrides,
  }
}

test('Overview defaults to homepage and includes Savings in Leftover by default', () => {
  assert.equal(DEFAULT_HOME_TAB, 'overview')
  assert.equal(DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER, true)
})

test('isExcludedFromLeftover excludes only Pre-tax retirement', () => {
  assert.equal(isExcludedFromLeftover('Pre-tax retirement'), true)

  for (const category of [
    'Vacation',
    'House',
    'Cars',
    'Personal',
    'Guilt-free',
    'After-tax retirement',
    'Savings',
  ]) {
    assert.equal(isExcludedFromLeftover(category), false)
  }
})

test('computeOverviewLeftover defaults to including non-pre-tax Savings while always excluding Pre-tax retirement', () => {
  const txs = [
    makeTx({ type: 'income', amount: 6400, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 2200, category: 'Housing/Bills' }),
    makeTx({ type: 'savings', amount: 300, category: 'Vacation' }),
    makeTx({ type: 'savings', amount: 200, category: 'After-tax retirement' }),
    makeTx({ type: 'savings', amount: 100, category: 'Savings' }),
    makeTx({ type: 'savings', amount: 500, category: 'Pre-tax retirement' }),
  ]

  const defaultSummary = computeOverviewLeftover(txs)
  const explicitInclude = computeOverviewLeftover(txs, true)

  assert.deepEqual(defaultSummary, explicitInclude)
  assert.equal(defaultSummary.totalIncome, 6400)
  assert.equal(defaultSummary.totalExpenses, 2200)
  assert.equal(defaultSummary.totalSavings, 1100)
  assert.equal(defaultSummary.preTaxSavings, 500)
  assert.equal(defaultSummary.nonPreTaxSavings, 600)
  assert.equal(defaultSummary.savingsDeductedFromLeftover, 600)
  assert.equal(defaultSummary.leftover, 3600)
  assert.equal(defaultSummary.leftoverRate, 56)
  assert.equal(defaultSummary.isPositive, true)
})

test('computeOverviewLeftover excludes the entire Savings bucket when toggled off, while keeping Pre-tax retirement excluded', () => {
  const txs = [
    makeTx({ type: 'income', amount: 6400, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 2200, category: 'Housing/Bills' }),
    makeTx({ type: 'savings', amount: 600, category: 'Vacation' }),
    makeTx({ type: 'savings', amount: 500, category: 'Pre-tax retirement' }),
  ]

  const excludedSummary = computeOverviewLeftover(txs, false)

  assert.equal(excludedSummary.totalIncome, 6400)
  assert.equal(excludedSummary.totalExpenses, 2200)
  assert.equal(excludedSummary.totalSavings, 1100)
  assert.equal(excludedSummary.preTaxSavings, 500)
  assert.equal(excludedSummary.nonPreTaxSavings, 600)
  assert.equal(excludedSummary.savingsDeductedFromLeftover, 0)
  assert.equal(excludedSummary.leftover, 4200)
  assert.equal(excludedSummary.leftoverRate, 66)
  assert.equal(excludedSummary.isPositive, true)
})

test('month with only Pre-tax retirement savings keeps identical Leftover in both toggle states', () => {
  const txs = [
    makeTx({ type: 'income', amount: 5000, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 3000, category: 'Housing/Bills' }),
    makeTx({ type: 'savings', amount: 750, category: 'Pre-tax retirement' }),
  ]

  const included = computeOverviewLeftover(txs, true)
  const excluded = computeOverviewLeftover(txs, false)

  assert.equal(included.preTaxSavings, 750)
  assert.equal(included.nonPreTaxSavings, 0)
  assert.equal(included.savingsDeductedFromLeftover, 0)
  assert.equal(included.leftover, 2000)
  assert.equal(excluded.leftover, 2000)
  assert.equal(included.leftoverRate, 40)
  assert.equal(excluded.leftoverRate, 40)
})

test('toggling Savings flips negative Leftover to positive when Savings caused the deficit', () => {
  const txs = [
    makeTx({ type: 'income', amount: 4000, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 3500, category: 'Housing/Bills' }),
    makeTx({ type: 'savings', amount: 800, category: 'House' }),
    makeTx({ type: 'savings', amount: 300, category: 'Pre-tax retirement' }),
  ]

  const withSavings = computeOverviewLeftover(txs, true)
  assert.equal(withSavings.leftover, -300)
  assert.equal(withSavings.isPositive, false)
  assert.equal(withSavings.leftoverRate, -7)

  const withoutSavings = computeOverviewLeftover(txs, false)
  assert.equal(withoutSavings.leftover, 500)
  assert.equal(withoutSavings.isPositive, true)
  assert.equal(withoutSavings.leftoverRate, 13)
})

test('handles zero income and floating-point exact zero without negative zero', () => {
  const zeroIncome = computeOverviewLeftover(
    [
      makeTx({ type: 'expense', amount: 150, category: 'Groceries' }),
      makeTx({ type: 'savings', amount: 50, category: 'Personal' }),
    ],
    true
  )
  assert.equal(zeroIncome.leftoverRate, 0)
  assert.equal(zeroIncome.leftover, -200)
  assert.equal(zeroIncome.isPositive, false)

  const exactZero = computeOverviewLeftover(
    [
      makeTx({ type: 'income', amount: 0.3, category: 'Paycheck' }),
      makeTx({ type: 'expense', amount: 0.1, category: 'Groceries' }),
      makeTx({ type: 'savings', amount: 0.2, category: 'Vacation' }),
    ],
    true
  )
  assert.equal(Object.is(exactZero.leftover, 0), true)
  assert.equal(exactZero.isPositive, true)
  assert.equal(exactZero.leftoverRate, 0)
})

test('computeHouseholdSplit computes 3-way totals and percentages summing cleanly to 100%', () => {
  const m1 = 'awong605@gmail.com'
  const m2 = 'sokolovadi93@gmail.com'
  const fam = 'family@hearth.local'

  const split = computeHouseholdSplit(
    [
      // Income: 3000 + 2000 + 5000 = 10000 -> 30%, 20%, 50%
      { type: 'income', amount: 3000, loggedByEmail: m1 },
      { type: 'income', amount: 2000, loggedByEmail: m2 },
      { type: 'income', amount: 5000, loggedByEmail: fam },
      // Expenses: equal 3-way split 100, 100, 100 -> sums to 100% (34, 33, 33)
      { type: 'expense', amount: 100, loggedByEmail: m1 },
      { type: 'expense', amount: 100, loggedByEmail: m2 },
      { type: 'expense', amount: 100, loggedByEmail: fam },
      // Savings: Family only -> 0%, 0%, 100%
      { type: 'savings', amount: 450, loggedByEmail: fam },
    ],
    m1,
    m2
  )

  assert.equal(split.income.total, 10000)
  assert.equal(split.income.member1Amount, 3000)
  assert.equal(split.income.member2Amount, 2000)
  assert.equal(split.income.familyAmount, 5000)
  assert.equal(split.income.member1Pct, 30)
  assert.equal(split.income.member2Pct, 20)
  assert.equal(split.income.familyPct, 50)

  assert.equal(split.expenses.total, 300)
  assert.equal(
    split.expenses.member1Pct +
      split.expenses.member2Pct +
      split.expenses.familyPct,
    100
  )
  assert.ok(split.expenses.member1Pct >= 33 && split.expenses.member1Pct <= 34)
  assert.ok(split.expenses.member2Pct >= 33 && split.expenses.member2Pct <= 34)
  assert.ok(split.expenses.familyPct >= 33 && split.expenses.familyPct <= 34)

  assert.equal(split.savings.total, 450)
  assert.equal(split.savings.member1Pct, 0)
  assert.equal(split.savings.member2Pct, 0)
  assert.equal(split.savings.familyPct, 100)
})

test('computeHouseholdSplit returns 0% across all segments for empty month or zero buckets', () => {
  const split = computeHouseholdSplit(
    [
      { type: 'expense', amount: 250, loggedByEmail: 'awong605@gmail.com' },
      { type: 'expense', amount: 250, loggedByEmail: 'sokolovadi93@gmail.com' },
    ],
    'awong605@gmail.com',
    'sokolovadi93@gmail.com'
  )

  assert.equal(split.income.total, 0)
  assert.equal(split.income.member1Pct, 0)
  assert.equal(split.income.member2Pct, 0)
  assert.equal(split.income.familyPct, 0)

  assert.equal(split.expenses.member1Pct, 50)
  assert.equal(split.expenses.member2Pct, 50)
  assert.equal(split.expenses.familyPct, 0)
})
