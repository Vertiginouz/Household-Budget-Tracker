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
  writeBatch,
} from 'firebase/firestore'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AuthGate } from './components/AuthGate'
import { BackupModal } from './components/BackupModal'
import { BottomNav } from './components/BottomNav'
import { EditRecurringModal } from './components/EditRecurringModal'
import { EditTransactionModal } from './components/EditTransactionModal'
import { Header } from './components/Header'
import { HistoryTab } from './components/HistoryTab'
import { LogTab } from './components/LogTab'
import { OverviewTab } from './components/OverviewTab'
import { RecurringTab } from './components/RecurringTab'
import { SavingsTab } from './components/SavingsTab'
import { SpendingTab } from './components/SpendingTab'
import { UpdateBanner } from './components/UpdateBanner'
import { WhatsNewModal } from './components/WhatsNewModal'
import { DEFAULT_CATEGORY_LIMITS } from './data/categories'
import { useAppUpdate } from './hooks/useAppUpdate'
import { useTheme } from './hooks/useTheme'
import { useUiScale } from './hooks/useUiScale'
import {
  auth,
  db,
  getShortName,
  isAllowedEmail,
  isFirebaseConfigured,
} from './lib/firebase'
import {
  getMockUser,
  isMockModeActive,
  mockStore,
} from './lib/mockStore'
import type {
  BackupSettings,
  CategoryLimits,
  ExpenseCategory,
  HouseholdUser,
  RecurringFrequency,
  RecurringRule,
  TabId,
  Transaction,
  TransactionType,
} from './types'
import {
  DEFAULT_BACKUP_SETTINGS,
  normalizeBackupSettings,
  validateAppsScriptUrl,
  type BackupRestorePlan,
} from './utils/backup'
import { getCurrentMonthKey, getTodayISO } from './utils/format'
import { resolveHouseholdMembers } from './utils/members'
import {
  buildRuleFromTransaction,
  generateRuleId,
  getNextDueDate,
  getResumeLastGeneratedDate,
  planRecurringSync,
  RECURRING_RULE_DOC_PREFIX,
  type RecurringConversionSchedule,
} from './utils/recurring'
import {
  DEFAULT_HOME_TAB,
  DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER,
  formatHousingSimInputValue,
  parseHousingSimAmount,
  readStoredHousingSimAmount,
  writeStoredHousingSimAmount,
} from './utils/overview'
import {
  normalizeCategoryLimits,
  normalizeExpenseCategory,
} from './utils/spending'

function getSafeLocalStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

function toFirestoreTransactionPayload(tx: Omit<Transaction, 'id'>) {
  const payload: Record<string, unknown> = {
    type: tx.type,
    amount: tx.amount,
    category: tx.category,
    note: tx.note,
    date: tx.date,
    loggedByName: tx.loggedByName,
    loggedByEmail: tx.loggedByEmail,
    createdAt: tx.createdAt,
  }
  if (tx.recurringRuleId) {
    payload.recurringRuleId = tx.recurringRuleId
  }
  if (tx.isRecurring) {
    payload.isRecurring = true
  }
  return payload
}

function toFirestoreRulePayload(rule: RecurringRule) {
  return {
    docType: 'recurringRule',
    id: rule.id,
    type: rule.type,
    amount: rule.amount,
    category: rule.category,
    note: rule.note,
    frequency: rule.frequency,
    dayOfMonth:
      rule.frequency === 'monthly' ? (rule.dayOfMonth ?? null) : null,
    startDate: rule.startDate,
    endDate: rule.endDate || null,
    paused: rule.paused,
    lastGeneratedDate: rule.lastGeneratedDate ?? null,
    createdByName: rule.createdByName,
    createdByEmail: rule.createdByEmail,
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt ?? rule.createdAt,
  }
}

export function App() {
  const mockActive = isMockModeActive()
  const { theme, setTheme } = useTheme()
  const appUpdate = useAppUpdate()
  const [activeTab, setActiveTab] = useState<TabId>(DEFAULT_HOME_TAB)
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey)
  const [includeSavingsInLeftover, setIncludeSavingsInLeftover] =
    useState<boolean>(DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER)
  const [simulateHousingBills, setSimulateHousingBills] =
    useState<boolean>(false)
  const [simulatedHousingInput, setSimulatedHousingInput] = useState<string>(
    () => readStoredHousingSimAmount(getSafeLocalStorage())
  )

  // Auth state
  const [authLoading, setAuthLoading] = useState<boolean>(
    isFirebaseConfigured && !mockActive
  )
  const [user, setUser] = useState<HouseholdUser | null>(() =>
    mockActive ? getMockUser() : null
  )
  const { uiScale, setUiScale } = useUiScale(user?.email)
  const [unauthorizedEmail, setUnauthorizedEmail] = useState<string | null>(
    null
  )

  // Firestore real-time state
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([])
  const [categoryLimits, setCategoryLimits] = useState<CategoryLimits>(
    DEFAULT_CATEGORY_LIMITS
  )
  const [backupSettings, setBackupSettings] = useState<BackupSettings>(
    DEFAULT_BACKUP_SETTINGS
  )
  const [txLoaded, setTxLoaded] = useState<boolean>(false)
  const [rulesLoaded, setRulesLoaded] = useState<boolean>(false)
  const [syncTick, setSyncTick] = useState<number>(0)

  const [editingTx, setEditingTx] = useState<Transaction | null>(null)
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null)
  const [backupModalOpen, setBackupModalOpen] = useState<boolean>(false)
  const [openLogAsRecurring, setOpenLogAsRecurring] = useState<boolean>(false)
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )

  const syncedTxIdsRef = useRef<Set<string>>(new Set())
  const syncedRuleDatesRef = useRef<Map<string, string>>(new Map())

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

  // Re-check recurring schedules when app returns to foreground (e.g., new day)
  useEffect(() => {
    const bump = () => setSyncTick((n) => n + 1)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') bump()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', bump)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', bump)
    }
  }, [])

  // Subscribe to Firebase Authentication (skipped in strict QA mock mode)
  useEffect(() => {
    if (mockActive || !auth) return

    // Complete any mobile redirect sign-in silently
    getRedirectResult(auth).catch(() => {
      // Handled by auth state listener
    })

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (!fbUser) {
        setUser(null)
        setActiveTab(DEFAULT_HOME_TAB)
        setIncludeSavingsInLeftover(DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER)
        setSimulateHousingBills(false)
        setTransactions([])
        setRecurringRules([])
        setBackupSettings(DEFAULT_BACKUP_SETTINGS)
        setBackupModalOpen(false)
        setTxLoaded(false)
        setRulesLoaded(false)
        syncedTxIdsRef.current.clear()
        syncedRuleDatesRef.current.clear()
        setUnauthorizedEmail(null)
        setAuthLoading(false)
        return
      }

      const email = (fbUser.email ?? '').toLowerCase()
      if (!isAllowedEmail(email)) {
        setUser(null)
        setSimulateHousingBills(false)
        setTransactions([])
        setRecurringRules([])
        setBackupSettings(DEFAULT_BACKUP_SETTINGS)
        setBackupModalOpen(false)
        setTxLoaded(false)
        setRulesLoaded(false)
        syncedTxIdsRef.current.clear()
        syncedRuleDatesRef.current.clear()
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
  }, [mockActive])

  // Subscribe to in-memory mock store when strictly enabled for QA
  useEffect(() => {
    if (!mockActive) return
    const unsubscribe = mockStore.subscribe((snap) => {
      setTransactions(snap.transactions)
      setRecurringRules(snap.recurringRules)
      setCategoryLimits(snap.categoryLimits)
      setBackupSettings(snap.backupSettings ?? DEFAULT_BACKUP_SETTINGS)
      setTxLoaded(true)
      setRulesLoaded(true)
    })
    return unsubscribe
  }, [mockActive])

  // Subscribe to Cloud Firestore (Transactions + Settings + Recurring Rules) in real time
  useEffect(() => {
    if (mockActive || !db || !user) return

    const txQuery = query(
      collection(db, 'transactions'),
      orderBy('createdAt', 'desc')
    )
    const unsubTx = onSnapshot(txQuery, (snapshot) => {
      const next: Transaction[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data()
        const type: TransactionType =
          data.type === 'income'
            ? 'income'
            : data.type === 'savings'
              ? 'savings'
              : 'expense'
        const recurringRuleId =
          typeof data.recurringRuleId === 'string' && data.recurringRuleId
            ? data.recurringRuleId
            : undefined
        const isRecurring =
          Boolean(data.isRecurring) ||
          Boolean(recurringRuleId) ||
          docSnap.id.startsWith(RECURRING_RULE_DOC_PREFIX)
        return {
          id: docSnap.id,
          type,
          amount: Number(data.amount) || 0,
          category:
            type === 'expense'
              ? normalizeExpenseCategory(data.category)
              : (data.category ?? 'Other'),
          note: String(data.note ?? ''),
          date: String(data.date ?? ''),
          loggedByName: String(data.loggedByName ?? 'Member'),
          loggedByEmail: String(data.loggedByEmail ?? ''),
          createdAt: Number(data.createdAt) || 0,
          ...(recurringRuleId ? { recurringRuleId } : {}),
          ...(isRecurring ? { isRecurring: true } : {}),
        }
      })
      setTransactions(next)
      setTxLoaded(true)
    })

    const unsubSettings = onSnapshot(
      collection(db, 'settings'),
      (snapshot) => {
        let nextLimits: CategoryLimits = DEFAULT_CATEGORY_LIMITS
        let nextBackupSettings: BackupSettings = DEFAULT_BACKUP_SETTINGS
        const nextRules: RecurringRule[] = []

        for (const docSnap of snapshot.docs) {
          const data = docSnap.data()
          if (docSnap.id === 'budgets') {
            if (data.limits && typeof data.limits === 'object') {
              nextLimits = normalizeCategoryLimits(
                data.limits as Record<string, unknown>
              )
            }
            continue
          }

          if (docSnap.id === 'backup') {
            nextBackupSettings = normalizeBackupSettings(data)
            continue
          }

          if (
            docSnap.id.startsWith(RECURRING_RULE_DOC_PREFIX) ||
            data.docType === 'recurringRule'
          ) {
            const ruleId =
              typeof data.id === 'string' && data.id
                ? data.id
                : docSnap.id.slice(RECURRING_RULE_DOC_PREFIX.length)
            const ruleType: TransactionType =
              data.type === 'income'
                ? 'income'
                : data.type === 'savings'
                  ? 'savings'
                  : 'expense'
            const freq: RecurringFrequency =
              data.frequency === 'weekly' ||
              data.frequency === 'biweekly' ||
              data.frequency === 'monthly' ||
              data.frequency === 'yearly'
                ? data.frequency
                : 'monthly'
            nextRules.push({
              id: ruleId,
              type: ruleType,
              amount: Number(data.amount) || 0,
              category:
                ruleType === 'expense'
                  ? normalizeExpenseCategory(data.category)
                  : (data.category ?? 'Other'),
              note: String(data.note ?? ''),
              frequency: freq,
              dayOfMonth:
                typeof data.dayOfMonth === 'number' ? data.dayOfMonth : null,
              startDate: String(data.startDate ?? ''),
              endDate:
                typeof data.endDate === 'string' && data.endDate
                  ? data.endDate
                  : null,
              paused: Boolean(data.paused),
              lastGeneratedDate:
                typeof data.lastGeneratedDate === 'string' &&
                data.lastGeneratedDate
                  ? data.lastGeneratedDate
                  : null,
              createdByName: String(data.createdByName ?? 'Member'),
              createdByEmail: String(data.createdByEmail ?? ''),
              createdAt: Number(data.createdAt) || 0,
              updatedAt:
                typeof data.updatedAt === 'number'
                  ? data.updatedAt
                  : undefined,
            })
          }
        }

        nextRules.sort((a, b) => b.createdAt - a.createdAt)
        setCategoryLimits(nextLimits)
        setBackupSettings(nextBackupSettings)
        setRecurringRules(nextRules)
        setRulesLoaded(true)
      }
    )

    return () => {
      unsubTx()
      unsubSettings()
    }
  }, [mockActive, user])

  // Duplicate-proof recurring sync once transactions + rules are loaded
  useEffect(() => {
    if (!user || !txLoaded || !rulesLoaded) return
    if (!mockActive && !db) return

    const todayISO = getTodayISO()
    const { transactionsToUpsert, ruleUpdates } = planRecurringSync(
      recurringRules,
      transactions,
      todayISO
    )

    for (const tx of transactionsToUpsert) {
      if (syncedTxIdsRef.current.has(tx.id)) continue
      syncedTxIdsRef.current.add(tx.id)

      if (mockActive) {
        void mockStore.upsertTransactionWithId(tx)
      } else if (db) {
        const { id, ...rest } = tx
        void setDoc(
          doc(db, 'transactions', id),
          toFirestoreTransactionPayload(rest)
        )
      }
    }

    for (const { ruleId, lastGeneratedDate } of ruleUpdates) {
      const prevMarked = syncedRuleDatesRef.current.get(ruleId)
      if (prevMarked === lastGeneratedDate) continue
      syncedRuleDatesRef.current.set(ruleId, lastGeneratedDate)

      if (mockActive) {
        void mockStore.updateRecurringRuleFields(ruleId, {
          lastGeneratedDate,
        })
      } else if (db) {
        void updateDoc(
          doc(db, 'settings', `${RECURRING_RULE_DOC_PREFIX}${ruleId}`),
          { lastGeneratedDate }
        )
      }
    }
  }, [
    user,
    txLoaded,
    rulesLoaded,
    recurringRules,
    transactions,
    mockActive,
    syncTick,
  ])

  const handleAddTransaction = (
    newTx: Omit<Transaction, 'id' | 'createdAt'>
  ) => {
    if (mockActive) {
      void mockStore.addTransaction(newTx)
      return
    }
    if (!db) return
    void addDoc(
      collection(db, 'transactions'),
      toFirestoreTransactionPayload({
        ...newTx,
        createdAt: Date.now(),
      })
    )
  }

  const handleUpdateTransaction = (updated: Transaction) => {
    setEditingTx(null)
    if (mockActive) {
      void mockStore.updateTransaction(updated)
      return
    }
    if (!db) return
    const { id, ...fields } = updated
    void updateDoc(
      doc(db, 'transactions', id),
      toFirestoreTransactionPayload(fields)
    )
  }

  const handleConvertTransactionToRecurring = (
    updated: Transaction,
    schedule: RecurringConversionSchedule
  ) => {
    const todayISO = getTodayISO()
    const authorName =
      updated.loggedByName.trim() ||
      (user
        ? user.displayName || getShortName(user.displayName, user.email)
        : 'Member')
    const authorEmail = (
      updated.loggedByEmail.trim() || (user ? user.email : '')
    ).toLowerCase()

    const { rule, linkedTransaction } = buildRuleFromTransaction(
      updated,
      schedule,
      {
        todayISO,
        createdByName: authorName,
        createdByEmail: authorEmail,
      }
    )

    setEditingTx(null)

    if (rule.lastGeneratedDate) {
      syncedRuleDatesRef.current.set(rule.id, rule.lastGeneratedDate)
    }

    if (mockActive) {
      void mockStore
        .updateTransaction(linkedTransaction)
        .then(() => mockStore.upsertRecurringRule(rule))
      return
    }
    if (!db) return
    const { id, ...fields } = linkedTransaction
    void updateDoc(
      doc(db, 'transactions', id),
      toFirestoreTransactionPayload(fields)
    )
    void setDoc(
      doc(db, 'settings', `${RECURRING_RULE_DOC_PREFIX}${rule.id}`),
      toFirestoreRulePayload(rule)
    )
  }

  const handleDeleteTransaction = (id: string) => {
    if (mockActive) {
      void mockStore.deleteTransaction(id)
      return
    }
    if (!db) return
    void deleteDoc(doc(db, 'transactions', id))
  }

  const handleAddRecurringRule = (
    ruleInput: Omit<
      RecurringRule,
      'id' | 'createdAt' | 'paused' | 'lastGeneratedDate'
    >
  ): { generatedCount: number; nextDueDate: string | null } => {
    const todayISO = getTodayISO()
    const now = Date.now()
    const baseRule: RecurringRule = {
      ...ruleInput,
      id: generateRuleId(),
      paused: false,
      lastGeneratedDate: null,
      createdAt: now,
      updatedAt: now,
    }

    const plan = planRecurringSync([baseRule], transactions, todayISO)
    const generatedCount = plan.transactionsToUpsert.length
    const syncedLastDate = plan.ruleUpdates[0]?.lastGeneratedDate ?? null
    const ruleToSave: RecurringRule = {
      ...baseRule,
      lastGeneratedDate: syncedLastDate,
    }

    for (const tx of plan.transactionsToUpsert) {
      syncedTxIdsRef.current.add(tx.id)
      if (mockActive) {
        void mockStore.upsertTransactionWithId(tx)
      } else if (db) {
        const { id, ...rest } = tx
        void setDoc(
          doc(db, 'transactions', id),
          toFirestoreTransactionPayload(rest)
        )
      }
    }

    if (syncedLastDate) {
      syncedRuleDatesRef.current.set(ruleToSave.id, syncedLastDate)
    }

    if (mockActive) {
      void mockStore.upsertRecurringRule(ruleToSave)
    } else if (db) {
      void setDoc(
        doc(db, 'settings', `${RECURRING_RULE_DOC_PREFIX}${ruleToSave.id}`),
        toFirestoreRulePayload(ruleToSave)
      )
    }

    return {
      generatedCount,
      nextDueDate: getNextDueDate(ruleToSave, todayISO),
    }
  }

  const handleTogglePauseRule = (rule: RecurringRule) => {
    const todayISO = getTodayISO()
    syncedRuleDatesRef.current.delete(rule.id)

    const nextPaused = !rule.paused
    const patch: Partial<RecurringRule> = {
      paused: nextPaused,
      updatedAt: Date.now(),
      ...(nextPaused
        ? {}
        : { lastGeneratedDate: getResumeLastGeneratedDate(rule, todayISO) }),
    }

    if (mockActive) {
      void mockStore.updateRecurringRuleFields(rule.id, patch)
      return
    }
    if (!db) return
    void updateDoc(
      doc(db, 'settings', `${RECURRING_RULE_DOC_PREFIX}${rule.id}`),
      patch
    )
  }

  const handleUpdateRecurringRule = (updated: RecurringRule) => {
    const todayISO = getTodayISO()
    const prevRule = recurringRules.find((r) => r.id === updated.id)
    syncedRuleDatesRef.current.delete(updated.id)

    let nextLastGeneratedDate = updated.lastGeneratedDate ?? null
    if (prevRule) {
      if (prevRule.startDate !== updated.startDate) {
        nextLastGeneratedDate = null
      } else if (
        prevRule.frequency !== updated.frequency ||
        (prevRule.dayOfMonth ?? null) !== (updated.dayOfMonth ?? null)
      ) {
        nextLastGeneratedDate = getResumeLastGeneratedDate(prevRule, todayISO)
      } else {
        nextLastGeneratedDate = prevRule.lastGeneratedDate ?? null
      }
    }

    const finalRule: RecurringRule = {
      ...updated,
      lastGeneratedDate: nextLastGeneratedDate,
      updatedAt: Date.now(),
    }

    setEditingRule(null)

    if (mockActive) {
      void mockStore.upsertRecurringRule(finalRule)
      return
    }
    if (!db) return
    void setDoc(
      doc(db, 'settings', `${RECURRING_RULE_DOC_PREFIX}${finalRule.id}`),
      toFirestoreRulePayload(finalRule)
    )
  }

  const handleDeleteRecurringRule = (ruleId: string) => {
    syncedRuleDatesRef.current.delete(ruleId)
    if (mockActive) {
      void mockStore.deleteRecurringRule(ruleId)
      return
    }
    if (!db) return
    void deleteDoc(doc(db, 'settings', `${RECURRING_RULE_DOC_PREFIX}${ruleId}`))
  }

  const handleUpdateLimit = (
    category: ExpenseCategory,
    limit: number | undefined
  ) => {
    const next: CategoryLimits = { ...categoryLimits }
    if (limit === undefined) {
      delete next[category]
    } else {
      next[category] = limit
    }
    setCategoryLimits(next)
    if (mockActive) {
      void mockStore.updateCategoryLimits(next)
      return
    }
    if (!db) return
    void setDoc(doc(db, 'settings', 'budgets'), { limits: next }, { merge: true })
  }

  const handleSaveBackupSettings = async (patch: Partial<BackupSettings>) => {
    const merged = normalizeBackupSettings({
      ...backupSettings,
      ...patch,
    })
    setBackupSettings(merged)
    if (mockActive) {
      await mockStore.updateBackupSettings(merged)
      return
    }
    if (!db) return
    await setDoc(doc(db, 'settings', 'backup'), merged, { merge: true })
  }

  const handleApplyBackupRestore = async (plan: BackupRestorePlan) => {
    syncedTxIdsRef.current.clear()
    syncedRuleDatesRef.current.clear()

    if (mockActive) {
      await mockStore.applyBackupRestore(plan)
      return
    }
    if (!db) return

    const firestore = db
    const {
      transactionsToUpsert,
      transactionIdsToDelete,
      recurringRulesToUpsert,
      recurringRuleIdsToDelete,
      nextCategoryLimits,
      shouldUpdateCategoryLimits,
    } = plan.operations

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = []

    for (const txId of transactionIdsToDelete) {
      ops.push((batch) => {
        batch.delete(doc(firestore, 'transactions', txId))
      })
    }

    for (const tx of transactionsToUpsert) {
      const { id, ...rest } = tx
      ops.push((batch) => {
        batch.set(
          doc(firestore, 'transactions', id),
          toFirestoreTransactionPayload(rest)
        )
      })
    }

    for (const ruleId of recurringRuleIdsToDelete) {
      ops.push((batch) => {
        batch.delete(
          doc(firestore, 'settings', `${RECURRING_RULE_DOC_PREFIX}${ruleId}`)
        )
      })
    }

    for (const rule of recurringRulesToUpsert) {
      ops.push((batch) => {
        batch.set(
          doc(firestore, 'settings', `${RECURRING_RULE_DOC_PREFIX}${rule.id}`),
          toFirestoreRulePayload(rule)
        )
      })
    }

    if (shouldUpdateCategoryLimits) {
      ops.push((batch) => {
        batch.set(doc(firestore, 'settings', 'budgets'), {
          limits: nextCategoryLimits,
        })
      })
    }

    const BATCH_LIMIT = 400
    for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
      const batch = writeBatch(firestore)
      const slice = ops.slice(i, i + BATCH_LIMIT)
      for (const apply of slice) {
        apply(batch)
      }
      await batch.commit()
    }
  }

  const backupConnected = useMemo(() => {
    const check = validateAppsScriptUrl(backupSettings.webhookUrl ?? '')
    return check.valid && Boolean(backupSettings.webhookSecret?.trim())
  }, [backupSettings.webhookUrl, backupSettings.webhookSecret])

  const handleTabChange = (tab: TabId) => {
    setOpenLogAsRecurring(false)
    setActiveTab(tab)
    void appUpdate.checkForUpdate('navigation')
  }

  const handleSimulateHousingBillsChange = (
    enabled: boolean,
    actualHousingBills: number
  ) => {
    setSimulateHousingBills(enabled)
    if (enabled && parseHousingSimAmount(simulatedHousingInput) === null) {
      setSimulatedHousingInput(formatHousingSimInputValue(actualHousingBills))
    }
  }

  const handleSimulatedHousingInputChange = (nextValue: string) => {
    setSimulatedHousingInput(nextValue)
    writeStoredHousingSimAmount(getSafeLocalStorage(), nextValue)
  }

  const handleSignOut = () => {
    setActiveTab(DEFAULT_HOME_TAB)
    setIncludeSavingsInLeftover(DEFAULT_INCLUDE_SAVINGS_IN_LEFTOVER)
    setSimulateHousingBills(false)
    setBackupModalOpen(false)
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

  const householdMembers = useMemo(
    () => resolveHouseholdMembers(user, transactions, recurringRules),
    [user, transactions, recurringRules]
  )

  // Show setup, loading, sign-in, or access-restricted gate when not authorized
  if (
    (!isFirebaseConfigured && !mockActive) ||
    authLoading ||
    !user ||
    unauthorizedEmail
  ) {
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
        uiScale={uiScale}
        onUiScaleChange={setUiScale}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        user={user}
        isOnline={isOnline}
        appVersion={appUpdate.currentVersion}
        hasUpdate={appUpdate.updateAvailable}
        backupConnected={backupConnected}
        onOpenBackup={() => setBackupModalOpen(true)}
        onOpenWhatsNew={appUpdate.openWhatsNew}
        onSignOut={handleSignOut}
      />

      <main className="mx-auto max-w-6xl px-4 pt-4 pb-36 sm:px-6 md:pt-6 md:pb-12 lg:px-8">
        {activeTab === 'log' && (
          <LogTab
            user={user}
            members={householdMembers}
            transactions={transactions}
            recurringCount={recurringRules.length}
            initialRecurring={openLogAsRecurring}
            onAddTransaction={handleAddTransaction}
            onAddRecurringRule={handleAddRecurringRule}
            onNavigate={handleTabChange}
          />
        )}

        {activeTab === 'overview' && (
          <OverviewTab
            user={user}
            transactions={transactions}
            recurringRules={recurringRules}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
            includeSavingsInLeftover={includeSavingsInLeftover}
            onIncludeSavingsInLeftoverChange={setIncludeSavingsInLeftover}
            simulateHousingBills={simulateHousingBills}
            simulatedHousingInput={simulatedHousingInput}
            onSimulateHousingBillsChange={handleSimulateHousingBillsChange}
            onSimulatedHousingInputChange={handleSimulatedHousingInputChange}
            onNavigate={handleTabChange}
          />
        )}

        {activeTab === 'spending' && (
          <SpendingTab
            transactions={transactions}
            members={householdMembers}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
            categoryLimits={categoryLimits}
            onUpdateLimit={handleUpdateLimit}
            onEdit={setEditingTx}
          />
        )}

        {activeTab === 'savings' && (
          <SavingsTab
            transactions={transactions}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
            onEdit={setEditingTx}
          />
        )}

        {activeTab === 'recurring' && (
          <RecurringTab
            rules={recurringRules}
            onTogglePause={handleTogglePauseRule}
            onEdit={setEditingRule}
            onDelete={handleDeleteRecurringRule}
            onCreateNew={() => {
              setOpenLogAsRecurring(true)
              setActiveTab('log')
              void appUpdate.checkForUpdate('navigation')
            }}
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

      <BottomNav activeTab={activeTab} onTabChange={handleTabChange} />

      {editingTx && (
        <EditTransactionModal
          key={editingTx.id}
          transaction={editingTx}
          linkedRule={
            editingTx.recurringRuleId
              ? (recurringRules.find(
                  (r) => r.id === editingTx.recurringRuleId
                ) ?? null)
              : null
          }
          members={householdMembers}
          onSave={handleUpdateTransaction}
          onConvertToRecurring={handleConvertTransactionToRecurring}
          onEditRule={(rule) => {
            setEditingTx(null)
            setEditingRule(rule)
          }}
          onClose={() => setEditingTx(null)}
        />
      )}

      {editingRule && (
        <EditRecurringModal
          key={editingRule.id}
          rule={editingRule}
          members={householdMembers}
          onSave={handleUpdateRecurringRule}
          onClose={() => setEditingRule(null)}
        />
      )}

      {backupModalOpen && (
        <BackupModal
          transactions={transactions}
          recurringRules={recurringRules}
          categoryLimits={categoryLimits}
          members={householdMembers}
          backupSettings={backupSettings}
          appVersion={appUpdate.currentVersion}
          onSaveSettings={handleSaveBackupSettings}
          onApplyRestore={handleApplyBackupRestore}
          onClose={() => setBackupModalOpen(false)}
        />
      )}
    </div>
  )
}

export default App
