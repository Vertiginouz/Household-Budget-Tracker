import assert from 'node:assert/strict'
import test from 'node:test'
import type { RecurringRule, Transaction } from '../src/types.ts'
import {
  buildRecurringTransaction,
  buildRuleFromTransaction,
  formatFrequencyLabel,
  getConversionLastGeneratedDate,
  getDaysInMonth,
  getDueOccurrences,
  getNextDueDate,
  getOccurrencesUpTo,
  getRecurringTransactionId,
  getResumeLastGeneratedDate,
  isRuleEnded,
  planRecurringSync,
} from '../src/utils/recurring.ts'

function makeRule(overrides: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id: 'rule123abc',
    type: 'expense',
    amount: 2200,
    category: 'Housing/Bills',
    note: 'Rent',
    frequency: 'monthly',
    dayOfMonth: 1,
    startDate: '2026-01-01',
    endDate: null,
    paused: false,
    lastGeneratedDate: null,
    createdByName: 'Alex Wong',
    createdByEmail: 'awong605@gmail.com',
    createdAt: 1700000000000,
    ...overrides,
  }
}

test('getDaysInMonth handles short months and leap years', () => {
  assert.equal(getDaysInMonth(2026, 2), 28)
  assert.equal(getDaysInMonth(2028, 2), 29)
  assert.equal(getDaysInMonth(2100, 2), 28)
  assert.equal(getDaysInMonth(2026, 4), 30)
  assert.equal(getDaysInMonth(2026, 12), 31)
})

test('weekly and biweekly schedules generate exact 7-day and 14-day intervals', () => {
  const weekly = makeRule({
    type: 'savings',
    category: 'Vacation',
    frequency: 'weekly',
    dayOfMonth: null,
    startDate: '2026-02-01',
  })
  assert.deepEqual(getOccurrencesUpTo(weekly, '2026-03-01'), [
    '2026-02-01',
    '2026-02-08',
    '2026-02-15',
    '2026-02-22',
    '2026-03-01',
  ])

  const biweekly = makeRule({
    type: 'income',
    category: 'Paycheck',
    frequency: 'biweekly',
    dayOfMonth: null,
    startDate: '2026-01-16',
  })
  assert.deepEqual(getOccurrencesUpTo(biweekly, '2026-02-28'), [
    '2026-01-16',
    '2026-01-30',
    '2026-02-13',
    '2026-02-27',
  ])
})

test('monthly day 31 clamps safely in Feb & 30-day months without drifting', () => {
  const rule31 = makeRule({
    frequency: 'monthly',
    dayOfMonth: 31,
    startDate: '2026-01-31',
  })

  assert.deepEqual(getOccurrencesUpTo(rule31, '2026-05-31'), [
    '2026-01-31',
    '2026-02-28',
    '2026-03-31',
    '2026-04-30',
    '2026-05-31',
  ])

  // Leap year Feb 2028 should hit Feb 29, then return to Mar 31
  const leapRule = makeRule({
    frequency: 'monthly',
    dayOfMonth: 31,
    startDate: '2028-01-31',
  })
  assert.deepEqual(getOccurrencesUpTo(leapRule, '2028-04-30'), [
    '2028-01-31',
    '2028-02-29',
    '2028-03-31',
    '2028-04-30',
  ])
})

test('monthly rule starting after dayOfMonth skips initial earlier month day', () => {
  const rule = makeRule({
    frequency: 'monthly',
    dayOfMonth: 5,
    startDate: '2026-01-10',
  })
  assert.deepEqual(getOccurrencesUpTo(rule, '2026-03-10'), [
    '2026-02-05',
    '2026-03-05',
  ])
  assert.equal(getNextDueDate(rule, '2026-01-10'), '2026-02-05')
})

test('yearly schedule handles Feb 29 across non-leap and leap years', () => {
  const yearlyLeap = makeRule({
    frequency: 'yearly',
    dayOfMonth: null,
    startDate: '2024-02-29',
  })
  assert.deepEqual(getOccurrencesUpTo(yearlyLeap, '2028-03-01'), [
    '2024-02-29',
    '2025-02-28',
    '2026-02-28',
    '2027-02-28',
    '2028-02-29',
  ])
})

test('endDate stops occurrence generation and marks rule ended', () => {
  const bounded = makeRule({
    frequency: 'monthly',
    dayOfMonth: 15,
    startDate: '2026-01-15',
    endDate: '2026-03-01',
    lastGeneratedDate: '2026-02-15',
  })

  assert.deepEqual(getDueOccurrences(bounded, '2026-05-01'), [])
  assert.equal(getNextDueDate(bounded, '2026-03-10'), null)
  assert.equal(isRuleEnded(bounded, '2026-03-10'), true)
})

test('deterministic IDs and planRecurringSync prevent duplicates across reloads and concurrent devices', () => {
  const expenseRule = makeRule({
    id: 'exp01',
    type: 'expense',
    amount: 120,
    category: 'Housing/Bills',
    frequency: 'monthly',
    dayOfMonth: 31,
    startDate: '2026-01-31',
  })
  const savingsRule = makeRule({
    id: 'sav01',
    type: 'savings',
    amount: 500,
    category: 'Pre-tax retirement',
    note: '401k',
    frequency: 'monthly',
    dayOfMonth: 15,
    startDate: '2026-02-15',
  })

  // Device A opens on 2026-02-28
  const planA = planRecurringSync([expenseRule, savingsRule], [], '2026-02-28')
  assert.equal(planA.transactionsToUpsert.length, 3)
  assert.deepEqual(
    planA.transactionsToUpsert.map((t) => t.id),
    [
      getRecurringTransactionId('exp01', '2026-01-31'),
      getRecurringTransactionId('exp01', '2026-02-28'),
      getRecurringTransactionId('sav01', '2026-02-15'),
    ]
  )
  assert.equal(planA.transactionsToUpsert[0].id, 'recurring_exp01_2026-01-31')
  assert.equal(planA.transactionsToUpsert[1].id, 'recurring_exp01_2026-02-28')
  assert.equal(planA.transactionsToUpsert[2].type, 'savings')
  assert.equal(planA.transactionsToUpsert[2].category, 'Pre-tax retirement')

  // Device B opens simultaneously with same stale rules, or after transactions synced
  const planB = planRecurringSync(
    [expenseRule, savingsRule],
    planA.transactionsToUpsert,
    '2026-02-28'
  )
  assert.equal(planB.transactionsToUpsert.length, 0)

  // Deleting one past transaction does not resurrect it when lastGeneratedDate moved forward
  const updatedExpRule: RecurringRule = {
    ...expenseRule,
    lastGeneratedDate: '2026-02-28',
  }
  const remainingTx: Transaction[] = [
    buildRecurringTransaction(expenseRule, '2026-01-31'),
  ]
  const planAfterDelete = planRecurringSync(
    [updatedExpRule],
    remainingTx,
    '2026-02-28'
  )
  assert.equal(planAfterDelete.transactionsToUpsert.length, 0)
})

test('pause and resume skips missed cycles without backfilling', () => {
  const rule = makeRule({
    id: 'pause01',
    frequency: 'weekly',
    dayOfMonth: null,
    startDate: '2026-01-01',
    paused: true,
    lastGeneratedDate: '2026-01-08',
  })

  // While paused on 2026-02-01, nothing is due
  assert.deepEqual(getDueOccurrences(rule, '2026-02-01'), [])
  assert.equal(getNextDueDate(rule, '2026-02-01'), '2026-02-05')

  // Resume on 2026-02-01 -> lastGeneratedDate advances to 2026-01-31 so Jan 15/22/29 are skipped
  const resumedRule: RecurringRule = {
    ...rule,
    paused: false,
    lastGeneratedDate: getResumeLastGeneratedDate(rule, '2026-02-01'),
  }
  assert.equal(resumedRule.lastGeneratedDate, '2026-01-31')
  assert.deepEqual(getDueOccurrences(resumedRule, '2026-02-01'), [])
  assert.equal(getNextDueDate(resumedRule, '2026-02-01'), '2026-02-05')
  assert.deepEqual(getDueOccurrences(resumedRule, '2026-02-05'), [
    '2026-02-05',
  ])
})

test('monthly day 29 and 30 clamp safely in February and preserve target day later', () => {
  const rule29 = makeRule({
    frequency: 'monthly',
    dayOfMonth: 29,
    startDate: '2026-01-29',
  })
  assert.deepEqual(getOccurrencesUpTo(rule29, '2026-04-30'), [
    '2026-01-29',
    '2026-02-28',
    '2026-03-29',
    '2026-04-29',
  ])

  const rule30 = makeRule({
    frequency: 'monthly',
    dayOfMonth: 30,
    startDate: '2028-01-30',
  })
  assert.deepEqual(getOccurrencesUpTo(rule30, '2028-03-31'), [
    '2028-01-30',
    '2028-02-29',
    '2028-03-30',
  ])
})

test('auto-generated savings stay excluded from spending totals and pre-tax retirement stays excluded from leftover', () => {
  const rules: RecurringRule[] = [
    makeRule({
      id: 'inc1',
      type: 'income',
      amount: 5000,
      category: 'Paycheck',
      frequency: 'monthly',
      dayOfMonth: 1,
      startDate: '2026-02-01',
    }),
    makeRule({
      id: 'exp1',
      type: 'expense',
      amount: 1800,
      category: 'Housing/Bills',
      frequency: 'monthly',
      dayOfMonth: 1,
      startDate: '2026-02-01',
    }),
    makeRule({
      id: 'sav1',
      type: 'savings',
      amount: 400,
      category: 'Vacation',
      frequency: 'monthly',
      dayOfMonth: 5,
      startDate: '2026-02-05',
    }),
    makeRule({
      id: 'sav2',
      type: 'savings',
      amount: 600,
      category: 'Pre-tax retirement',
      frequency: 'monthly',
      dayOfMonth: 5,
      startDate: '2026-02-05',
    }),
  ]

  const { transactionsToUpsert } = planRecurringSync(rules, [], '2026-02-10')
  assert.equal(transactionsToUpsert.length, 4)

  const totalIncome = transactionsToUpsert
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + t.amount, 0)
  const totalSpending = transactionsToUpsert
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + t.amount, 0)
  const totalSavings = transactionsToUpsert
    .filter((t) => t.type === 'savings')
    .reduce((s, t) => s + t.amount, 0)
  const leftoverSavings = transactionsToUpsert
    .filter((t) => t.type === 'savings' && t.category !== 'Pre-tax retirement')
    .reduce((s, t) => s + t.amount, 0)
  const leftover = totalIncome - totalSpending - leftoverSavings

  assert.equal(totalIncome, 5000)
  assert.equal(totalSpending, 1800)
  assert.equal(totalSavings, 1000)
  assert.equal(leftoverSavings, 400)
  assert.equal(leftover, 2800)
})

test('formatFrequencyLabel formats human-readable labels', () => {
  assert.equal(formatFrequencyLabel('weekly'), 'Weekly')
  assert.equal(
    formatFrequencyLabel('biweekly'),
    'Bi-Weekly (Every 2 Weeks)'
  )
  assert.equal(formatFrequencyLabel('monthly', 31), 'Monthly · 31st')
  assert.equal(formatFrequencyLabel('monthly', 22), 'Monthly · 22nd')
  assert.equal(formatFrequencyLabel('yearly'), 'Yearly')
})

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'manual_tx_100',
    type: 'expense',
    amount: 45.5,
    category: 'Groceries',
    note: 'Weekly Groceries',
    date: '2026-04-30',
    loggedByName: 'Alex Wong',
    loggedByEmail: 'awong605@gmail.com',
    createdAt: 1710000000123,
    ...overrides,
  }
}

test('getConversionLastGeneratedDate returns max(entryDate, todayISO)', () => {
  assert.equal(
    getConversionLastGeneratedDate('2026-01-10', '2026-04-30'),
    '2026-04-30'
  )
  assert.equal(
    getConversionLastGeneratedDate('2026-04-30', '2026-04-30'),
    '2026-04-30'
  )
  assert.equal(
    getConversionLastGeneratedDate('2026-06-15', '2026-04-30'),
    '2026-06-15'
  )
})

test('converting past-dated entries skips backfill across weekly, biweekly, monthly, and yearly', () => {
  const todayISO = '2026-04-30'

  // Weekly: Jan 5 (Mon) -> Apr 27 was last Mon before Apr 30; next is May 4
  const weeklyRes = buildRuleFromTransaction(
    makeTx({ date: '2026-01-05' }),
    { frequency: 'weekly' },
    { todayISO, ruleId: 'wk_past', now: 1720000000000 }
  )
  assert.equal(weeklyRes.rule.startDate, '2026-01-05')
  assert.equal(weeklyRes.rule.lastGeneratedDate, todayISO)
  assert.deepEqual(
    planRecurringSync([weeklyRes.rule], [weeklyRes.linkedTransaction], todayISO),
    { transactionsToUpsert: [], ruleUpdates: [] }
  )
  assert.equal(getNextDueDate(weeklyRes.rule, todayISO), '2026-05-04')
  const weeklyNextSync = planRecurringSync(
    [weeklyRes.rule],
    [weeklyRes.linkedTransaction],
    '2026-05-04'
  )
  assert.equal(weeklyNextSync.transactionsToUpsert.length, 1)
  assert.equal(weeklyNextSync.transactionsToUpsert[0].date, '2026-05-04')

  // Bi-weekly: Jan 9 -> Apr 17 was previous cycle; next is May 1
  const biweeklyRes = buildRuleFromTransaction(
    makeTx({ type: 'income', category: 'Paycheck', date: '2026-01-09' }),
    { frequency: 'biweekly' },
    { todayISO, ruleId: 'bw_past' }
  )
  assert.equal(biweeklyRes.rule.startDate, '2026-01-09')
  assert.equal(biweeklyRes.rule.lastGeneratedDate, todayISO)
  assert.equal(
    planRecurringSync(
      [biweeklyRes.rule],
      [biweeklyRes.linkedTransaction],
      todayISO
    ).transactionsToUpsert.length,
    0
  )
  assert.equal(getNextDueDate(biweeklyRes.rule, todayISO), '2026-05-01')
  assert.deepEqual(
    planRecurringSync(
      [biweeklyRes.rule],
      [biweeklyRes.linkedTransaction],
      '2026-05-01'
    ).transactionsToUpsert.map((t) => t.date),
    ['2026-05-01']
  )

  // Monthly (regular day 10 from Feb 10 on Apr 30 -> skips Mar 10 & Apr 10, next is May 10)
  const monthlyRes = buildRuleFromTransaction(
    makeTx({ date: '2026-02-10' }),
    { frequency: 'monthly', dayOfMonth: 10 },
    { todayISO, ruleId: 'mo_past' }
  )
  assert.equal(monthlyRes.rule.startDate, '2026-02-10')
  assert.equal(monthlyRes.rule.lastGeneratedDate, todayISO)
  assert.equal(
    planRecurringSync(
      [monthlyRes.rule],
      [monthlyRes.linkedTransaction],
      todayISO
    ).transactionsToUpsert.length,
    0
  )
  assert.equal(getNextDueDate(monthlyRes.rule, todayISO), '2026-05-10')

  // Yearly including Feb 29 leap anchor
  const yearlySkipRes = buildRuleFromTransaction(
    makeTx({ date: '2024-02-29' }),
    { frequency: 'yearly' },
    { todayISO: '2026-03-01', ruleId: 'yr_past_skip' }
  )
  assert.equal(yearlySkipRes.rule.startDate, '2024-02-29')
  assert.equal(yearlySkipRes.rule.lastGeneratedDate, '2026-03-01')
  assert.equal(
    planRecurringSync(
      [yearlySkipRes.rule],
      [yearlySkipRes.linkedTransaction],
      '2026-03-01'
    ).transactionsToUpsert.length,
    0
  )
  assert.equal(
    getNextDueDate(yearlySkipRes.rule, '2026-03-01'),
    '2027-02-28'
  )

  const yearlyBeforeClampRes = buildRuleFromTransaction(
    makeTx({ date: '2024-02-29' }),
    { frequency: 'yearly' },
    { todayISO: '2026-02-15', ruleId: 'yr_past_feb' }
  )
  assert.equal(
    getNextDueDate(yearlyBeforeClampRes.rule, '2026-02-15'),
    '2026-02-28'
  )
  const yearlySync2028 = planRecurringSync(
    [{ ...yearlyBeforeClampRes.rule, lastGeneratedDate: '2027-02-28' }],
    [yearlyBeforeClampRes.linkedTransaction],
    '2028-02-29'
  )
  assert.deepEqual(
    yearlySync2028.transactionsToUpsert.map((t) => t.date),
    ['2028-02-29']
  )
})

test('converting past monthly entries with days 29, 30, and 31 clamps short months cleanly without backfill', () => {
  // Day 31: Jan 31 converted on Feb 10 -> next is Feb 28, then Mar 31
  const res31Feb = buildRuleFromTransaction(
    makeTx({ date: '2026-01-31' }),
    { frequency: 'monthly', dayOfMonth: 31 },
    { todayISO: '2026-02-10', ruleId: 'mo31_feb' }
  )
  assert.equal(
    planRecurringSync([res31Feb.rule], [res31Feb.linkedTransaction], '2026-02-10')
      .transactionsToUpsert.length,
    0
  )
  assert.equal(getNextDueDate(res31Feb.rule, '2026-02-10'), '2026-02-28')
  const feb28Sync = planRecurringSync(
    [res31Feb.rule],
    [res31Feb.linkedTransaction],
    '2026-02-28'
  )
  assert.deepEqual(
    feb28Sync.transactionsToUpsert.map((t) => t.date),
    ['2026-02-28']
  )
  assert.equal(
    getNextDueDate(
      { ...res31Feb.rule, lastGeneratedDate: '2026-02-28' },
      '2026-02-28'
    ),
    '2026-03-31'
  )

  // Day 31: Jan 31 converted on Mar 5 -> skips Feb 28, next is Mar 31
  const res31Mar = buildRuleFromTransaction(
    makeTx({ date: '2026-01-31' }),
    { frequency: 'monthly', dayOfMonth: 31 },
    { todayISO: '2026-03-05', ruleId: 'mo31_mar' }
  )
  assert.equal(getNextDueDate(res31Mar.rule, '2026-03-05'), '2026-03-31')

  // Day 31: Jan 31 converted on Apr 10 -> skips Jan/Feb/Mar, next clamps to Apr 30
  const res31Apr = buildRuleFromTransaction(
    makeTx({ date: '2026-01-31' }),
    { frequency: 'monthly', dayOfMonth: 31 },
    { todayISO: '2026-04-10', ruleId: 'mo31_apr' }
  )
  assert.equal(getNextDueDate(res31Apr.rule, '2026-04-10'), '2026-04-30')

  // Day 29: Jan 29 converted on Feb 15 -> next clamps to Feb 28, then Mar 29
  const res29 = buildRuleFromTransaction(
    makeTx({ date: '2026-01-29' }),
    { frequency: 'monthly', dayOfMonth: 29 },
    { todayISO: '2026-02-15', ruleId: 'mo29' }
  )
  assert.equal(getNextDueDate(res29.rule, '2026-02-15'), '2026-02-28')
  assert.equal(
    getNextDueDate({ ...res29.rule, lastGeneratedDate: '2026-02-28' }, '2026-02-28'),
    '2026-03-29'
  )

  // Day 30 in leap year: Jan 30, 2028 converted on Feb 10, 2028 -> next clamps to Feb 29, then Mar 30
  const res30Leap = buildRuleFromTransaction(
    makeTx({ date: '2028-01-30' }),
    { frequency: 'monthly', dayOfMonth: 30 },
    { todayISO: '2028-02-10', ruleId: 'mo30_leap' }
  )
  assert.equal(getNextDueDate(res30Leap.rule, '2028-02-10'), '2028-02-29')
  assert.equal(
    getNextDueDate(
      { ...res30Leap.rule, lastGeneratedDate: '2028-02-29' },
      '2028-02-29'
    ),
    '2028-03-30'
  )
})

test('converting today-dated entries preserves original tx metadata, links rule, and avoids today duplicates', () => {
  const todayISO = '2026-04-30'
  const origTx = makeTx({
    id: 'orig_id_keep_me',
    type: 'savings',
    category: 'Vacation',
    amount: 123.456,
    note: '  Summer Trip Fund  ',
    date: todayISO,
    loggedByName: 'Alex Wong',
    loggedByEmail: 'awong605@gmail.com',
    createdAt: 1714444444444,
  })

  // Attribution to signed-in household user when specified
  const { rule, linkedTransaction } = buildRuleFromTransaction(
    origTx,
    { frequency: 'monthly', dayOfMonth: 30 },
    {
      todayISO,
      createdByName: 'Diana',
      createdByEmail: 'SokolovaDi93@gmail.com',
      ruleId: 'today_rule',
      now: 1714500000000,
    }
  )

  assert.equal(linkedTransaction.id, 'orig_id_keep_me')
  assert.equal(linkedTransaction.createdAt, 1714444444444)
  assert.equal(linkedTransaction.loggedByName, 'Alex Wong')
  assert.equal(linkedTransaction.loggedByEmail, 'awong605@gmail.com')
  assert.equal(linkedTransaction.amount, 123.46)
  assert.equal(linkedTransaction.note, 'Summer Trip Fund')
  assert.equal(linkedTransaction.recurringRuleId, 'today_rule')
  assert.equal(linkedTransaction.isRecurring, true)

  assert.equal(rule.id, 'today_rule')
  assert.equal(rule.type, 'savings')
  assert.equal(rule.category, 'Vacation')
  assert.equal(rule.amount, 123.46)
  assert.equal(rule.note, 'Summer Trip Fund')
  assert.equal(rule.startDate, todayISO)
  assert.equal(rule.lastGeneratedDate, todayISO)
  assert.equal(rule.createdByName, 'Diana')
  assert.equal(rule.createdByEmail, 'sokolovadi93@gmail.com')

  // Fallback to transaction logger when creator options are omitted
  const fallbackRes = buildRuleFromTransaction(origTx, { frequency: 'weekly' }, { todayISO })
  assert.equal(fallbackRes.rule.createdByName, 'Alex Wong')
  assert.equal(fallbackRes.rule.createdByEmail, 'awong605@gmail.com')

  // Zero duplicates on todayISO across all 4 frequencies, and next due is the following cycle
  assert.deepEqual(
    planRecurringSync([rule], [linkedTransaction], todayISO),
    { transactionsToUpsert: [], ruleUpdates: [] }
  )
  assert.equal(getNextDueDate(rule, todayISO), '2026-05-30')

  const wkToday = buildRuleFromTransaction(
    makeTx({ date: todayISO }),
    { frequency: 'weekly' },
    { todayISO, ruleId: 'wk_today' }
  )
  assert.equal(
    planRecurringSync([wkToday.rule], [wkToday.linkedTransaction], todayISO)
      .transactionsToUpsert.length,
    0
  )
  assert.equal(getNextDueDate(wkToday.rule, todayISO), '2026-05-07')

  const bwToday = buildRuleFromTransaction(
    makeTx({ date: todayISO }),
    { frequency: 'biweekly' },
    { todayISO, ruleId: 'bw_today' }
  )
  assert.equal(
    planRecurringSync([bwToday.rule], [bwToday.linkedTransaction], todayISO)
      .transactionsToUpsert.length,
    0
  )
  assert.equal(getNextDueDate(bwToday.rule, todayISO), '2026-05-14')

  const yrToday = buildRuleFromTransaction(
    makeTx({ date: todayISO }),
    { frequency: 'yearly' },
    { todayISO, ruleId: 'yr_today' }
  )
  assert.equal(
    planRecurringSync([yrToday.rule], [yrToday.linkedTransaction], todayISO)
      .transactionsToUpsert.length,
    0
  )
  assert.equal(getNextDueDate(yrToday.rule, todayISO), '2027-04-30')
})

test('converting future-dated entries avoids duplicating on entryDate and starts next cycle after entryDate', () => {
  const todayISO = '2026-04-30'
  const entryDate = '2026-05-15'

  const monthlyRes = buildRuleFromTransaction(
    makeTx({ date: entryDate }),
    { frequency: 'monthly', dayOfMonth: 15 },
    { todayISO, ruleId: 'fut_mo' }
  )
  assert.equal(monthlyRes.rule.startDate, entryDate)
  assert.equal(monthlyRes.rule.lastGeneratedDate, entryDate)
  assert.equal(
    planRecurringSync([monthlyRes.rule], [monthlyRes.linkedTransaction], todayISO)
      .transactionsToUpsert.length,
    0
  )
  assert.equal(
    planRecurringSync(
      [monthlyRes.rule],
      [monthlyRes.linkedTransaction],
      entryDate
    ).transactionsToUpsert.length,
    0
  )
  assert.equal(getNextDueDate(monthlyRes.rule, todayISO), '2026-06-15')
  assert.equal(getNextDueDate(monthlyRes.rule, entryDate), '2026-06-15')
  const juneSync = planRecurringSync(
    [monthlyRes.rule],
    [monthlyRes.linkedTransaction],
    '2026-06-15'
  )
  assert.deepEqual(
    juneSync.transactionsToUpsert.map((t) => t.id),
    [getRecurringTransactionId('fut_mo', '2026-06-15')]
  )

  const weeklyRes = buildRuleFromTransaction(
    makeTx({ date: entryDate }),
    { frequency: 'weekly' },
    { todayISO, ruleId: 'fut_wk' }
  )
  assert.equal(getNextDueDate(weeklyRes.rule, todayISO), '2026-05-22')

  const biweeklyRes = buildRuleFromTransaction(
    makeTx({ date: entryDate }),
    { frequency: 'biweekly' },
    { todayISO, ruleId: 'fut_bw' }
  )
  assert.equal(getNextDueDate(biweeklyRes.rule, todayISO), '2026-05-29')

  const yearlyRes = buildRuleFromTransaction(
    makeTx({ date: entryDate }),
    { frequency: 'yearly' },
    { todayISO, ruleId: 'fut_yr' }
  )
  assert.equal(getNextDueDate(yearlyRes.rule, todayISO), '2027-05-15')
})

test('bounded endDate and orphaned recurring transaction conversion behave properly', () => {
  const todayISO = '2026-04-30'

  // Bounded endDate allowing 2 future weekly occurrences (May 7 & May 14)
  const boundedTwo = buildRuleFromTransaction(
    makeTx({ date: '2026-04-30' }),
    { frequency: 'weekly', endDate: '2026-05-15' },
    { todayISO, ruleId: 'bounded_2' }
  )
  assert.equal(getNextDueDate(boundedTwo.rule, todayISO), '2026-05-07')
  const syncBounded = planRecurringSync(
    [boundedTwo.rule],
    [boundedTwo.linkedTransaction],
    '2026-06-01'
  )
  assert.deepEqual(
    syncBounded.transactionsToUpsert.map((t) => t.date),
    ['2026-05-07', '2026-05-14']
  )
  const endedRule: RecurringRule = {
    ...boundedTwo.rule,
    lastGeneratedDate: syncBounded.ruleUpdates[0].lastGeneratedDate,
  }
  assert.equal(getNextDueDate(endedRule, '2026-06-01'), null)
  assert.equal(isRuleEnded(endedRule, '2026-06-01'), true)

  // Bounded endDate earlier than next cycle -> no future occurrences
  const boundedNone = buildRuleFromTransaction(
    makeTx({ date: '2026-04-30' }),
    { frequency: 'monthly', dayOfMonth: 30, endDate: '2026-05-15' },
    { todayISO, ruleId: 'bounded_0' }
  )
  assert.equal(getNextDueDate(boundedNone.rule, todayISO), null)
  assert.equal(isRuleEnded(boundedNone.rule, todayISO), true)
  assert.equal(
    planRecurringSync(
      [boundedNone.rule],
      [boundedNone.linkedTransaction],
      '2026-06-30'
    ).transactionsToUpsert.length,
    0
  )

  // Orphaned recurring entry (old rule deleted) links cleanly to new rule while preserving original tx identity
  const orphanedTx = makeTx({
    id: 'recurring_deletedRule99_2026-04-11',
    date: '2026-04-11',
    createdAt: 1712800000000,
    loggedByName: 'Diana',
    loggedByEmail: 'sokolovadi93@gmail.com',
    recurringRuleId: 'deletedRule99',
    isRecurring: true,
  })
  const reLinked = buildRuleFromTransaction(
    orphanedTx,
    { frequency: 'weekly' },
    {
      todayISO: '2026-04-30',
      createdByName: 'Alex Wong',
      createdByEmail: 'awong605@gmail.com',
      ruleId: 'relinked_01',
    }
  )
  assert.equal(reLinked.linkedTransaction.id, 'recurring_deletedRule99_2026-04-11')
  assert.equal(reLinked.linkedTransaction.createdAt, 1712800000000)
  assert.equal(reLinked.linkedTransaction.loggedByName, 'Diana')
  assert.equal(reLinked.linkedTransaction.loggedByEmail, 'sokolovadi93@gmail.com')
  assert.equal(reLinked.linkedTransaction.recurringRuleId, 'relinked_01')
  assert.equal(reLinked.linkedTransaction.isRecurring, true)
  assert.equal(reLinked.rule.startDate, '2026-04-11')
  assert.equal(reLinked.rule.lastGeneratedDate, '2026-04-30')
  assert.equal(getNextDueDate(reLinked.rule, '2026-04-30'), '2026-05-02')
})

test('reassigning a recurring rule attributes future generated occurrences without altering existing entries', () => {
  const initialRule = makeRule({
    id: 'reassign01',
    type: 'expense',
    amount: 40,
    category: 'Health',
    note: 'Gym Membership',
    frequency: 'monthly',
    dayOfMonth: 10,
    startDate: '2026-04-10',
    lastGeneratedDate: '2026-04-10',
    createdByName: 'Alex Wong',
    createdByEmail: 'awong605@gmail.com',
  })

  const pastTx = buildRecurringTransaction(initialRule, '2026-04-10')
  assert.equal(pastTx.loggedByName, 'Alex Wong')
  assert.equal(pastTx.loggedByEmail, 'awong605@gmail.com')

  const reassignedRule: RecurringRule = {
    ...initialRule,
    createdByName: 'Diana',
    createdByEmail: 'sokolovadi93@gmail.com',
    updatedAt: 1725000000000,
  }

  // Same month before next due date -> no changes, pastTx remains untouched
  const beforeDue = planRecurringSync([reassignedRule], [pastTx], '2026-04-25')
  assert.deepEqual(beforeDue, { transactionsToUpsert: [], ruleUpdates: [] })
  assert.equal(pastTx.loggedByEmail, 'awong605@gmail.com')

  // Next due date (2026-05-10) -> new entry uses reassigned attribution, pastTx stays Alex Wong
  const onNextDue = planRecurringSync([reassignedRule], [pastTx], '2026-05-10')
  assert.equal(onNextDue.transactionsToUpsert.length, 1)
  const nextTx = onNextDue.transactionsToUpsert[0]
  assert.equal(nextTx.id, 'recurring_reassign01_2026-05-10')
  assert.equal(nextTx.loggedByName, 'Diana')
  assert.equal(nextTx.loggedByEmail, 'sokolovadi93@gmail.com')
  assert.equal(pastTx.loggedByName, 'Alex Wong')
  assert.equal(pastTx.loggedByEmail, 'awong605@gmail.com')
})

