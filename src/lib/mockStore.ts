import { DEFAULT_CATEGORY_LIMITS } from '../data/categories'
import type {
  BackupSettings,
  CategoryLimits,
  HouseholdUser,
  RecurringRule,
  Transaction,
} from '../types'
import {
  DEFAULT_BACKUP_SETTINGS,
  type BackupRestorePlan,
} from '../utils/backup'
import { isFirebaseConfigured } from './firebase'

export interface MockStoreSnapshot {
  transactions: Transaction[]
  recurringRules: RecurringRule[]
  categoryLimits: CategoryLimits
  backupSettings?: BackupSettings
}

interface HearthMockWindow {
  __HEARTH_MOCK_MODE__?: boolean
  __HEARTH_MOCK_USER__?: Partial<HouseholdUser>
  __hearthBridgeCall?: (action: string, payload?: unknown) => Promise<unknown>
}

const DEFAULT_MOCK_USER: HouseholdUser = {
  uid: 'mock-uid-1',
  displayName: 'Alex Wong',
  email: 'awong605@gmail.com',
  photoURL: null,
}

export function isMockModeActive(): boolean {
  if (isFirebaseConfigured || typeof window === 'undefined') return false
  return (window as unknown as HearthMockWindow).__HEARTH_MOCK_MODE__ === true
}

export function getMockUser(): HouseholdUser {
  if (typeof window === 'undefined') return DEFAULT_MOCK_USER
  const custom = (window as unknown as HearthMockWindow).__HEARTH_MOCK_USER__
  if (!custom) return DEFAULT_MOCK_USER
  return {
    uid: custom.uid || DEFAULT_MOCK_USER.uid,
    displayName: custom.displayName || DEFAULT_MOCK_USER.displayName,
    email: (custom.email || DEFAULT_MOCK_USER.email).toLowerCase(),
    photoURL: custom.photoURL ?? null,
  }
}

type Listener = (snapshot: MockStoreSnapshot) => void

class InMemoryMockStore {
  private transactions = new Map<string, Transaction>()
  private recurringRules = new Map<string, RecurringRule>()
  private categoryLimits: CategoryLimits = { ...DEFAULT_CATEGORY_LIMITS }
  private backupSettings: BackupSettings = { ...DEFAULT_BACKUP_SETTINGS }
  private listeners = new Set<Listener>()
  private channel: BroadcastChannel | null = null
  private localCounter = 0

  constructor() {
    if (
      typeof window !== 'undefined' &&
      typeof BroadcastChannel !== 'undefined'
    ) {
      try {
        this.channel = new BroadcastChannel('hearth-mock-sync')
        this.channel.onmessage = () => {
          void this.refreshFromBridge()
        }
      } catch {
        this.channel = null
      }
    }
  }

  private getBridge():
    | ((action: string, payload?: unknown) => Promise<unknown>)
    | null {
    if (typeof window === 'undefined') return null
    const fn = (window as unknown as HearthMockWindow).__hearthBridgeCall
    return typeof fn === 'function' ? fn : null
  }

  private buildSnapshot(): MockStoreSnapshot {
    const transactions = Array.from(this.transactions.values()).sort(
      (a, b) => b.createdAt - a.createdAt
    )
    const recurringRules = Array.from(this.recurringRules.values()).sort(
      (a, b) => b.createdAt - a.createdAt
    )
    return {
      transactions,
      recurringRules,
      categoryLimits: { ...this.categoryLimits },
      backupSettings: { ...this.backupSettings },
    }
  }

  private applyRawState(raw: Partial<MockStoreSnapshot>) {
    this.transactions.clear()
    for (const tx of raw.transactions ?? []) {
      this.transactions.set(tx.id, tx)
    }
    this.recurringRules.clear()
    for (const rule of raw.recurringRules ?? []) {
      this.recurringRules.set(rule.id, rule)
    }
    this.categoryLimits = raw.categoryLimits
      ? { ...raw.categoryLimits }
      : { ...DEFAULT_CATEGORY_LIMITS }
    if (raw.backupSettings !== undefined) {
      this.backupSettings = { ...raw.backupSettings }
    }
  }

  private emit(broadcast = true) {
    const snap = this.buildSnapshot()
    for (const listener of this.listeners) {
      listener(snap)
    }
    if (broadcast && this.channel) {
      try {
        this.channel.postMessage({ type: 'updated' })
      } catch {
        // Ignore broadcast errors
      }
    }
  }

  async refreshFromBridge(): Promise<MockStoreSnapshot> {
    const bridge = this.getBridge()
    if (bridge) {
      const state = (await bridge('getState')) as Partial<MockStoreSnapshot> | null
      if (state) {
        this.applyRawState(state)
      }
    }
    const snap = this.buildSnapshot()
    for (const listener of this.listeners) {
      listener(snap)
    }
    return snap
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    void this.refreshFromBridge()
    return () => {
      this.listeners.delete(listener)
    }
  }

  async addTransaction(
    tx: Omit<Transaction, 'id' | 'createdAt'>
  ): Promise<Transaction> {
    this.localCounter += 1
    const fullTx: Transaction = {
      ...tx,
      id: `mock_tx_${Date.now()}_${this.localCounter}`,
      createdAt: Date.now(),
    }
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge('upsertTransaction', fullTx)) as
        | Partial<MockStoreSnapshot>
        | undefined
      if (next) this.applyRawState(next)
    } else {
      this.transactions.set(fullTx.id, fullTx)
    }
    this.emit()
    return fullTx
  }

  async upsertTransactionWithId(tx: Transaction): Promise<void> {
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge('upsertTransaction', tx)) as
        | Partial<MockStoreSnapshot>
        | undefined
      if (next) this.applyRawState(next)
    } else {
      this.transactions.set(tx.id, tx)
    }
    this.emit()
  }

  async updateTransaction(updated: Transaction): Promise<void> {
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge('upsertTransaction', updated)) as
        | Partial<MockStoreSnapshot>
        | undefined
      if (next) this.applyRawState(next)
    } else {
      this.transactions.set(updated.id, updated)
    }
    this.emit()
  }

  async deleteTransaction(id: string): Promise<void> {
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge('deleteTransaction', { id })) as
        | Partial<MockStoreSnapshot>
        | undefined
      if (next) this.applyRawState(next)
    } else {
      this.transactions.delete(id)
    }
    this.emit()
  }

  async upsertRecurringRule(rule: RecurringRule): Promise<void> {
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge('upsertRule', rule)) as
        | Partial<MockStoreSnapshot>
        | undefined
      if (next) this.applyRawState(next)
    } else {
      this.recurringRules.set(rule.id, rule)
    }
    this.emit()
  }

  async updateRecurringRuleFields(
    ruleId: string,
    patch: Partial<RecurringRule>
  ): Promise<void> {
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge('patchRule', { id: ruleId, patch })) as
        | Partial<MockStoreSnapshot>
        | undefined
      if (next) this.applyRawState(next)
    } else {
      const existing = this.recurringRules.get(ruleId)
      if (existing) {
        this.recurringRules.set(ruleId, { ...existing, ...patch })
      }
    }
    this.emit()
  }

  async deleteRecurringRule(ruleId: string): Promise<void> {
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge('deleteRule', { id: ruleId })) as
        | Partial<MockStoreSnapshot>
        | undefined
      if (next) this.applyRawState(next)
    } else {
      this.recurringRules.delete(ruleId)
    }
    this.emit()
  }

  async updateCategoryLimits(limits: CategoryLimits): Promise<void> {
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge('setLimits', limits)) as
        | Partial<MockStoreSnapshot>
        | undefined
      if (next) this.applyRawState(next)
    } else {
      this.categoryLimits = { ...limits }
    }
    this.emit()
  }

  async updateBackupSettings(settings: BackupSettings): Promise<void> {
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge('setBackupSettings', settings)) as
        | Partial<MockStoreSnapshot>
        | undefined
      if (next) {
        this.applyRawState(next)
      } else {
        this.backupSettings = { ...settings }
      }
    } else {
      this.backupSettings = { ...settings }
    }
    this.emit()
  }

  async applyBackupRestore(plan: BackupRestorePlan): Promise<void> {
    const {
      transactionsToUpsert,
      transactionIdsToDelete,
      recurringRulesToUpsert,
      recurringRuleIdsToDelete,
      nextCategoryLimits,
      shouldUpdateCategoryLimits,
    } = plan.operations
    const bridge = this.getBridge()
    if (bridge) {
      const next = (await bridge(
        'applyBackupRestore',
        plan.operations
      )) as Partial<MockStoreSnapshot> | undefined
      if (next) {
        this.applyRawState(next)
      }
    } else {
      for (const id of transactionIdsToDelete) {
        this.transactions.delete(id)
      }
      for (const tx of transactionsToUpsert) {
        this.transactions.set(tx.id, tx)
      }
      for (const id of recurringRuleIdsToDelete) {
        this.recurringRules.delete(id)
      }
      for (const rule of recurringRulesToUpsert) {
        this.recurringRules.set(rule.id, rule)
      }
      if (shouldUpdateCategoryLimits) {
        this.categoryLimits = { ...nextCategoryLimits }
      }
    }
    this.emit()
  }
}

export const mockStore = new InMemoryMockStore()
