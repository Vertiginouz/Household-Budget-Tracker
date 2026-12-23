export type TransactionType = 'expense' | 'income' | 'savings'

export type ExpenseCategory =
  | 'Groceries'
  | 'Dining Out'
  | 'Housing/Bills'
  | 'Transportation'
  | 'Shopping'
  | 'Health'
  | 'Pets'
  | 'Travel'
  | 'Entertainment'
  | 'Government'
  | 'Insurance'
  | 'Education'
  | 'Home Improvement'
  | 'Personal Care'
  | 'Services'
  | 'Other'

export type IncomeSource =
  | 'Paycheck'
  | 'Bonus'
  | 'Side Hustle'
  | 'Refund/Other'

export type SavingsCategory =
  | 'Vacation'
  | 'House'
  | 'Cars'
  | 'Personal'
  | 'Guilt-free'
  | 'Pre-tax retirement'
  | 'After-tax retirement'

export type CategoryOrSource =
  | ExpenseCategory
  | IncomeSource
  | SavingsCategory
  | 'Savings'

export interface HouseholdUser {
  uid: string
  displayName: string
  email: string
  photoURL: string | null
}

export type RecurringFrequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly'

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
  recurringRuleId?: string
  isRecurring?: boolean
}

export interface RecurringRule {
  id: string
  type: TransactionType
  amount: number
  category: CategoryOrSource
  note: string
  frequency: RecurringFrequency
  dayOfMonth?: number | null // 1-31 when frequency === 'monthly'
  startDate: string // YYYY-MM-DD
  endDate?: string | null // YYYY-MM-DD
  paused: boolean
  lastGeneratedDate?: string | null // YYYY-MM-DD
  createdByName: string
  createdByEmail: string
  createdAt: number
  updatedAt?: number
}

export type CategoryLimits = Partial<Record<ExpenseCategory, number>>

export type ThemeMode = 'dark' | 'light' | 'system'

export type UiScale = 'default' | 'comfortable' | 'large'

export type TabId =
  | 'overview'
  | 'log'
  | 'spending'
  | 'savings'
  | 'recurring'
  | 'history'

export type BackupFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly'

export interface BackupSyncCounts {
  transactions: number
  recurringRules: number
  categoryLimits: number
}

export interface BackupSettings {
  frequency: BackupFrequency
  webhookUrl?: string | null
  webhookSecret?: string | null
  sheetUrl?: string | null
  lastSyncAt?: string | null
  lastSyncSource?: 'manual' | 'scheduled' | null
  lastSyncStatus?: 'success' | 'error' | null
  lastSyncError?: string | null
  lastSyncCounts?: BackupSyncCounts | null
}

export interface BackupDashboardMember {
  name: string
  email: string
}

export interface BackupDashboardMeta {
  expenseCategories: string[]
  savingsCategories: string[]
  members: BackupDashboardMember[]
  excludedFromLeftoverCategories?: string[]
}

export interface HearthBackupPayload {
  schemaVersion: 1
  appVersion: string
  syncedAt: string
  transactions: Transaction[]
  recurringRules: RecurringRule[]
  categoryLimits: CategoryLimits
  dashboardMeta?: BackupDashboardMeta
}
