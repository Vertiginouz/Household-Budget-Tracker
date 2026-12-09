import {
  getRedirectResult,
  onAuthStateChanged,
  signOut,
} from 'firebase/auth'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { AuthGate } from './components/AuthGate'
import { BottomNav } from './components/BottomNav'
import { EditTransactionModal } from './components/EditTransactionModal'
import { Header } from './components/Header'
import { HistoryTab } from './components/HistoryTab'
import { LogTab } from './components/LogTab'
import { OverviewTab } from './components/OverviewTab'
import { SpendingTab } from './components/SpendingTab'
import { UpdateBanner } from './components/UpdateBanner'
import { WhatsNewModal } from './components/WhatsNewModal'
import { DEFAULT_CATEGORY_LIMITS } from './data/categories'
import { useAppUpdate } from './hooks/useAppUpdate'
import { useTheme } from './hooks/useTheme'
import {
  auth,
  db,
  isAllowedEmail,
  isFirebaseConfigured,
} from './lib/firebase'
import type {
  CategoryLimits,
  ExpenseCategory,
  HouseholdUser,
  TabId,
  Transaction,
} from './types'
import { getCurrentMonthKey } from './utils/format'

export function App() {
  const { theme, setTheme } = useTheme()
  const appUpdate = useAppUpdate()
  const [activeTab, setActiveTab] = useState<TabId>('log')
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey)

  // Auth state
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured)
  const [user, setUser] = useState<HouseholdUser | null>(null)
  const [unauthorizedEmail, setUnauthorizedEmail] = useState<string | null>(
    null
  )

  // Firestore real-time state
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [categoryLimits, setCategoryLimits] = useState<CategoryLimits>(
    DEFAULT_CATEGORY_LIMITS
  )
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )

  // Track browser online/offline state for subtle UI indicator
  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // Subscribe to Firebase Authentication
  useEffect(() => {
    if (!auth) return

    // Complete any mobile redirect sign-in silently
    getRedirectResult(auth).catch(() => {
      // Handled by auth state listener
    })

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (!fbUser) {
        setUser(null)
        setTransactions([])
        setUnauthorizedEmail(null)
        setAuthLoading(false)
        return
      }

      const email = (fbUser.email ?? '').toLowerCase()
      if (!isAllowedEmail(email)) {
        setUser(null)
        setTransactions([])
        setUnauthorizedEmail(email || 'Unknown account')
        setAuthLoading(false)
        return
      }

      setUnauthorizedEmail(null)
      setUser({
        uid: fbUser.uid,
        displayName: fbUser.displayName ?? email.split('@')[0],
        email,
        photoURL: fbUser.photoURL,
      })
      setAuthLoading(false)
    })

    return unsubscribe
  }, [])

  // Subscribe to Cloud Firestore (Transactions + Budget Targets) in real time
  useEffect(() => {
    if (!db || !user) return

    const txQuery = query(
      collection(db, 'transactions'),
      orderBy('createdAt', 'desc')
    )
    const unsubTx = onSnapshot(txQuery, (snapshot) => {
      const next: Transaction[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data()
        const type =
          data.type === 'income'
            ? 'income'
            : data.type === 'savings'
              ? 'savings'
              : 'expense'
        return {
          id: docSnap.id,
          type,
          amount: Number(data.amount) || 0,
          category: data.category ?? 'Other',
          note: String(data.note ?? ''),
          date: String(data.date ?? ''),
          loggedByName: String(data.loggedByName ?? 'Member'),
          loggedByEmail: String(data.loggedByEmail ?? ''),
          createdAt: Number(data.createdAt) || 0,
        }
      })
      setTransactions(next)
    })

    const budgetsRef = doc(db, 'settings', 'budgets')
    const unsubBudgets = onSnapshot(budgetsRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data()
        if (data.limits && typeof data.limits === 'object') {
          setCategoryLimits(data.limits as CategoryLimits)
        }
      } else {
        setCategoryLimits(DEFAULT_CATEGORY_LIMITS)
      }
    })

    return () => {
      unsubTx()
      unsubBudgets()
    }
  }, [user])

  const handleAddTransaction = (
    newTx: Omit<Transaction, 'id' | 'createdAt'>
  ) => {
    if (!db) return
    void addDoc(collection(db, 'transactions'), {
      ...newTx,
      createdAt: Date.now(),
    })
  }

  const handleUpdateTransaction = (updated: Transaction) => {
    if (!db) return
    const { id, ...fields } = updated
    setEditingTx(null)
    void updateDoc(doc(db, 'transactions', id), fields)
  }

  const handleDeleteTransaction = (id: string) => {
    if (!db) return
    void deleteDoc(doc(db, 'transactions', id))
  }

  const handleUpdateLimit = (
    category: ExpenseCategory,
    limit: number | undefined
  ) => {
    if (!db) return
    const next: CategoryLimits = { ...categoryLimits }
    if (limit === undefined) {
      delete next[category]
    } else {
      next[category] = limit
    }
    setCategoryLimits(next)
    void setDoc(doc(db, 'settings', 'budgets'), { limits: next }, { merge: true })
  }

  const handleSignOut = () => {
    if (!auth) return
    void signOut(auth)
  }

  const updateOverlay = (
    <>
      {appUpdate.showBanner && !authLoading && (
        <UpdateBanner
          currentVersion={appUpdate.currentVersion}
          nextVersion={appUpdate.remoteUpdate?.version}
          changelogPreview={appUpdate.remoteUpdate?.changelog}
          isUpdating={appUpdate.isUpdating}
          onRefresh={() => {
            void appUpdate.applyUpdate()
          }}
          onDismiss={appUpdate.dismissBanner}
        />
      )}

      {appUpdate.showWhatsNew && (
        <WhatsNewModal
          currentVersion={appUpdate.currentVersion}
          currentChangelog={appUpdate.currentChangelog}
          currentReleasedAt={appUpdate.currentReleasedAt}
          justUpdated={appUpdate.justUpdated}
          remoteUpdate={appUpdate.remoteUpdate}
          updateAvailable={appUpdate.updateAvailable}
          isUpdating={appUpdate.isUpdating}
          onRefresh={() => {
            void appUpdate.applyUpdate()
          }}
          onClose={appUpdate.closeWhatsNew}
        />
      )}
    </>
  )

  // Show setup, loading, sign-in, or access-restricted gate when not authorized
  if (!isFirebaseConfigured || authLoading || !user || unauthorizedEmail) {
    return (
      <>
        {updateOverlay}
        <AuthGate
          loading={authLoading}
          user={user}
          unauthorizedEmail={unauthorizedEmail}
          appVersion={appUpdate.currentVersion}
          onOpenWhatsNew={appUpdate.openWhatsNew}
        />
      </>
    )
  }

  return (
    <div className="min-h-dvh bg-[#F8FAFC] text-[#0F172A] transition-colors duration-200 dark:bg-[#090D16] dark:text-[#F8FAFC]">
      {updateOverlay}

      <Header
        theme={theme}
        onThemeChange={setTheme}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        user={user}
        isOnline={isOnline}
        appVersion={appUpdate.currentVersion}
        hasUpdate={appUpdate.updateAvailable}
        onOpenWhatsNew={appUpdate.openWhatsNew}
        onSignOut={handleSignOut}
      />

      <main className="mx-auto max-w-6xl px-4 pt-4 pb-36 sm:px-6 md:pt-6 md:pb-12 lg:px-8">
        {activeTab === 'log' && (
          <LogTab
            user={user}
            transactions={transactions}
            onAddTransaction={handleAddTransaction}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'overview' && (
          <OverviewTab
            user={user}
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
