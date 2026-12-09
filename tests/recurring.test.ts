import assert from 'node:assert/strict'
import test from 'node:test'
import type { RecurringRule, Transaction } from '../src/types.ts'
import {
  buildRecurringTransaction,
  formatFrequencyLabel,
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
