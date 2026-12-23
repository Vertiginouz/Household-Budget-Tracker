import type {
  BackupDashboardMember,
  BackupDashboardMeta,
  BackupFrequency,
  BackupSettings,
  BackupSyncCounts,
  CategoryLimits,
  CategoryOrSource,
  ExpenseCategory,
  HearthBackupPayload,
  IncomeSource,
  RecurringFrequency,
  RecurringRule,
  Transaction,
  TransactionType,
} from '../types.ts'
import {
  ALLOWED_EMAILS,
  FAMILY_MEMBER_EMAIL,
  FAMILY_MEMBER_NAME,
} from './members.ts'
import { LEFTOVER_EXCLUDED_SAVINGS_CATEGORIES } from './overview.ts'
import { isValidISODate } from './recurring.ts'
import { ALL_SAVINGS_CATEGORY_IDS } from './savings.ts'
import {
  EXPENSE_CATEGORY_IDS,
  LEGACY_EXPENSE_CATEGORY_ALIASES,
  normalizeCategoryLimits,
} from './spending.ts'

export const BACKUP_SCHEMA_VERSION = 1 as const

export const INCOME_SOURCE_IDS: readonly IncomeSource[] = [
  'Paycheck',
  'Bonus',
  'Side Hustle',
  'Refund/Other',
]

export const DEFAULT_DASHBOARD_MEMBERS: ReadonlyArray<BackupDashboardMember> = [
  { name: 'Andrew', email: ALLOWED_EMAILS[0] },
  { name: 'Diana', email: ALLOWED_EMAILS[1] },
  { name: FAMILY_MEMBER_NAME, email: FAMILY_MEMBER_EMAIL },
]

export const BACKUP_FREQUENCY_OPTIONS: ReadonlyArray<{
  id: BackupFrequency
  label: string
}> = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'biweekly', label: 'Bi-Weekly' },
  { id: 'monthly', label: 'Monthly' },
]

export const DEFAULT_BACKUP_SETTINGS: BackupSettings = {
  frequency: 'weekly',
  webhookUrl: null,
  webhookSecret: null,
  sheetUrl: null,
  lastSyncAt: null,
  lastSyncSource: null,
  lastSyncStatus: null,
  lastSyncError: null,
  lastSyncCounts: null,
}

const VALID_BACKUP_FREQUENCIES = new Set<string>([
  'daily',
  'weekly',
  'biweekly',
  'monthly',
])

const VALID_TRANSACTION_TYPES = new Set<string>([
  'expense',
  'income',
  'savings',
])

const VALID_RECURRING_FREQUENCIES = new Set<string>([
  'weekly',
  'biweekly',
  'monthly',
  'yearly',
])

const EXPENSE_CATEGORY_SET = new Set<string>(EXPENSE_CATEGORY_IDS)
const INCOME_SOURCE_SET = new Set<string>(INCOME_SOURCE_IDS)
const SAVINGS_CATEGORY_SET = new Set<string>(ALL_SAVINGS_CATEGORY_IDS)

const APPS_SCRIPT_PATH_RE =
  /^\/(a\/macros\/[^/]+\/s\/|macros\/s\/)[A-Za-z0-9_-]+\/exec\/?$/

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

const SCHEDULE_THRESHOLDS_MS: Record<BackupFrequency, number> = {
  daily: 20 * HOUR_MS,
  weekly: 6.5 * DAY_MS,
  biweekly: 13.5 * DAY_MS,
  monthly: 29.5 * DAY_MS,
}

function roundMoney(amount: number): number {
  return Math.round(amount * 100) / 100
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false
  const parsed = Date.parse(trimmed)
  return Number.isFinite(parsed)
}

function isValidDocId(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  return trimmed.length > 0 && !trimmed.includes('/')
}

function normalizeExpenseAlias(category: string): ExpenseCategory | null {
  if (EXPENSE_CATEGORY_SET.has(category)) {
    return category as ExpenseCategory
  }
  if (
    Object.prototype.hasOwnProperty.call(
      LEGACY_EXPENSE_CATEGORY_ALIASES,
      category
    )
  ) {
    return LEGACY_EXPENSE_CATEGORY_ALIASES[category]
  }
  return null
}

function resolveValidCategoryForType(
  type: TransactionType,
  rawCategory: unknown
): CategoryOrSource | null {
  if (typeof rawCategory !== 'string') return null
  const trimmed = rawCategory.trim()
  if (!trimmed) return null

  if (type === 'expense') {
    return normalizeExpenseAlias(trimmed)
  }
  if (type === 'income') {
    return INCOME_SOURCE_SET.has(trimmed) ? (trimmed as IncomeSource) : null
  }
  return SAVINGS_CATEGORY_SET.has(trimmed)
    ? (trimmed as CategoryOrSource)
    : null
}

function normalizeSyncCounts(raw: unknown): BackupSyncCounts | null {
  if (!isPlainObject(raw)) return null
  const transactions = Number(raw.transactions)
  const recurringRules = Number(raw.recurringRules)
  const categoryLimits = Number(raw.categoryLimits)
  if (
    !Number.isFinite(transactions) ||
    transactions < 0 ||
    !Number.isFinite(recurringRules) ||
    recurringRules < 0 ||
    !Number.isFinite(categoryLimits) ||
    categoryLimits < 0
  ) {
    return null
  }
  return {
    transactions: Math.floor(transactions),
    recurringRules: Math.floor(recurringRules),
    categoryLimits: Math.floor(categoryLimits),
  }
}

export function normalizeBackupSettings(
  raw: Record<string, unknown> | Partial<BackupSettings> | null | undefined
): BackupSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BACKUP_SETTINGS }
  }

  const frequency: BackupFrequency =
    typeof raw.frequency === 'string' && VALID_BACKUP_FREQUENCIES.has(raw.frequency)
      ? (raw.frequency as BackupFrequency)
      : 'weekly'

  const webhookUrl =
    typeof raw.webhookUrl === 'string' && raw.webhookUrl.trim()
      ? raw.webhookUrl.trim()
      : null
  const webhookSecret =
    typeof raw.webhookSecret === 'string' && raw.webhookSecret.trim()
      ? raw.webhookSecret.trim()
      : null
  const sheetUrl =
    typeof raw.sheetUrl === 'string' && raw.sheetUrl.trim()
      ? raw.sheetUrl.trim()
      : null
  const lastSyncAt =
    typeof raw.lastSyncAt === 'string' && isValidIsoTimestamp(raw.lastSyncAt)
      ? raw.lastSyncAt.trim()
      : null
  const lastSyncSource =
    raw.lastSyncSource === 'manual' || raw.lastSyncSource === 'scheduled'
      ? raw.lastSyncSource
      : null
  const lastSyncStatus =
    raw.lastSyncStatus === 'success' || raw.lastSyncStatus === 'error'
      ? raw.lastSyncStatus
      : null
  const lastSyncError =
    typeof raw.lastSyncError === 'string' && raw.lastSyncError.trim()
      ? raw.lastSyncError.trim()
      : null

  return {
    frequency,
    webhookUrl,
    webhookSecret,
    sheetUrl,
    lastSyncAt,
    lastSyncSource,
    lastSyncStatus,
    lastSyncError,
    lastSyncCounts: normalizeSyncCounts(raw.lastSyncCounts),
  }
}

export function validateAppsScriptUrl(
  url: string
): { valid: true; normalizedUrl: string } | { valid: false; error: string } {
  const trimmed = url.trim()
  if (!trimmed) {
    return {
      valid: false,
      error: 'Please enter your Google Apps Script Web App URL.',
    }
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return {
      valid: false,
      error:
        'Please enter a valid HTTPS URL from script.google.com ending in /exec.',
    }
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'The Apps Script Web App URL must use https://.',
    }
  }

  if (parsed.hostname !== 'script.google.com') {
    return {
      valid: false,
      error: 'The URL must be hosted on script.google.com.',
    }
  }

  if (/\/dev\/?$/.test(parsed.pathname)) {
    return {
      valid: false,
      error:
        'Use the deployed Web App URL ending in /exec (not the test /dev URL).',
    }
  }

  if (!APPS_SCRIPT_PATH_RE.test(parsed.pathname)) {
    return {
      valid: false,
      error:
        'Use the deployed Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec), not the editor URL.',
    }
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '')
  return {
    valid: true,
    normalizedUrl: `https://script.google.com${normalizedPath}`,
  }
}

function buildCanonicalCategoryLimits(
  limits: CategoryLimits
): CategoryLimits {
  const normalized = normalizeCategoryLimits(limits)
  const ordered: CategoryLimits = {}
  for (const cat of EXPENSE_CATEGORY_IDS) {
    const val = normalized[cat]
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      ordered[cat] = roundMoney(val)
    }
  }
  return ordered
}

function dedupeStrings(
  raw: ReadonlyArray<unknown> | undefined,
  fallback: ReadonlyArray<string>
): string[] {
  const source = raw && raw.length > 0 ? raw : fallback
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of source) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    out.push(trimmed)
  }
  return out.length > 0 ? out : [...fallback]
}

function dedupeMembers(
  raw: ReadonlyArray<unknown> | undefined
): BackupDashboardMember[] {
  const out: BackupDashboardMember[] = []
  const seenEmails = new Set<string>()
  if (raw) {
    for (const item of raw) {
      if (!isPlainObject(item)) continue
      const email =
        typeof item.email === 'string' ? item.email.trim().toLowerCase() : ''
      const name = typeof item.name === 'string' ? item.name.trim() : ''
      if (!email || !name || seenEmails.has(email)) continue
      seenEmails.add(email)
      out.push({ name, email })
    }
  }
  if (out.length === 0) {
    return DEFAULT_DASHBOARD_MEMBERS.map((m) => ({ ...m }))
  }
  return out
}

export function buildBackupDashboardMeta(
  input?: Partial<BackupDashboardMeta> | null
): BackupDashboardMeta {
  return {
    expenseCategories: dedupeStrings(
      input?.expenseCategories,
      EXPENSE_CATEGORY_IDS
    ),
    savingsCategories: dedupeStrings(
      input?.savingsCategories,
      ALL_SAVINGS_CATEGORY_IDS
    ),
    members: dedupeMembers(input?.members),
    excludedFromLeftoverCategories: dedupeStrings(
      input?.excludedFromLeftoverCategories,
      Array.from(LEFTOVER_EXCLUDED_SAVINGS_CATEGORIES)
    ),
  }
}

export interface CreateBackupPayloadInput {
  transactions: ReadonlyArray<Transaction>
  recurringRules: ReadonlyArray<RecurringRule>
  categoryLimits: CategoryLimits
  appVersion: string
  syncedAt?: string
  dashboardMeta?: Partial<BackupDashboardMeta>
}

export function createBackupPayload(
  input: CreateBackupPayloadInput
): HearthBackupPayload {
  const transactions: Transaction[] = input.transactions
    .map((tx): Transaction => {
      const normalizedCategory: CategoryOrSource =
        tx.type === 'expense'
          ? (normalizeExpenseAlias(String(tx.category).trim()) ?? 'Other')
          : tx.category
      const recurringRuleId =
        typeof tx.recurringRuleId === 'string' && tx.recurringRuleId.trim()
          ? tx.recurringRuleId.trim()
          : undefined
      const isRecurring = Boolean(tx.isRecurring || recurringRuleId)
      const base: Transaction = {
        id: tx.id.trim(),
        type: tx.type,
        amount: roundMoney(tx.amount),
        category: normalizedCategory,
        note: (tx.note ?? '').trim(),
        date: tx.date.trim(),
        loggedByName: (tx.loggedByName ?? '').trim() || 'Member',
        loggedByEmail: (tx.loggedByEmail ?? '').trim().toLowerCase(),
        createdAt: Number.isFinite(tx.createdAt) ? Math.round(tx.createdAt) : 0,
      }
      if (recurringRuleId) {
        base.recurringRuleId = recurringRuleId
      }
      if (isRecurring) {
        base.isRecurring = true
      }
      return base
    })
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date)
      if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
      return a.id.localeCompare(b.id)
    })

  const recurringRules: RecurringRule[] = input.recurringRules
    .map((rule): RecurringRule => {
      const normalizedCategory: CategoryOrSource =
        rule.type === 'expense'
          ? (normalizeExpenseAlias(String(rule.category).trim()) ?? 'Other')
          : rule.category
      const createdAt = Number.isFinite(rule.createdAt)
        ? Math.round(rule.createdAt)
        : 0
      const updatedAt =
        typeof rule.updatedAt === 'number' && Number.isFinite(rule.updatedAt)
          ? Math.round(rule.updatedAt)
          : createdAt
      return {
        id: rule.id.trim(),
        type: rule.type,
        amount: roundMoney(rule.amount),
        category: normalizedCategory,
        note: (rule.note ?? '').trim(),
        frequency: rule.frequency,
        dayOfMonth:
          rule.frequency === 'monthly'
            ? typeof rule.dayOfMonth === 'number' &&
              Number.isInteger(rule.dayOfMonth) &&
              rule.dayOfMonth >= 1 &&
              rule.dayOfMonth <= 31
              ? rule.dayOfMonth
              : null
            : null,
        startDate: rule.startDate.trim(),
        endDate:
          typeof rule.endDate === 'string' && rule.endDate.trim()
            ? rule.endDate.trim()
            : null,
        paused: Boolean(rule.paused),
        lastGeneratedDate:
          typeof rule.lastGeneratedDate === 'string' &&
          rule.lastGeneratedDate.trim()
            ? rule.lastGeneratedDate.trim()
            : null,
        createdByName: (rule.createdByName ?? '').trim() || 'Member',
        createdByEmail: (rule.createdByEmail ?? '').trim().toLowerCase(),
        createdAt,
        updatedAt,
      }
    })
    .sort((a, b) => {
      if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
      return a.id.localeCompare(b.id)
    })

  const categoryLimits = buildCanonicalCategoryLimits(input.categoryLimits)
  const syncedAt =
    input.syncedAt && isValidIsoTimestamp(input.syncedAt)
      ? input.syncedAt.trim()
      : new Date().toISOString()

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: input.appVersion.trim() || 'unknown',
    syncedAt,
    transactions,
    recurringRules,
    categoryLimits,
    dashboardMeta: buildBackupDashboardMeta(input.dashboardMeta),
  }
}

export function parseAndValidateBackupPayload(
  raw: unknown
):
  | { ok: true; payload: HearthBackupPayload }
  | { ok: false; error: string } {
  let candidate: unknown = raw
  if (typeof raw === 'string') {
    try {
      candidate = JSON.parse(raw)
    } catch {
      return {
        ok: false,
        error: 'Backup data from Google Sheets could not be parsed as JSON.',
      }
    }
  }

  if (!isPlainObject(candidate)) {
    return {
      ok: false,
      error: 'Backup data from Google Sheets is missing or malformed.',
    }
  }

  if (candidate.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup schema version (${String(candidate.schemaVersion)}). Expected version ${BACKUP_SCHEMA_VERSION}.`,
    }
  }

  if (!isValidIsoTimestamp(candidate.syncedAt)) {
    return {
      ok: false,
      error: 'Backup metadata is missing a valid syncedAt timestamp.',
    }
  }

  const appVersion =
    typeof candidate.appVersion === 'string' && candidate.appVersion.trim()
      ? candidate.appVersion.trim()
      : 'unknown'

  if (!Array.isArray(candidate.transactions)) {
    return {
      ok: false,
      error: 'Backup data is missing a valid Transactions list.',
    }
  }

  if (!Array.isArray(candidate.recurringRules)) {
    return {
      ok: false,
      error: 'Backup data is missing a valid Recurring Rules list.',
    }
  }

  if (!isPlainObject(candidate.categoryLimits)) {
    return {
      ok: false,
      error: 'Backup data is missing valid Category Limits.',
    }
  }

  const transactions: Transaction[] = []
  const seenTxIds = new Set<string>()
  for (let i = 0; i < candidate.transactions.length; i += 1) {
    const rowLabel = `Transaction row ${i + 1}`
    const item = candidate.transactions[i]
    if (!isPlainObject(item)) {
      return { ok: false, error: `${rowLabel} is not a valid entry.` }
    }
    if (!isValidDocId(item.id)) {
      return {
        ok: false,
        error: `${rowLabel} has a missing or invalid ID (cannot be empty or contain "/").`,
      }
    }
    const id = item.id.trim()
    if (seenTxIds.has(id)) {
      return {
        ok: false,
        error: `${rowLabel} has a duplicate transaction ID "${id}".`,
      }
    }
    seenTxIds.add(id)

    if (
      typeof item.type !== 'string' ||
      !VALID_TRANSACTION_TYPES.has(item.type)
    ) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid type "${String(item.type)}". Expected expense, income, or savings.`,
      }
    }
    const type = item.type as TransactionType

    if (
      typeof item.amount !== 'number' ||
      !Number.isFinite(item.amount) ||
      item.amount <= 0
    ) {
      return {
        ok: false,
        error: `${rowLabel} must have a positive numeric amount.`,
      }
    }

    if (typeof item.date !== 'string' || !isValidISODate(item.date.trim())) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid date "${String(item.date)}". Expected YYYY-MM-DD.`,
      }
    }

    const category = resolveValidCategoryForType(type, item.category)
    if (!category) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid ${type} category "${String(item.category)}".`,
      }
    }

    if (typeof item.note !== 'string') {
      return { ok: false, error: `${rowLabel} has an invalid note field.` }
    }
    if (typeof item.loggedByName !== 'string') {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Logged By name.`,
      }
    }
    if (typeof item.loggedByEmail !== 'string') {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Logged By email.`,
      }
    }
    if (
      typeof item.createdAt !== 'number' ||
      !Number.isFinite(item.createdAt) ||
      item.createdAt < 0
    ) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Created At timestamp.`,
      }
    }

    let recurringRuleId: string | undefined
    if (item.recurringRuleId !== undefined && item.recurringRuleId !== null && item.recurringRuleId !== '') {
      if (!isValidDocId(item.recurringRuleId)) {
        return {
          ok: false,
          error: `${rowLabel} has an invalid Recurring Rule ID.`,
        }
      }
      recurringRuleId = item.recurringRuleId.trim()
    }

    if (
      item.isRecurring !== undefined &&
      item.isRecurring !== null &&
      typeof item.isRecurring !== 'boolean'
    ) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Recurring flag (expected true/false).`,
      }
    }

    transactions.push({
      id,
      type,
      amount: item.amount,
      category,
      note: item.note,
      date: item.date.trim(),
      loggedByName: item.loggedByName,
      loggedByEmail: item.loggedByEmail,
      createdAt: item.createdAt,
      ...(recurringRuleId ? { recurringRuleId } : {}),
      ...(item.isRecurring ? { isRecurring: true } : {}),
    })
  }

  const recurringRules: RecurringRule[] = []
  const seenRuleIds = new Set<string>()
  for (let i = 0; i < candidate.recurringRules.length; i += 1) {
    const rowLabel = `Recurring rule row ${i + 1}`
    const item = candidate.recurringRules[i]
    if (!isPlainObject(item)) {
      return { ok: false, error: `${rowLabel} is not a valid rule.` }
    }
    if (!isValidDocId(item.id)) {
      return {
        ok: false,
        error: `${rowLabel} has a missing or invalid ID (cannot be empty or contain "/").`,
      }
    }
    const id = item.id.trim()
    if (seenRuleIds.has(id)) {
      return {
        ok: false,
        error: `${rowLabel} has a duplicate rule ID "${id}".`,
      }
    }
    seenRuleIds.add(id)

    if (
      typeof item.type !== 'string' ||
      !VALID_TRANSACTION_TYPES.has(item.type)
    ) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid type "${String(item.type)}". Expected expense, income, or savings.`,
      }
    }
    const type = item.type as TransactionType

    if (
      typeof item.amount !== 'number' ||
      !Number.isFinite(item.amount) ||
      item.amount <= 0
    ) {
      return {
        ok: false,
        error: `${rowLabel} must have a positive numeric amount.`,
      }
    }

    const category = resolveValidCategoryForType(type, item.category)
    if (!category) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid ${type} category "${String(item.category)}".`,
      }
    }

    if (
      typeof item.frequency !== 'string' ||
      !VALID_RECURRING_FREQUENCIES.has(item.frequency)
    ) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid frequency "${String(item.frequency)}".`,
      }
    }
    const frequency = item.frequency as RecurringFrequency

    let dayOfMonth: number | null = null
    if (
      item.dayOfMonth !== undefined &&
      item.dayOfMonth !== null &&
      item.dayOfMonth !== ''
    ) {
      if (
        typeof item.dayOfMonth !== 'number' ||
        !Number.isInteger(item.dayOfMonth) ||
        item.dayOfMonth < 1 ||
        item.dayOfMonth > 31
      ) {
        return {
          ok: false,
          error: `${rowLabel} has an invalid Day of Month "${String(item.dayOfMonth)}" (expected 1–31).`,
        }
      }
      dayOfMonth = frequency === 'monthly' ? item.dayOfMonth : null
    }

    if (
      typeof item.startDate !== 'string' ||
      !isValidISODate(item.startDate.trim())
    ) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Start Date "${String(item.startDate)}". Expected YYYY-MM-DD.`,
      }
    }
    const startDate = item.startDate.trim()

    let endDate: string | null = null
    if (item.endDate !== undefined && item.endDate !== null && item.endDate !== '') {
      if (
        typeof item.endDate !== 'string' ||
        !isValidISODate(item.endDate.trim())
      ) {
        return {
          ok: false,
          error: `${rowLabel} has an invalid End Date "${String(item.endDate)}". Expected YYYY-MM-DD.`,
        }
      }
      endDate = item.endDate.trim()
      if (endDate < startDate) {
        return {
          ok: false,
          error: `${rowLabel} has an End Date (${endDate}) earlier than its Start Date (${startDate}).`,
        }
      }
    }

    if (typeof item.paused !== 'boolean') {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Paused flag (expected true/false).`,
      }
    }

    let lastGeneratedDate: string | null = null
    if (
      item.lastGeneratedDate !== undefined &&
      item.lastGeneratedDate !== null &&
      item.lastGeneratedDate !== ''
    ) {
      if (
        typeof item.lastGeneratedDate !== 'string' ||
        !isValidISODate(item.lastGeneratedDate.trim())
      ) {
        return {
          ok: false,
          error: `${rowLabel} has an invalid Last Generated Date "${String(item.lastGeneratedDate)}".`,
        }
      }
      lastGeneratedDate = item.lastGeneratedDate.trim()
    }

    if (typeof item.note !== 'string') {
      return { ok: false, error: `${rowLabel} has an invalid note field.` }
    }
    if (typeof item.createdByName !== 'string') {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Created By name.`,
      }
    }
    if (typeof item.createdByEmail !== 'string') {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Created By email.`,
      }
    }
    if (
      typeof item.createdAt !== 'number' ||
      !Number.isFinite(item.createdAt) ||
      item.createdAt < 0
    ) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Created At timestamp.`,
      }
    }
    if (
      item.updatedAt !== undefined &&
      item.updatedAt !== null &&
      (typeof item.updatedAt !== 'number' ||
        !Number.isFinite(item.updatedAt) ||
        item.updatedAt < 0)
    ) {
      return {
        ok: false,
        error: `${rowLabel} has an invalid Updated At timestamp.`,
      }
    }

    recurringRules.push({
      id,
      type,
      amount: item.amount,
      category,
      note: item.note,
      frequency,
      dayOfMonth,
      startDate,
      endDate,
      paused: item.paused,
      lastGeneratedDate,
      createdByName: item.createdByName,
      createdByEmail: item.createdByEmail,
      createdAt: item.createdAt,
      updatedAt:
        typeof item.updatedAt === 'number' ? item.updatedAt : item.createdAt,
    })
  }

  const categoryLimits: CategoryLimits = {}
  for (const [rawKey, rawValue] of Object.entries(candidate.categoryLimits)) {
    const normalizedKey = normalizeExpenseAlias(rawKey.trim())
    if (!normalizedKey) {
      return {
        ok: false,
        error: `Category Limits contains an unknown expense category "${rawKey}".`,
      }
    }
    if (
      typeof rawValue !== 'number' ||
      !Number.isFinite(rawValue) ||
      rawValue <= 0
    ) {
      return {
        ok: false,
        error: `Category Limits entry for "${rawKey}" must be a positive number.`,
      }
    }
    categoryLimits[normalizedKey] = roundMoney(rawValue)
  }

  let dashboardMeta: Partial<BackupDashboardMeta> | undefined
  if (candidate.dashboardMeta !== undefined && candidate.dashboardMeta !== null) {
    if (!isPlainObject(candidate.dashboardMeta)) {
      return {
        ok: false,
        error: 'Backup dashboard metadata is malformed.',
      }
    }
    const rawMeta = candidate.dashboardMeta
    const rawExp = rawMeta.expenseCategories
    const rawSav = rawMeta.savingsCategories
    const rawMem = rawMeta.members
    const rawExcl = rawMeta.excludedFromLeftoverCategories

    if (rawExp !== undefined && !Array.isArray(rawExp)) {
      return {
        ok: false,
        error: 'Backup dashboard metadata expenseCategories must be a list.',
      }
    }
    if (rawSav !== undefined && !Array.isArray(rawSav)) {
      return {
        ok: false,
        error: 'Backup dashboard metadata savingsCategories must be a list.',
      }
    }
    if (rawMem !== undefined && !Array.isArray(rawMem)) {
      return {
        ok: false,
        error: 'Backup dashboard metadata members must be a list.',
      }
    }
    if (rawExcl !== undefined && !Array.isArray(rawExcl)) {
      return {
        ok: false,
        error:
          'Backup dashboard metadata excludedFromLeftoverCategories must be a list.',
      }
    }

    dashboardMeta = buildBackupDashboardMeta({
      expenseCategories: rawExp as string[] | undefined,
      savingsCategories: rawSav as string[] | undefined,
      members: rawMem as BackupDashboardMember[] | undefined,
      excludedFromLeftoverCategories: rawExcl as string[] | undefined,
    })
  }

  return {
    ok: true,
    payload: createBackupPayload({
      transactions,
      recurringRules,
      categoryLimits,
      appVersion,
      syncedAt: candidate.syncedAt.trim(),
      dashboardMeta,
    }),
  }
}

export type RestoreMode = 'merge' | 'replace'

export interface RestoreBucketCounts {
  total: number
  new: number
  updated: number
  unchanged: number
  removed: number
}

export interface BackupRestorePlan {
  mode: RestoreMode
  counts: {
    transactions: RestoreBucketCounts
    recurringRules: RestoreBucketCounts
    categoryLimits: RestoreBucketCounts
  }
  hasChanges: boolean
  operations: {
    transactionsToUpsert: Transaction[]
    transactionIdsToDelete: string[]
    recurringRulesToUpsert: RecurringRule[]
    recurringRuleIdsToDelete: string[]
    nextCategoryLimits: CategoryLimits
    shouldUpdateCategoryLimits: boolean
  }
}

function transactionsEqual(a: Transaction, b: Transaction): boolean {
  return (
    a.id === b.id &&
    a.type === b.type &&
    roundMoney(a.amount) === roundMoney(b.amount) &&
    a.category === b.category &&
    (a.note ?? '').trim() === (b.note ?? '').trim() &&
    a.date.trim() === b.date.trim() &&
    (a.loggedByName ?? '').trim() === (b.loggedByName ?? '').trim() &&
    (a.loggedByEmail ?? '').trim().toLowerCase() ===
      (b.loggedByEmail ?? '').trim().toLowerCase() &&
    Math.round(a.createdAt) === Math.round(b.createdAt) &&
    (a.recurringRuleId || undefined) === (b.recurringRuleId || undefined) &&
    Boolean(a.isRecurring || a.recurringRuleId) ===
      Boolean(b.isRecurring || b.recurringRuleId)
  )
}

function recurringRulesEqual(a: RecurringRule, b: RecurringRule): boolean {
  const aDay = a.frequency === 'monthly' ? (a.dayOfMonth ?? null) : null
  const bDay = b.frequency === 'monthly' ? (b.dayOfMonth ?? null) : null
  return (
    a.id === b.id &&
    a.type === b.type &&
    roundMoney(a.amount) === roundMoney(b.amount) &&
    a.category === b.category &&
    (a.note ?? '').trim() === (b.note ?? '').trim() &&
    a.frequency === b.frequency &&
    aDay === bDay &&
    a.startDate.trim() === b.startDate.trim() &&
    (a.endDate || null) === (b.endDate || null) &&
    Boolean(a.paused) === Boolean(b.paused) &&
    (a.lastGeneratedDate || null) === (b.lastGeneratedDate || null) &&
    (a.createdByName ?? '').trim() === (b.createdByName ?? '').trim() &&
    (a.createdByEmail ?? '').trim().toLowerCase() ===
      (b.createdByEmail ?? '').trim().toLowerCase() &&
    Math.round(a.createdAt) === Math.round(b.createdAt) &&
    Math.round(a.updatedAt ?? a.createdAt) ===
      Math.round(b.updatedAt ?? b.createdAt)
  )
}

export function planBackupRestore(
  current: {
    transactions: ReadonlyArray<Transaction>
    recurringRules: ReadonlyArray<RecurringRule>
    categoryLimits: CategoryLimits
  },
  incoming: HearthBackupPayload,
  mode: RestoreMode
): BackupRestorePlan {
  // Transactions diff
  const currentTxMap = new Map<string, Transaction>()
  for (const tx of current.transactions) {
    currentTxMap.set(tx.id, tx)
  }
  const incomingTxIds = new Set<string>()
  const transactionsToUpsert: Transaction[] = []
  let txNew = 0
  let txUpdated = 0
  let txUnchanged = 0

  for (const tx of incoming.transactions) {
    incomingTxIds.add(tx.id)
    const existing = currentTxMap.get(tx.id)
    if (!existing) {
      txNew += 1
      transactionsToUpsert.push(tx)
    } else if (!transactionsEqual(existing, tx)) {
      txUpdated += 1
      transactionsToUpsert.push(tx)
    } else {
      txUnchanged += 1
    }
  }

  const transactionIdsToDelete: string[] = []
  if (mode === 'replace') {
    for (const tx of current.transactions) {
      if (!incomingTxIds.has(tx.id)) {
        transactionIdsToDelete.push(tx.id)
      }
    }
  }

  // Recurring rules diff
  const currentRuleMap = new Map<string, RecurringRule>()
  for (const rule of current.recurringRules) {
    currentRuleMap.set(rule.id, rule)
  }
  const incomingRuleIds = new Set<string>()
  const recurringRulesToUpsert: RecurringRule[] = []
  let ruleNew = 0
  let ruleUpdated = 0
  let ruleUnchanged = 0

  for (const rule of incoming.recurringRules) {
    incomingRuleIds.add(rule.id)
    const existing = currentRuleMap.get(rule.id)
    if (!existing) {
      ruleNew += 1
      recurringRulesToUpsert.push(rule)
    } else if (!recurringRulesEqual(existing, rule)) {
      ruleUpdated += 1
      recurringRulesToUpsert.push(rule)
    } else {
      ruleUnchanged += 1
    }
  }

  const recurringRuleIdsToDelete: string[] = []
  if (mode === 'replace') {
    for (const rule of current.recurringRules) {
      if (!incomingRuleIds.has(rule.id)) {
        recurringRuleIdsToDelete.push(rule.id)
      }
    }
  }

  // Category limits diff
  const currentLimits = buildCanonicalCategoryLimits(current.categoryLimits)
  const incomingLimits = buildCanonicalCategoryLimits(incoming.categoryLimits)
  const incomingLimitKeys = Object.keys(incomingLimits) as ExpenseCategory[]
  let limNew = 0
  let limUpdated = 0
  let limUnchanged = 0
  let limRemoved = 0

  for (const key of incomingLimitKeys) {
    const curVal = currentLimits[key]
    const incVal = incomingLimits[key]
    if (curVal === undefined) {
      limNew += 1
    } else if (curVal !== incVal) {
      limUpdated += 1
    } else {
      limUnchanged += 1
    }
  }

  if (mode === 'replace') {
    for (const key of Object.keys(currentLimits) as ExpenseCategory[]) {
      if (incomingLimits[key] === undefined) {
        limRemoved += 1
      }
    }
  }

  const nextCategoryLimits =
    mode === 'replace'
      ? { ...incomingLimits }
      : buildCanonicalCategoryLimits({ ...currentLimits, ...incomingLimits })

  const shouldUpdateCategoryLimits =
    limNew > 0 || limUpdated > 0 || limRemoved > 0

  const hasChanges =
    transactionsToUpsert.length > 0 ||
    transactionIdsToDelete.length > 0 ||
    recurringRulesToUpsert.length > 0 ||
    recurringRuleIdsToDelete.length > 0 ||
    shouldUpdateCategoryLimits

  return {
    mode,
    counts: {
      transactions: {
        total: incoming.transactions.length,
        new: txNew,
        updated: txUpdated,
        unchanged: txUnchanged,
        removed: transactionIdsToDelete.length,
      },
      recurringRules: {
        total: incoming.recurringRules.length,
        new: ruleNew,
        updated: ruleUpdated,
        unchanged: ruleUnchanged,
        removed: recurringRuleIdsToDelete.length,
      },
      categoryLimits: {
        total: incomingLimitKeys.length,
        new: limNew,
        updated: limUpdated,
        unchanged: limUnchanged,
        removed: limRemoved,
      },
    },
    hasChanges,
    operations: {
      transactionsToUpsert,
      transactionIdsToDelete,
      recurringRulesToUpsert,
      recurringRuleIdsToDelete,
      nextCategoryLimits,
      shouldUpdateCategoryLimits,
    },
  }
}

export function shouldRunScheduledBackup(
  settings: Pick<BackupSettings, 'frequency' | 'lastSyncAt'> | null | undefined,
  now: Date | number = Date.now(),
  force = false
): boolean {
  if (force) return true
  if (!settings?.lastSyncAt) return true

  const lastSyncMs = Date.parse(settings.lastSyncAt)
  if (!Number.isFinite(lastSyncMs)) return true

  const nowMs = typeof now === 'number' ? now : now.getTime()
  const frequency: BackupFrequency =
    settings.frequency && VALID_BACKUP_FREQUENCIES.has(settings.frequency)
      ? settings.frequency
      : 'weekly'

  return nowMs - lastSyncMs >= SCHEDULE_THRESHOLDS_MS[frequency]
}

export function formatBackupSyncTime(iso?: string | null): string {
  if (!iso || !isValidIsoTimestamp(iso)) return 'Never'
  const date = new Date(iso)
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
