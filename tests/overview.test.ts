import assert from 'node:assert/strict'
import test from 'node:test'
import type { Transaction } from '../src/types.ts'
import {
  computeHouseholdSplit,
  computeOverviewExpenseCategories,
  computeOverviewLeftover,
  DEFAULT_HOME_TAB,
  DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER,
  formatHousingSimInputValue,
  HOUSING_SIM_STORAGE_KEY,
  type HousingSimStorageLike,
  isExcludedFromLeftover,
  parseHousingSimAmount,
  readStoredHousingSimAmount,
  writeStoredHousingSimAmount,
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

function makeMemoryStorage(
  initial: Record<string, string> = {}
): HousingSimStorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial }
  return {
    data,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null
    },
    setItem(key, value) {
      data[key] = value
    },
  }
}

test('parseHousingSimAmount and formatHousingSimInputValue validate non-negative currency inputs', () => {
  assert.equal(Object.is(parseHousingSimAmount('0'), 0), true)
  assert.equal(Object.is(parseHousingSimAmount('0.0'), 0), true)
  assert.equal(Object.is(parseHousingSimAmount('0.00'), 0), true)
  assert.equal(parseHousingSimAmount('3250'), 3250)
  assert.equal(parseHousingSimAmount('3250.5'), 3250.5)
  assert.equal(parseHousingSimAmount('3250.50'), 3250.5)
  assert.equal(parseHousingSimAmount('$3,250.75'), 3250.75)
  assert.equal(parseHousingSimAmount('$ 1,200'), 1200)
  assert.equal(parseHousingSimAmount('.5'), 0.5)
  assert.equal(parseHousingSimAmount(' .25 '), 0.25)

  for (const invalid of [
    '',
    '   ',
    '$',
    '.',
    '3250.',
    '-100',
    '+100',
    '12.345',
    '1e4',
    'abc',
    'NaN',
    'Infinity',
    '12,34',
    '1234,567',
  ]) {
    assert.equal(
      parseHousingSimAmount(invalid),
      null,
      `expected "${invalid}" to be rejected`
    )
  }

  assert.equal(formatHousingSimInputValue(0), '0')
  assert.equal(formatHousingSimInputValue(-5), '0')
  assert.equal(formatHousingSimInputValue(Number.NaN), '0')
  assert.equal(formatHousingSimInputValue(2400), '2400')
  assert.equal(formatHousingSimInputValue(2400.5), '2400.50')
  assert.equal(formatHousingSimInputValue(2400.556), '2400.56')
})

test('readStoredHousingSimAmount and writeStoredHousingSimAmount persist only valid values and survive errors', () => {
  const storage = makeMemoryStorage()
  assert.equal(readStoredHousingSimAmount(storage), '')

  writeStoredHousingSimAmount(storage, '$3,450.5')
  assert.equal(storage.data[HOUSING_SIM_STORAGE_KEY], '3450.50')
  assert.equal(readStoredHousingSimAmount(storage), '3450.50')

  // Empty or invalid inputs must not overwrite the last valid estimate
  writeStoredHousingSimAmount(storage, '')
  writeStoredHousingSimAmount(storage, 'abc')
  writeStoredHousingSimAmount(storage, '-200')
  assert.equal(storage.data[HOUSING_SIM_STORAGE_KEY], '3450.50')

  // Zero is a valid stored simulation amount
  writeStoredHousingSimAmount(storage, '0')
  assert.equal(storage.data[HOUSING_SIM_STORAGE_KEY], '0')
  assert.equal(readStoredHousingSimAmount(storage), '0')

  const badStorage = makeMemoryStorage({ [HOUSING_SIM_STORAGE_KEY]: 'not-num' })
  assert.equal(readStoredHousingSimAmount(badStorage), '')

  const throwingStorage: HousingSimStorageLike = {
    getItem() {
      throw new Error('storage blocked')
    },
    setItem() {
      throw new Error('quota exceeded')
    },
  }
  assert.equal(readStoredHousingSimAmount(throwingStorage), '')
  assert.doesNotThrow(() => writeStoredHousingSimAmount(throwingStorage, '3000'))
  assert.equal(readStoredHousingSimAmount(null), '')
  assert.doesNotThrow(() => writeStoredHousingSimAmount(undefined, '3000'))
})

test('computeOverviewLeftover keeps actual values identically when housingBillsOverride is inactive or invalid', () => {
  const txs = [
    makeTx({ type: 'income', amount: 7000, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 2400, category: 'Housing/Bills' }),
    makeTx({ type: 'expense', amount: 900, category: 'Groceries' }),
    makeTx({ type: 'savings', amount: 1000, category: 'House' }),
    makeTx({ type: 'savings', amount: 700, category: 'Pre-tax retirement' }),
  ]

  for (const override of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, -100]) {
    const summary = computeOverviewLeftover(txs, true, {
      housingBillsOverride: override,
    })
    assert.equal(summary.isHousingSimulated, false)
    assert.equal(summary.actualHousingBills, 2400)
    assert.equal(summary.effectiveHousingBills, 2400)
    assert.equal(summary.housingDelta, 0)
    assert.equal(summary.leftoverDelta, 0)
    assert.equal(summary.actualExpenses, 3300)
    assert.equal(summary.totalExpenses, 3300)
    assert.equal(summary.actualLeftover, 2700)
    assert.equal(summary.leftover, 2700)
    assert.equal(summary.actualLeftoverRate, 39)
    assert.equal(summary.leftoverRate, 39)
    assert.equal(summary.actualIsPositive, true)
    assert.equal(summary.isPositive, true)
  }
})

test('computeOverviewLeftover handles increasing Housing/Bills into a deficit and composing with savings toggle', () => {
  const txs = [
    makeTx({ type: 'income', amount: 7000, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 2000, category: 'Housing/Bills' }),
    makeTx({ type: 'expense', amount: 400, category: 'Housing/Bills' }),
    makeTx({ type: 'expense', amount: 900, category: 'Groceries' }),
    makeTx({ type: 'expense', amount: 500, category: 'Dining Out' }),
    makeTx({ type: 'savings', amount: 600, category: 'House' }),
    makeTx({ type: 'savings', amount: 400, category: 'Vacation' }),
    makeTx({ type: 'savings', amount: 700, category: 'Pre-tax retirement' }),
  ]

  const withSavings = computeOverviewLeftover(txs, true, {
    housingBillsOverride: 5000,
  })
  assert.equal(withSavings.isHousingSimulated, true)
  assert.equal(withSavings.actualHousingBills, 2400)
  assert.equal(withSavings.effectiveHousingBills, 5000)
  assert.equal(withSavings.housingDelta, 2600)
  assert.equal(withSavings.actualExpenses, 3800)
  assert.equal(withSavings.totalExpenses, 6400)
  assert.equal(withSavings.preTaxSavings, 700)
  assert.equal(withSavings.savingsDeductedFromLeftover, 1000)
  assert.equal(withSavings.actualLeftover, 2200)
  assert.equal(withSavings.actualLeftoverRate, 31)
  assert.equal(withSavings.actualIsPositive, true)
  assert.equal(withSavings.leftover, -400)
  assert.equal(withSavings.leftoverRate, -6)
  assert.equal(withSavings.isPositive, false)
  assert.equal(withSavings.leftoverDelta, -2600)

  const withoutSavings = computeOverviewLeftover(txs, false, {
    housingBillsOverride: 5000,
  })
  assert.equal(withoutSavings.isHousingSimulated, true)
  assert.equal(withoutSavings.totalExpenses, 6400)
  assert.equal(withoutSavings.savingsDeductedFromLeftover, 0)
  assert.equal(withoutSavings.preTaxSavings, 700)
  assert.equal(withoutSavings.actualLeftover, 3200)
  assert.equal(withoutSavings.actualLeftoverRate, 46)
  assert.equal(withoutSavings.leftover, 600)
  assert.equal(withoutSavings.leftoverRate, 9)
  assert.equal(withoutSavings.isPositive, true)
  assert.equal(withoutSavings.leftoverDelta, -2600)
})

test('computeOverviewLeftover handles decreasing Housing/Bills, $0 override, and $0-actual injection', () => {
  // Deficit flipped positive by lowering Housing/Bills
  const deficitTxs = [
    makeTx({ type: 'income', amount: 4000, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 3500, category: 'Housing/Bills' }),
    makeTx({ type: 'expense', amount: 800, category: 'Groceries' }),
  ]
  const lowered = computeOverviewLeftover(deficitTxs, true, {
    housingBillsOverride: 2500,
  })
  assert.equal(lowered.actualLeftover, -300)
  assert.equal(lowered.actualIsPositive, false)
  assert.equal(lowered.leftover, 700)
  assert.equal(lowered.isPositive, true)
  assert.equal(lowered.housingDelta, -1000)
  assert.equal(lowered.leftoverDelta, 1000)

  // $0 override removes Housing/Bills cleanly even when it is the only expense
  const housingOnly = [
    makeTx({ type: 'income', amount: 3000, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 2200, category: 'Housing/Bills' }),
  ]
  const zeroed = computeOverviewLeftover(housingOnly, true, {
    housingBillsOverride: 0,
  })
  assert.equal(zeroed.isHousingSimulated, true)
  assert.equal(Object.is(zeroed.effectiveHousingBills, 0), true)
  assert.equal(Object.is(zeroed.totalExpenses, 0), true)
  assert.equal(zeroed.leftover, 3000)
  assert.equal(zeroed.housingDelta, -2200)
  assert.equal(zeroed.leftoverDelta, 2200)

  // Month with zero actual Housing/Bills injects simulated Housing/Bills
  const noHousingTxs = [
    makeTx({ type: 'income', amount: 5000, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 1200, category: 'Groceries' }),
    makeTx({ type: 'expense', amount: 400, category: 'Dining Out' }),
    makeTx({ type: 'savings', amount: 500, category: 'House' }),
  ]
  const injected = computeOverviewLeftover(noHousingTxs, true, {
    housingBillsOverride: 4800,
  })
  assert.equal(injected.actualHousingBills, 0)
  assert.equal(injected.effectiveHousingBills, 4800)
  assert.equal(injected.actualExpenses, 1600)
  assert.equal(injected.totalExpenses, 6400)
  assert.equal(injected.actualLeftover, 2900)
  assert.equal(injected.leftover, -1900)
  assert.equal(injected.housingDelta, 4800)
  assert.equal(injected.leftoverDelta, -4800)
})

test('computeOverviewLeftover normalizes floating-point zero and equal override without negative zero', () => {
  const floatTxs = [
    makeTx({ type: 'income', amount: 0.3, category: 'Paycheck' }),
    makeTx({ type: 'expense', amount: 0.1, category: 'Housing/Bills' }),
    makeTx({ type: 'expense', amount: 0.2, category: 'Groceries' }),
  ]
  const exactMatch = computeOverviewLeftover(floatTxs, true, {
    housingBillsOverride: 0.1,
  })
  assert.equal(exactMatch.isHousingSimulated, true)
  assert.equal(Object.is(exactMatch.leftover, 0), true)
  assert.equal(Object.is(exactMatch.actualLeftover, 0), true)
  assert.equal(Object.is(exactMatch.housingDelta, 0), true)
  assert.equal(Object.is(exactMatch.leftoverDelta, 0), true)
  assert.equal(Object.is(exactMatch.leftoverRate, 0), true)

  const zeroOverride = computeOverviewLeftover(floatTxs, true, {
    housingBillsOverride: -0,
  })
  assert.equal(zeroOverride.isHousingSimulated, true)
  assert.equal(Object.is(zeroOverride.effectiveHousingBills, 0), true)
})

test('computeOverviewExpenseCategories re-ranks, removes at $0, and injects Housing/Bills when absent', () => {
  const txs = [
    makeTx({ type: 'expense', amount: 600, category: 'Housing/Bills' }),
    makeTx({ type: 'expense', amount: 900, category: 'Groceries' }),
    makeTx({ type: 'expense', amount: 500, category: 'Dining Out' }),
  ]

  // Baseline: Groceries (45%), Housing/Bills (30%), Dining Out (25%)
  const baseline = computeOverviewExpenseCategories(txs)
  assert.deepEqual(
    baseline.map((c) => c.category),
    ['Groceries', 'Housing/Bills', 'Dining Out']
  )
  assert.equal(baseline[0].pct, 45)
  assert.equal(baseline[1].isSimulated, false)

  // Raised Housing/Bills jumps to #1 with updated percentages
  const raised = computeOverviewExpenseCategories(txs, {
    housingBillsOverride: 3600,
  })
  assert.deepEqual(
    raised.map((c) => c.category),
    ['Housing/Bills', 'Groceries', 'Dining Out']
  )
  assert.equal(raised[0].amount, 3600)
  assert.equal(raised[0].pct, 72)
  assert.equal(raised[0].isSimulated, true)
  assert.equal(raised[1].pct, 18)
  assert.equal(raised[1].isSimulated, false)

  // $0 override removes Housing/Bills from segments
  const removed = computeOverviewExpenseCategories(txs, {
    housingBillsOverride: 0,
  })
  assert.deepEqual(
    removed.map((c) => c.category),
    ['Groceries', 'Dining Out']
  )
  assert.equal(removed[0].amount, 900)
  assert.equal(Math.round(removed[0].pct), 64)

  // Month with no Housing/Bills transactions injects Housing/Bills when override > 0
  const noHousing = [
    makeTx({ type: 'expense', amount: 1200, category: 'Groceries' }),
    makeTx({ type: 'expense', amount: 400, category: 'Dining Out' }),
  ]
  const injected = computeOverviewExpenseCategories(noHousing, {
    housingBillsOverride: 2400,
  })
  assert.deepEqual(
    injected.map((c) => c.category),
    ['Housing/Bills', 'Groceries', 'Dining Out']
  )
  assert.equal(injected[0].isSimulated, true)
  assert.equal(injected[0].pct, 60)
})
