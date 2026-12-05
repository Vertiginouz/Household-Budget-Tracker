export type TransactionType = 'expense' | 'income'

export type Person = 'Me' | 'Wife'

export type ExpenseCategory =
  | 'Groceries'
  | 'Dining Out'
  | 'Housing/Bills'
  | 'Transportation'
  | 'Shopping'
  | 'Health/Personal'
  | 'Other'

export type IncomeSource =
  | 'Paycheck'
  | 'Bonus'
  | 'Side Hustle'
  | 'Refund/Other'

export type CategoryOrSource = ExpenseCategory | IncomeSource

export interface Transaction {
  id: string
  type: TransactionType
  amount: number
  category: CategoryOrSource
  note: string
  date: string // YYYY-MM-DD
  loggedBy: Person
  createdAt: number
}

export type CategoryLimits = Partial<Record<ExpenseCategory, number>>

export type ThemeMode = 'dark' | 'light' | 'system'

export type TabId = 'log' | 'overview' | 'spending' | 'history'
