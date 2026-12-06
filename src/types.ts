export type TransactionType = 'expense' | 'income' | 'savings'

export type ExpenseCategory =
  | 'Groceries'
  | 'Dining Out'
  | 'Housing/Bills'
  | 'Transportation'
  | 'Shopping'
  | 'Health/Personal'
  | 'Pets'
  | 'Other'

export type IncomeSource =
  | 'Paycheck'
  | 'Bonus'
  | 'Side Hustle'
  | 'Refund/Other'

export type SavingsCategory = 'Savings'

export type CategoryOrSource = ExpenseCategory | IncomeSource | SavingsCategory

export interface HouseholdUser {
  uid: string
  displayName: string
  email: string
  photoURL: string | null
}

export interface Transaction {
  id: string
  type: TransactionType
  amount: number
  category: CategoryOrSource
  note: string
  date: string // YYYY-MM-DD
  loggedByName: string
  loggedByEmail: string
  createdAt: number
}

export type CategoryLimits = Partial<Record<ExpenseCategory, number>>

export type ThemeMode = 'dark' | 'light' | 'system'

export type TabId = 'log' | 'overview' | 'spending' | 'history'
