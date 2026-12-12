import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeDonutSegments,
  describeDonutSegmentPath,
  EXPENSE_CATEGORY_IDS,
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

test('computeDonutSegments produces exact 12-o-clock start and uniform angular gaps across 11 categories', () => {
  const radius = 68
  const segments = [
    { id: 'Housing/Bills', spent: 1000.0 },
    { id: 'Groceries', spent: 449.0 },
    { id: 'Shopping', spent: 341.0 },
    { id: 'Travel', spent: 135.0 },
    { id: 'Dining Out', spent: 113.0 },
    { id: 'Health', spent: 84.17 },
    { id: 'Pets', spent: 52.0 },
    { id: 'Transportation', spent: 39.0 },
    { id: 'Insurance', spent: 18.0 },
    { id: 'Entertainment', spent: 15.0 },
    { id: 'Education', spent: 5.0 },
  ]

  const single = computeDonutSegments([segments[0]], { radius })
  assert.equal(single.length, 1)
  assert.equal(single[0].isFullCircle, true)
  assert.ok(Math.abs(single[0].startAngle - -Math.PI / 2) < APPROX_EPSILON)
  assert.ok(Math.abs(single[0].endAngle - (3 * Math.PI) / 2) < APPROX_EPSILON)

  const layout = computeDonutSegments(segments, { radius })
  assert.equal(layout.length, 11)
  assert.ok(Math.abs(layout[0].startAngle - -Math.PI / 2) < APPROX_EPSILON)

  const expectedAngularGap = layout[0].gap / radius
  for (let i = 0; i < layout.length; i += 1) {
    assert.equal(layout[i].isFullCircle, false)
    if (i > 0) {
      const gapAngle = layout[i].startAngle - layout[i - 1].endAngle
      assert.ok(
        Math.abs(gapAngle - expectedAngularGap) < APPROX_EPSILON,
        `Expected angular gap ${expectedAngularGap} before ${layout[i].seg.id}, got ${gapAngle}`
      )
    }
  }

  const last = layout[layout.length - 1]
  const closingGapAngle = layout[0].startAngle + Math.PI * 2 - last.endAngle
  assert.ok(
    Math.abs(closingGapAngle - expectedAngularGap) < APPROX_EPSILON,
    `Expected closing angular gap ${expectedAngularGap}, got ${closingGapAngle}`
  )
})

test('describeDonutSegmentPath builds exact annular sector paths, full circles, and rejects invalid inputs', () => {
  const cx = 90
  const cy = 90
  const innerRadius = 58
  const outerRadius = 78

  // Small arc (sweep <= Math.PI -> largeArcFlag = 0)
  const smallStart = -Math.PI / 2 + 0.1
  const smallEnd = -Math.PI / 2 + 0.35
  const smallPath = describeDonutSegmentPath({
    cx,
    cy,
    innerRadius,
    outerRadius,
    startAngle: smallStart,
    endAngle: smallEnd,
  })
  const smallMatch = smallPath.match(
    /^M ([\d.-]+) ([\d.-]+) A ([\d.-]+) ([\d.-]+) 0 0 1 ([\d.-]+) ([\d.-]+) L ([\d.-]+) ([\d.-]+) A ([\d.-]+) ([\d.-]+) 0 0 0 ([\d.-]+) ([\d.-]+) Z$/
  )
  assert.ok(smallMatch, `Unexpected small arc path format: ${smallPath}`)
  const [
    ,
    x0Out,
    y0Out,
    rOutA,
    rOutB,
    x1Out,
    y1Out,
    x1In,
    y1In,
    rInA,
    rInB,
    x0In,
    y0In,
  ] = smallMatch.map(Number)
  assert.equal(rOutA, outerRadius)
  assert.equal(rOutB, outerRadius)
  assert.equal(rInA, innerRadius)
  assert.equal(rInB, innerRadius)
  assert.ok(Math.abs(Math.hypot(x0Out - cx, y0Out - cy) - outerRadius) < 1e-3)
  assert.ok(Math.abs(Math.hypot(x1Out - cx, y1Out - cy) - outerRadius) < 1e-3)
  assert.ok(Math.abs(Math.hypot(x1In - cx, y1In - cy) - innerRadius) < 1e-3)
  assert.ok(Math.abs(Math.hypot(x0In - cx, y0In - cy) - innerRadius) < 1e-3)
  assert.ok(
    Math.abs(Math.atan2(y0Out - cy, x0Out - cx) - smallStart) < 1e-3
  )
  assert.ok(
    Math.abs(Math.atan2(y0In - cy, x0In - cx) - smallStart) < 1e-3
  )
  assert.ok(Math.abs(Math.atan2(y1Out - cy, x1Out - cx) - smallEnd) < 1e-3)
  assert.ok(Math.abs(Math.atan2(y1In - cy, x1In - cx) - smallEnd) < 1e-3)

  // Large arc (sweep > Math.PI -> largeArcFlag = 1)
  const largeStart = -Math.PI / 2
  const largeEnd = -Math.PI / 2 + Math.PI * 1.4
  const largePath = describeDonutSegmentPath({
    cx,
    cy,
    innerRadius,
    outerRadius,
    startAngle: largeStart,
    endAngle: largeEnd,
  })
  assert.ok(
    /^M [\d.-]+ [\d.-]+ A 78 78 0 1 1 [\d.-]+ [\d.-]+ L [\d.-]+ [\d.-]+ A 58 58 0 1 0 [\d.-]+ [\d.-]+ Z$/.test(
      largePath
    ),
    `Unexpected large arc path format: ${largePath}`
  )

  // Full circle path (even-odd outer CW + inner CCW)
  const fullPath = describeDonutSegmentPath({
    cx,
    cy,
    innerRadius,
    outerRadius,
    startAngle: -Math.PI / 2,
    endAngle: (3 * Math.PI) / 2,
    isFullCircle: true,
  })
  assert.equal(
    fullPath,
    'M 90 12 A 78 78 0 1 1 90 168 A 78 78 0 1 1 90 12 Z M 90 32 A 58 58 0 1 0 90 148 A 58 58 0 1 0 90 32 Z'
  )

  // Invalid / degenerate inputs
  assert.equal(
    describeDonutSegmentPath({
      cx,
      cy,
      innerRadius,
      outerRadius,
      startAngle: 1,
      endAngle: 1,
    }),
    ''
  )
  assert.equal(
    describeDonutSegmentPath({
      cx,
      cy,
      innerRadius: 78,
      outerRadius: 58,
      startAngle: 0,
      endAngle: 1,
    }),
    ''
  )
})
