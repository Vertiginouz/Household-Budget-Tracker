import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeDonutSegments,
  EXPENSE_CATEGORY_IDS,
  filterTransactionsByMember,
  normalizeCategoryLimits,
  normalizeExpenseCategory,
} from '../src/utils/spending.ts'

const APPROX_EPSILON = 1e-9

test('normalizeExpenseCategory preserves canonical categories and migrates legacy or unknown categories', () => {
  for (const id of EXPENSE_CATEGORY_IDS) {
    assert.equal(normalizeExpenseCategory(id), id)
    assert.equal(normalizeExpenseCategory(`  ${id}  `), id)
  }

  assert.equal(normalizeExpenseCategory('Health/Personal'), 'Health')
  assert.equal(normalizeExpenseCategory('  Health/Personal  '), 'Health')

  assert.equal(normalizeExpenseCategory('Savings'), 'Other')
  assert.equal(normalizeExpenseCategory('Unrecognized Category'), 'Other')
  assert.equal(normalizeExpenseCategory(''), 'Other')
  assert.equal(normalizeExpenseCategory('   '), 'Other')
  assert.equal(normalizeExpenseCategory(null), 'Other')
  assert.equal(normalizeExpenseCategory(undefined), 'Other')
})

test('normalizeCategoryLimits migrates Health/Personal, prefers canonical Health, and strips invalid entries', () => {
  assert.deepEqual(normalizeCategoryLimits(null), {})
  assert.deepEqual(normalizeCategoryLimits(undefined), {})

  assert.deepEqual(
    normalizeCategoryLimits({
      Groceries: 600,
      'Health/Personal': 150,
    }),
    {
      Groceries: 600,
      Health: 150,
    }
  )

  assert.deepEqual(
    normalizeCategoryLimits({
      Health: 225,
      'Health/Personal': 150,
      'Dining Out': 0,
      Shopping: -50,
      Travel: Number.NaN,
      Pets: Number.POSITIVE_INFINITY,
      UnknownKey: 100,
      Savings: 400,
    } as Record<string, unknown>),
    {
      Health: 225,
    }
  )
})

test('computeDonutSegments returns empty array for empty or non-positive segments', () => {
  assert.deepEqual(computeDonutSegments([]), [])
  assert.deepEqual(
    computeDonutSegments([
      { id: 'Groceries', spent: 0 },
      { id: 'Dining Out', spent: -25 },
      { id: 'Travel', spent: Number.NaN },
      { id: 'Shopping', spent: Number.POSITIVE_INFINITY },
    ]),
    []
  )
})

test('computeDonutSegments fills full circumference with zero gap for a single active category', () => {
  const radius = 68
  const circumference = 2 * Math.PI * radius
  const layout = computeDonutSegments([{ id: 'Groceries', spent: 425.5 }], {
    radius,
  })

  assert.equal(layout.length, 1)
  assert.equal(layout[0].seg.id, 'Groceries')
  assert.ok(Math.abs(layout[0].visibleLength - circumference) < APPROX_EPSILON)
  assert.equal(layout[0].dashOffset, 0)
  assert.equal(layout[0].startLength, 0)
  assert.ok(Math.abs(layout[0].endLength - circumference) < APPROX_EPSILON)
  assert.equal(layout[0].gap, 0)
})

test('computeDonutSegments closes full 100% ring and keeps tiny 0.4% slice visible in 10-category month', () => {
  const rawExpenses = [
    { category: 'Groceries', amount: 440.0 },
    { category: 'Shopping', amount: 337.0 },
    { category: 'Travel', amount: 128.0 },
    { category: 'Dining Out', amount: 104.0 },
    { category: 'Health/Personal', amount: 64.17 },
    { category: 'Pets', amount: 46.0 },
    { category: 'Transportation', amount: 53.0 },
    { category: 'Health', amount: 55.0 },
    { category: 'Insurance', amount: 16.0 },
    { category: 'Entertainment', amount: 14.0 },
    { category: 'Education', amount: 5.0 }, // ~0.4% of $1,262.17
  ]

  const totalSpent = rawExpenses.reduce((sum, tx) => sum + tx.amount, 0)
  const grouped = new Map<string, number>()
  for (const tx of rawExpenses) {
    const key = normalizeExpenseCategory(tx.category)
    grouped.set(key, (grouped.get(key) ?? 0) + tx.amount)
  }

  const activeSegments = Array.from(grouped.entries())
    .map(([id, spent]) => ({ id, spent }))
    .sort((a, b) => b.spent - a.spent)

  assert.equal(activeSegments.length, 10)
  assert.equal(
    activeSegments.reduce((sum, s) => sum + s.spent, 0),
    totalSpent
  )

  const radius = 68
  const circumference = 2 * Math.PI * radius
  const layout = computeDonutSegments(activeSegments, { radius })

  assert.equal(layout.length, 10)
  assert.deepEqual(
    layout.map((entry) => entry.seg.id),
    activeSegments.map((s) => s.id)
  )

  for (let i = 0; i < layout.length; i += 1) {
    const item = layout[i]
    assert.ok(
      item.visibleLength >= 2.5 - APPROX_EPSILON,
      `Expected ${item.seg.id} visibleLength >= 2.5, got ${item.visibleLength}`
    )
    assert.equal(item.dashOffset, -item.startLength)
    if (i > 0) {
      const prev = layout[i - 1]
      assert.ok(
        Math.abs(item.startLength - (prev.endLength + prev.gap)) <
          APPROX_EPSILON
      )
    }
  }

  const last = layout[layout.length - 1]
  assert.ok(Math.abs(last.endLength + last.gap - circumference) < APPROX_EPSILON)
})

test('computeDonutSegments keeps all 16 categories visible and non-overlapping under extreme skew', () => {
  const segments = EXPENSE_CATEGORY_IDS.map((id, idx) => ({
    id,
    spent: idx === 0 ? 10000 : 0.01,
  }))

  const radius = 68
  const circumference = 2 * Math.PI * radius
  const layout = computeDonutSegments(segments, { radius })

  assert.equal(layout.length, 16)
  for (let i = 0; i < layout.length; i += 1) {
    const item = layout[i]
    assert.ok(
      item.visibleLength >= 2.5 - APPROX_EPSILON,
      `Expected ${item.seg.id} visibleLength >= 2.5, got ${item.visibleLength}`
    )
    if (i > 0) {
      const prev = layout[i - 1]
      assert.ok(item.startLength > prev.endLength)
      assert.ok(
        Math.abs(item.startLength - (prev.endLength + prev.gap)) <
          APPROX_EPSILON
      )
    }
  }

  const totalPainted = layout.reduce((sum, item) => sum + item.visibleLength, 0)
  const totalGaps = layout.reduce((sum, item) => sum + item.gap, 0)
  assert.ok(Math.abs(totalPainted + totalGaps - circumference) < APPROX_EPSILON)

  const last = layout[layout.length - 1]
  assert.ok(Math.abs(last.endLength + last.gap - circumference) < APPROX_EPSILON)
})

test('filterTransactionsByMember filters by all, individual members, and Family case-insensitively', () => {
  const expenses = [
    { id: '1', amount: 120, loggedByEmail: 'awong605@gmail.com' },
    { id: '2', amount: 85, loggedByEmail: 'SOKOLOVADI93@gmail.com' },
    { id: '3', amount: 240, loggedByEmail: 'family@hearth.local' },
    { id: '4', amount: 60, loggedByEmail: ' FAMILY@HEARTH.LOCAL ' },
  ]

  assert.deepEqual(
    filterTransactionsByMember(expenses, 'all').map((e) => e.id),
    ['1', '2', '3', '4']
  )
  assert.deepEqual(
    filterTransactionsByMember(expenses, 'awong605@gmail.com').map((e) => e.id),
    ['1']
  )
  assert.deepEqual(
    filterTransactionsByMember(expenses, 'sokolovadi93@gmail.com').map(
      (e) => e.id
    ),
    ['2']
  )
  assert.deepEqual(
    filterTransactionsByMember(expenses, 'family@hearth.local').map(
      (e) => e.id
    ),
    ['3', '4']
  )
  assert.deepEqual(
    filterTransactionsByMember(expenses, 'nobody@example.com'),
    []
  )
})
