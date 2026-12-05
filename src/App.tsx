import { useEffect, useState } from 'react'
import { BottomNav } from './components/BottomNav'
import { EditTransactionModal } from './components/EditTransactionModal'
import { Header } from './components/Header'
import { HistoryTab } from './components/HistoryTab'
import { LogTab } from './components/LogTab'
import { OverviewTab } from './components/OverviewTab'
import { SpendingTab } from './components/SpendingTab'
import { DEFAULT_CATEGORY_LIMITS } from './data/categories'
import { createSampleTransactions } from './data/sampleData'
import { useTheme } from './hooks/useTheme'
import type {
  CategoryLimits,
  ExpenseCategory,
  TabId,
  Transaction,
} from './types'
import { getCurrentMonthKey } from './utils/format'

const TRANSACTIONS_KEY = 'hearth-transactions-v1'
const LIMITS_KEY = 'hearth-limits-v1'

function loadInitialTransactions(): Transaction[] {
  try {
    const raw = localStorage.getItem(TRANSACTIONS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }
  } catch {
    // Fallback to sample data
  }
  return createSampleTransactions()
}

function loadInitialLimits(): CategoryLimits {
  try {
    const raw = localStorage.getItem(LIMITS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') return parsed
    }
  } catch {
    // Fallback to default limits
  }
  return DEFAULT_CATEGORY_LIMITS
}

export function App() {
  const { theme, setTheme } = useTheme()
  const [activeTab, setActiveTab] = useState<TabId>('log')
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey)
  const [transactions, setTransactions] = useState<Transaction[]>(
    loadInitialTransactions
  )
  const [categoryLimits, setCategoryLimits] =
    useState<CategoryLimits>(loadInitialLimits)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(TRANSACTIONS_KEY, JSON.stringify(transactions))
    } catch {
      // Ignore storage quota errors
    }
  }, [transactions])

  useEffect(() => {
    try {
      localStorage.setItem(LIMITS_KEY, JSON.stringify(categoryLimits))
    } catch {
      // Ignore storage quota errors
    }
  }, [categoryLimits])

  const handleAddTransaction = (newTx: Omit<Transaction, 'id' | 'createdAt'>) => {
    const created: Transaction = {
      ...newTx,
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
    }
    setTransactions((prev) => [created, ...prev])
  }

  const handleUpdateTransaction = (updated: Transaction) => {
    setTransactions((prev) =>
      prev.map((tx) => (tx.id === updated.id ? updated : tx))
    )
    setEditingTx(null)
  }

  const handleDeleteTransaction = (id: string) => {
    setTransactions((prev) => prev.filter((tx) => tx.id !== id))
  }

  const handleUpdateLimit = (
    category: ExpenseCategory,
    limit: number | undefined
  ) => {
    setCategoryLimits((prev) => {
      const next = { ...prev }
      if (limit === undefined) {
        delete next[category]
      } else {
        next[category] = limit
      }
      return next
    })
  }

  const handleResetSampleData = () => {
    setTransactions(createSampleTransactions())
    setCategoryLimits(DEFAULT_CATEGORY_LIMITS)
  }

  return (
    <div className="min-h-dvh bg-[#F8FAFC] text-[#0F172A] transition-colors duration-200 dark:bg-[#090D16] dark:text-[#F8FAFC]">
      <Header
        theme={theme}
        onThemeChange={setTheme}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />

      <main className="mx-auto max-w-6xl px-4 pt-4 pb-36 sm:px-6 md:pt-6 md:pb-12 lg:px-8">
        {activeTab === 'log' && (
          <LogTab
            transactions={transactions}
            onAddTransaction={handleAddTransaction}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'overview' && (
          <OverviewTab
            transactions={transactions}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
          />
        )}

        {activeTab === 'spending' && (
          <SpendingTab
            transactions={transactions}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
            categoryLimits={categoryLimits}
            onUpdateLimit={handleUpdateLimit}
          />
        )}

        {activeTab === 'history' && (
          <HistoryTab
            transactions={transactions}
            onEdit={setEditingTx}
            onDelete={handleDeleteTransaction}
            onResetSampleData={handleResetSampleData}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onTabChange={setActiveTab} />

      {editingTx && (
        <EditTransactionModal
          transaction={editingTx}
          onSave={handleUpdateTransaction}
          onClose={() => setEditingTx(null)}
        />
      )}
    </div>
  )
}

export default App
