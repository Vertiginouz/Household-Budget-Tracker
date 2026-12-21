import assert from 'node:assert/strict'
import test from 'node:test'
import type { Transaction } from '../src/types.ts'
import {
  CANONICAL_SAVINGS_CATEGORY_IDS,
  computeSavingsBreakdown,
  computeSavingsDonutSegments,
  DEFAULT_INCLUDE_PRETAX_RETIREMENT,
  normalizeSavingsCategory,
} from '../src/utils/savings.ts'

const APPROX_EPSILON = 1e-9

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-1',
    type: 'savings',
    amount: 100,
    category: 'Vacation',
    note: '',
    date: '2026-12-10',
    loggedByName: 'Alex Wong',
    loggedByEmail: 'awong605@gmail.com',
    createdAt: 1700000000000,
    ...overrides,
  }
}

test('DEFAULT_INCLUDE_PRETAX_RETIREMENT is false by default', () => {
  assert.equal(DEFAULT_INCLUDE_PRETAX_RETIREMENT, false)

  const defaultResult = computeSavingsBreakdown(
    [
      makeTx({ id: 'house-1', amount: 400, category: 'House' }),
      makeTx({ id: 'pretax-1', amount: 600, category: 'Pre-tax retirement' }),
    ],
    '2026-12'
  )
  assert.equal(defaultResult.totalSaved, 400)
  assert.equal(defaultResult.preTaxTotal, 600)
  assert.equal(
    defaultResult.categories.some((c) => c.category === 'Pre-tax retirement'),
    false
  )
})

test('normalizeSavingsCategory preserves canonical categories and legacy Savings, mapping unknown values to Savings', () => {
  for (const id of CANONICAL_SAVINGS_CATEGORY_IDS) {
    assert.equal(normalizeSavingsCategory(id), id)
    assert.equal(normalizeSavingsCategory(`  ${id}  `), id)
  }

  assert.equal(normalizeSavingsCategory('Savings'), 'Savings')
  assert.equal(normalizeSavingsCategory('  Savings  '), 'Savings')
  assert.equal(normalizeSavingsCategory('Unknown Bucket'), 'Savings')
  assert.equal(normalizeSavingsCategory(''), 'Savings')
  assert.equal(normalizeSavingsCategory(null), 'Savings')
  assert.equal(normalizeSavingsCategory(undefined), 'Savings')
})

test('computeSavingsBreakdown aggregates month savings, sorts categories desc and items newest first, and ignores non-savings/other months', () => {
  const txs: Transaction[] = [
    makeTx({
      id: 'exp-1',
      type: 'expense',
      amount: 500,
      category: 'Groceries',
      date: '2026-12-05',
    }),
    makeTx({
      id: 'inc-1',
      type: 'income',
      amount: 5000,
      category: 'Paycheck',
      date: '2026-12-01',
    }),
    makeTx({
      id: 'prev-month-sav',
      type: 'savings',
      amount: 900,
      category: 'House',
      date: '2026-11-20',
    }),
    makeTx({
      id: 'vac-older',
      amount: 200,
      category: 'Vacation',
      note: 'Flights',
      date: '2026-12-03',
      createdAt: 1000,
    }),
    makeTx({
      id: 'vac-newer',
      amount: 300,
      category: 'Vacation',
      note: 'Hotel',
      date: '2026-12-15',
      createdAt: 2000,
    }),
    makeTx({
      id: 'house-1',
      amount: 1000,
      category: 'House',
      note: 'Down payment',
      date: '2026-12-08',
    }),
    makeTx({
      id: 'pretax-1',
      amount: 500,
      category: 'Pre-tax retirement',
      note: '401k',
      date: '2026-12-01',
    }),
  ]

  const result = computeSavingsBreakdown(txs, '2026-12', true)

  assert.equal(result.totalSaved, 2000)
  assert.equal(result.preTaxTotal, 500)
  assert.equal(result.monthSavings.length, 4)

  // Legacy 'Savings' is omitted when no legacy transactions exist in the month
  assert.equal(result.categories.length, CANONICAL_SAVINGS_CATEGORY_IDS.length)
  assert.equal(
    result.categories.some((c) => c.category === 'Savings'),
    false
  )

  // Sorted by saved descending: House (1000), Vacation (500), Pre-tax retirement (500)
  assert.equal(result.categories[0].category, 'House')
  assert.equal(result.categories[0].saved, 1000)
  assert.equal(result.categories[0].pct, 50)
  assert.equal(result.categories[0].isPreTax, false)

  const vac = result.categories.find((c) => c.category === 'Vacation')!
  assert.equal(vac.saved, 500)
  assert.equal(vac.pct, 25)
  assert.deepEqual(
    vac.items.map((t) => t.id),
    ['vac-newer', 'vac-older']
  )

  const preTax = result.categories.find(
    (c) => c.category === 'Pre-tax retirement'
  )!
  assert.equal(preTax.saved, 500)
  assert.equal(preTax.pct, 25)
  assert.equal(preTax.isPreTax, true)

  assert.equal(result.activeSegments.length, 3)
})

test('computeSavingsBreakdown includes legacy Savings category when legacy entries exist', () => {
  const txs: Transaction[] = [
    makeTx({ id: 'legacy-1', amount: 250, category: 'Savings' }),
    makeTx({ id: 'cars-1', amount: 750, category: 'Cars' }),
  ]

  const result = computeSavingsBreakdown(txs, '2026-12', true)

  assert.equal(result.totalSaved, 1000)
  assert.equal(
    result.categories.length,
    CANONICAL_SAVINGS_CATEGORY_IDS.length + 1
  )

  const legacy = result.categories.find((c) => c.category === 'Savings')
  assert.ok(legacy)
  assert.equal(legacy.saved, 250)
  assert.equal(legacy.pct, 25)
  assert.equal(legacy.isPreTax, false)
  assert.equal(result.activeSegments.length, 2)
})

test('computeSavingsBreakdown excludes Pre-tax retirement when toggle is OFF and recalculates percentages', () => {
  const txs: Transaction[] = [
    makeTx({ id: 'house-1', amount: 600, category: 'House' }),
    makeTx({ id: 'vac-1', amount: 400, category: 'Vacation' }),
    makeTx({ id: 'pretax-1', amount: 1000, category: 'Pre-tax retirement' }),
  ]

  const withPreTax = computeSavingsBreakdown(txs, '2026-12', true)
  assert.equal(withPreTax.totalSaved, 2000)
  assert.equal(withPreTax.preTaxTotal, 1000)
  assert.equal(
    withPreTax.categories.find((c) => c.category === 'House')?.pct,
    30
  )

  const withoutPreTax = computeSavingsBreakdown(txs, '2026-12', false)
  assert.equal(withoutPreTax.totalSaved, 1000)
  assert.equal(withoutPreTax.preTaxTotal, 1000)
  assert.equal(
    withoutPreTax.categories.some((c) => c.category === 'Pre-tax retirement'),
    false
  )
  assert.equal(
    withoutPreTax.categories.length,
    CANONICAL_SAVINGS_CATEGORY_IDS.length - 1
  )
  assert.equal(
    withoutPreTax.categories.find((c) => c.category === 'House')?.pct,
    60
  )
  assert.equal(
    withoutPreTax.categories.find((c) => c.category === 'Vacation')?.pct,
    40
  )
  assert.equal(withoutPreTax.activeSegments.length, 2)
})

test('computeSavingsBreakdown handles month with only Pre-tax retirement when toggled OFF', () => {
  const txs: Transaction[] = [
    makeTx({ id: 'pretax-only', amount: 750, category: 'Pre-tax retirement' }),
  ]

  const result = computeSavingsBreakdown(txs, '2026-12', false)
  assert.equal(result.totalSaved, 0)
  assert.equal(result.preTaxTotal, 750)
  assert.equal(result.activeSegments.length, 0)
  assert.equal(result.monthSavings.length, 0)
})

test('computeSavingsDonutSegments forms complete ring and keeps tiny slices visible', () => {
  const txs: Transaction[] = [
    makeTx({ id: 'h', amount: 2500, category: 'House' }),
    makeTx({ id: 'v', amount: 800, category: 'Vacation' }),
    makeTx({ id: 'p', amount: 500, category: 'Pre-tax retirement' }),
    makeTx({ id: 'g', amount: 10, category: 'Guilt-free' }), // ~0.26% tiny slice
    makeTx({ id: 'l', amount: 150, category: 'Savings' }),
  ]

  const { activeSegments } = computeSavingsBreakdown(txs, '2026-12', true)
  const radius = 68
  const circumference = 2 * Math.PI * radius
  const layout = computeSavingsDonutSegments(activeSegments, { radius })

  assert.equal(layout.length, 5)
  for (let i = 0; i < layout.length; i += 1) {
    assert.ok(layout[i].visibleLength >= 2.5 - APPROX_EPSILON)
    assert.equal(layout[i].dashOffset, -layout[i].startLength)
    if (i > 0) {
      const prev = layout[i - 1]
      assert.ok(
        Math.abs(layout[i].startLength - (prev.endLength + prev.gap)) <
          APPROX_EPSILON
      )
    }
  }

  const last = layout[layout.length - 1]
  assert.ok(Math.abs(last.endLength + last.gap - circumference) < APPROX_EPSILON)

  // Single active segment fills entire ring with 0 gap
  const single = computeSavingsDonutSegments([activeSegments[0]], { radius })
  assert.equal(single.length, 1)
  assert.ok(Math.abs(single[0].visibleLength - circumference) < APPROX_EPSILON)
  assert.equal(single[0].gap, 0)
})
