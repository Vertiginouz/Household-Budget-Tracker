import type { Transaction } from '../types'

function formatDateForCurrentMonth(daysAgo: number): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() // 0-indexed
  const day = Math.max(1, now.getDate() - daysAgo)
  const mm = String(month + 1).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  return `${year}-${mm}-${dd}`
}

export function createSampleTransactions(): Transaction[] {
  const baseTime = Date.now()

  return [
    // 2 Sample Paychecks (1 Me, 1 Wife)
    {
      id: 'sample-inc-1',
      type: 'income',
      amount: 4200,
      category: 'Paycheck',
      note: 'Bi-weekly Salary',
      date: formatDateForCurrentMonth(4),
      loggedBy: 'Me',
      createdAt: baseTime - 800000,
    },
    {
      id: 'sample-inc-2',
      type: 'income',
      amount: 3850,
      category: 'Paycheck',
      note: 'Bi-weekly Salary',
      date: formatDateForCurrentMonth(4),
      loggedBy: 'Wife',
      createdAt: baseTime - 700000,
    },

    // 6 Realistic Sample Expenses across both users
    {
      id: 'sample-exp-1',
      type: 'expense',
      amount: 2150,
      category: 'Housing/Bills',
      note: 'Monthly Rent & Utilities',
      date: formatDateForCurrentMonth(3),
      loggedBy: 'Me',
      createdAt: baseTime - 600000,
    },
    {
      id: 'sample-exp-2',
      type: 'expense',
      amount: 184.5,
      category: 'Groceries',
      note: "Trader Joe's Weekly Run",
      date: formatDateForCurrentMonth(2),
      loggedBy: 'Wife',
      createdAt: baseTime - 500000,
    },
    {
      id: 'sample-exp-3',
      type: 'expense',
      amount: 92.4,
      category: 'Dining Out',
      note: 'Date Night Sushi',
      date: formatDateForCurrentMonth(2),
      loggedBy: 'Me',
      createdAt: baseTime - 400000,
    },
    {
      id: 'sample-exp-4',
      type: 'expense',
      amount: 64.0,
      category: 'Transportation',
      note: 'Shell Gas Station',
      date: formatDateForCurrentMonth(1),
      loggedBy: 'Me',
      createdAt: baseTime - 300000,
    },
    {
      id: 'sample-exp-5',
      type: 'expense',
      amount: 145.0,
      category: 'Shopping',
      note: 'Target Home Essentials',
      date: formatDateForCurrentMonth(1),
      loggedBy: 'Wife',
      createdAt: baseTime - 200000,
    },
    {
      id: 'sample-exp-6',
      type: 'expense',
      amount: 78.0,
      category: 'Health/Personal',
      note: 'Pharmacy & Wellness',
      date: formatDateForCurrentMonth(0),
      loggedBy: 'Wife',
      createdAt: baseTime - 100000,
    },
  ]
}
