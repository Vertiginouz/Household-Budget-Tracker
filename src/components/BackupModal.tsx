import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  Settings2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type {
  BackupFrequency,
  BackupSettings,
  BackupSyncCounts,
  CategoryLimits,
  HearthBackupPayload,
  RecurringRule,
  Transaction,
} from '../types'
import {
  BACKUP_FREQUENCY_OPTIONS,
  buildBackupDashboardMeta,
  createBackupPayload,
  formatBackupSyncTime,
  parseAndValidateBackupPayload,
  planBackupRestore,
  validateAppsScriptUrl,
  type BackupRestorePlan,
  type RestoreBucketCounts,
  type RestoreMode,
} from '../utils/backup'
import {
  FAMILY_MEMBER_EMAIL,
  FAMILY_MEMBER_NAME,
  type HouseholdMember,
} from '../utils/members'

interface BackupModalProps {
  transactions: Transaction[]
  recurringRules: RecurringRule[]
  categoryLimits: CategoryLimits
  members: HouseholdMember[]
  backupSettings: BackupSettings
  appVersion: string
  onSaveSettings: (patch: Partial<BackupSettings>) => Promise<void>
  onApplyRestore: (plan: BackupRestorePlan) => Promise<void>
  onClose: () => void
}

function isSafeSheetUrl(url?: string | null): url is string {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

function parseJsonResponse(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}

function DiffCountRow({
  label,
  counts,
  mode,
  testId,
}: {
  label: string
  counts: RestoreBucketCounts
  mode: RestoreMode
  testId: string
}) {
  return (
    <div
      data-testid={testId}
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs dark:border-slate-700/70 dark:bg-slate-800/70"
    >
      <div className="min-w-0 font-semibold text-slate-800 dark:text-slate-100">
        {label}{' '}
        <span className="font-normal text-slate-400 tabular-nums dark:text-slate-500">
          ({counts.total})
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[0.6875rem] font-semibold tabular-nums">
        <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
          {counts.new} new
        </span>
        <span className="rounded-full bg-indigo-500/12 px-2 py-0.5 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
          {counts.updated} updated
        </span>
        <span className="rounded-full bg-slate-500/12 px-2 py-0.5 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
          {counts.unchanged} unchanged
        </span>
        {mode === 'replace' && counts.removed > 0 && (
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
            {counts.removed} removed
          </span>
        )}
      </div>
    </div>
  )
}

export function BackupModal({
  transactions,
  recurringRules,
  categoryLimits,
  members,
  backupSettings,
  appVersion,
  onSaveSettings,
  onApplyRestore,
  onClose,
}: BackupModalProps) {
  const isConnected = useMemo(() => {
    const urlCheck = validateAppsScriptUrl(backupSettings.webhookUrl ?? '')
    return urlCheck.valid && Boolean(backupSettings.webhookSecret?.trim())
  }, [backupSettings.webhookUrl, backupSettings.webhookSecret])

  const [connectionOpen, setConnectionOpen] = useState<boolean>(!isConnected)
  const [urlInput, setUrlInput] = useState<string>(
    backupSettings.webhookUrl ?? ''
  )
  const [secretInput, setSecretInput] = useState<string>(
    backupSettings.webhookSecret ?? ''
  )
  const [showSecret, setShowSecret] = useState<boolean>(false)
  const [connectionError, setConnectionError] = useState<string | null>(null)
  const [connectionSaved, setConnectionSaved] = useState<boolean>(false)
  const [isSavingConnection, setIsSavingConnection] = useState<boolean>(false)

  const [isSyncing, setIsSyncing] = useState<boolean>(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [syncSuccessMessage, setSyncSuccessMessage] = useState<string | null>(
    null
  )

  const [isFetchingRestore, setIsFetchingRestore] = useState<boolean>(false)
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [incomingPayload, setIncomingPayload] =
    useState<HearthBackupPayload | null>(null)
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge')
  const [isApplyingRestore, setIsApplyingRestore] = useState<boolean>(false)
  const [restoreSuccessMessage, setRestoreSuccessMessage] = useState<
    string | null
  >(null)

  useEffect(() => {
    setUrlInput(backupSettings.webhookUrl ?? '')
    setSecretInput(backupSettings.webhookSecret ?? '')
  }, [backupSettings.webhookUrl, backupSettings.webhookSecret])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const restorePlan = useMemo(() => {
    if (!incomingPayload) return null
    return planBackupRestore(
      { transactions, recurringRules, categoryLimits },
      incomingPayload,
      restoreMode
    )
  }, [incomingPayload, transactions, recurringRules, categoryLimits, restoreMode])

  const handleSaveConnection = async (e: FormEvent) => {
    e.preventDefault()
    setConnectionError(null)
    setConnectionSaved(false)

    const urlCheck = validateAppsScriptUrl(urlInput)
    if (!urlCheck.valid) {
      setConnectionError(urlCheck.error)
      return
    }
    const trimmedSecret = secretInput.trim()
    if (!trimmedSecret) {
      setConnectionError('Please enter your shared backup sync secret.')
      return
    }

    setIsSavingConnection(true)
    try {
      await onSaveSettings({
        webhookUrl: urlCheck.normalizedUrl,
        webhookSecret: trimmedSecret,
      })
      setUrlInput(urlCheck.normalizedUrl)
      setSecretInput(trimmedSecret)
      setConnectionSaved(true)
      setConnectionOpen(false)
      setSyncError(null)
    } catch (err) {
      setConnectionError(
        err instanceof Error
          ? err.message
          : 'Could not save connection settings.'
      )
    } finally {
      setIsSavingConnection(false)
    }
  }

  const handleFrequencyChange = async (frequency: BackupFrequency) => {
    await onSaveSettings({ frequency })
  }

  const handleSyncNow = async () => {
    setSyncError(null)
    setSyncSuccessMessage(null)

    const urlCheck = validateAppsScriptUrl(backupSettings.webhookUrl ?? '')
    const secret = backupSettings.webhookSecret?.trim() ?? ''
    if (!urlCheck.valid || !secret) {
      setConnectionOpen(true)
      setSyncError(
        'Connect your Google Apps Script Web App URL and secret first.'
      )
      return
    }

    setIsSyncing(true)
    const syncedAt = new Date().toISOString()
    const dashboardMeta = buildBackupDashboardMeta({
      members: [
        ...members.map((m) => ({ name: m.shortName, email: m.email })),
        { name: FAMILY_MEMBER_NAME, email: FAMILY_MEMBER_EMAIL },
      ],
    })
    const payload = createBackupPayload({
      transactions,
      recurringRules,
      categoryLimits,
      appVersion,
      syncedAt,
      dashboardMeta,
    })

    try {
      const response = await fetch(urlCheck.normalizedUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        redirect: 'follow',
        body: JSON.stringify({
          action: 'sync',
          source: 'manual',
          secret,
          payload,
        }),
      })

      const text = await response.text()
      const data = parseJsonResponse(text)
      if (!response.ok || !data || data.ok !== true) {
        const msg =
          data && typeof data.error === 'string' && data.error.trim()
            ? data.error.trim()
            : `Sync failed (HTTP ${response.status}). Check your Apps Script deployment and secret.`
        throw new Error(msg)
      }

      const countsFromServer = data.counts
      const nextCounts: BackupSyncCounts =
        countsFromServer &&
        typeof countsFromServer === 'object' &&
        !Array.isArray(countsFromServer)
          ? {
              transactions:
                Number(
                  (countsFromServer as Record<string, unknown>).transactions
                ) || payload.transactions.length,
              recurringRules:
                Number(
                  (countsFromServer as Record<string, unknown>).recurringRules
                ) || payload.recurringRules.length,
              categoryLimits:
                Number(
                  (countsFromServer as Record<string, unknown>).categoryLimits
                ) || Object.keys(payload.categoryLimits).length,
            }
          : {
              transactions: payload.transactions.length,
              recurringRules: payload.recurringRules.length,
              categoryLimits: Object.keys(payload.categoryLimits).length,
            }

      const resolvedSyncedAt =
        typeof data.syncedAt === 'string' && data.syncedAt.trim()
          ? data.syncedAt.trim()
          : syncedAt
      const resolvedSheetUrl =
        typeof data.sheetUrl === 'string' && isSafeSheetUrl(data.sheetUrl)
          ? data.sheetUrl.trim()
          : (backupSettings.sheetUrl ?? null)

      await onSaveSettings({
        lastSyncAt: resolvedSyncedAt,
        lastSyncSource: 'manual',
        lastSyncStatus: 'success',
        lastSyncError: null,
        lastSyncCounts: nextCounts,
        sheetUrl: resolvedSheetUrl,
      })

      setSyncSuccessMessage(
        `Synced ${pluralize(nextCounts.transactions, 'entry', 'entries')} and ${pluralize(nextCounts.recurringRules, 'recurring rule', 'recurring rules')} to Hearth Ledger.`
      )
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to reach your Google Sheets backup webhook.'
      setSyncError(msg)
      try {
        await onSaveSettings({
          lastSyncStatus: 'error',
          lastSyncError: msg,
        })
      } catch {
        // Keep the inline error visible even if saving metadata fails
      }
    } finally {
      setIsSyncing(false)
    }
  }

  const handleFetchRestore = async () => {
    setRestoreError(null)
    setRestoreSuccessMessage(null)
    setIncomingPayload(null)

    const urlCheck = validateAppsScriptUrl(backupSettings.webhookUrl ?? '')
    const secret = backupSettings.webhookSecret?.trim() ?? ''
    if (!urlCheck.valid || !secret) {
      setConnectionOpen(true)
      setRestoreError(
        'Connect your Google Apps Script Web App URL and secret first.'
      )
      return
    }

    setIsFetchingRestore(true)
    try {
      const response = await fetch(urlCheck.normalizedUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        redirect: 'follow',
        body: JSON.stringify({
          action: 'restore',
          secret,
        }),
      })

      const text = await response.text()
      const data = parseJsonResponse(text)
      if (!response.ok || !data || data.ok !== true) {
        const msg =
          data && typeof data.error === 'string' && data.error.trim()
            ? data.error.trim()
            : `Restore failed (HTTP ${response.status}). Check your Apps Script deployment and secret.`
        throw new Error(msg)
      }

      const validated = parseAndValidateBackupPayload(data.payload)
      if (!validated.ok) {
        throw new Error(validated.error)
      }

      setRestoreMode('merge')
      setIncomingPayload(validated.payload)
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'Unable to load backup data from Google Sheets.'
      )
    } finally {
      setIsFetchingRestore(false)
    }
  }

  const handleConfirmRestore = async () => {
    if (!restorePlan) return
    setRestoreError(null)
    setIsApplyingRestore(true)
    try {
      await onApplyRestore(restorePlan)
      const txSummary = pluralize(
        restorePlan.counts.transactions.new +
          restorePlan.counts.transactions.updated,
        'entry',
        'entries'
      )
      const removedSuffix =
        restoreMode === 'replace' && restorePlan.counts.transactions.removed > 0
          ? ` (${restorePlan.counts.transactions.removed} removed)`
          : ''
      setRestoreSuccessMessage(
        restoreMode === 'replace'
          ? `Full restore complete — updated ${txSummary}${removedSuffix} from Google Sheets.`
          : `Merge restore complete — synced ${txSummary} from Google Sheets without deleting existing entries.`
      )
      setIncomingPayload(null)
    } catch (err) {
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'Restore could not be applied. Please try again.'
      )
    } finally {
      setIsApplyingRestore(false)
    }
  }

  const lastSyncCounts = backupSettings.lastSyncCounts
  const safeSheetUrl = isSafeSheetUrl(backupSettings.sheetUrl)
    ? backupSettings.sheetUrl
    : null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[24px] border border-slate-200 bg-white p-5 pb-7 shadow-xl sm:rounded-[22px] sm:pb-5 dark:border-slate-700 dark:bg-[#1E293B]"
      >
        {/* Mobile drawer drag handle */}
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-600" />

        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
              <FileSpreadsheet className="h-4.5 w-4.5" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <h2
                id="backup-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-50"
              >
                Google Sheets Backup
              </h2>
              <p className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                Live Hearth Ledger sheet, Dashboard & one-click restore
              </p>
            </div>
          </div>

          <button
            type="button"
            id="backup-modal-close-btn"
            aria-label="Close modal"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          {/* 1. Connection Panel */}
          <section className="rounded-2xl border border-slate-200/80 bg-slate-50/75 dark:border-slate-700/70 dark:bg-slate-900/40">
            <button
              type="button"
              id="backup-connection-toggle"
              aria-expanded={connectionOpen}
              onClick={() => {
                setConnectionOpen((prev) => !prev)
                setConnectionSaved(false)
              }}
              className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Settings2 className="h-4 w-4 shrink-0 text-slate-400" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Sheet Connection
                  </p>
                  <p
                    id="backup-connection-status"
                    className={`truncate text-[0.6875rem] font-medium ${
                      isConnected
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {isConnected
                      ? 'Connected'
                      : 'Not connected yet — see docs/GOOGLE_SHEETS_BACKUP_SETUP.md'}
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                  connectionOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {connectionOpen && (
              <form
                onSubmit={handleSaveConnection}
                className="space-y-3 border-t border-slate-200/80 px-4 py-3.5 dark:border-slate-700/60"
              >
                <div className="space-y-1">
                  <label
                    htmlFor="backup-webhook-url-input"
                    className="block text-[0.6875rem] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Google Apps Script Web App URL
                  </label>
                  <input
                    id="backup-webhook-url-input"
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    placeholder="https://script.google.com/macros/s/.../exec"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-50 dark:placeholder:text-slate-500"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="backup-webhook-secret-input"
                    className="block text-[0.6875rem] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Shared Sync Secret
                  </label>
                  <div className="relative">
                    <input
                      id="backup-webhook-secret-input"
                      type={showSecret ? 'text' : 'password'}
                      autoComplete="off"
                      placeholder="Matches BACKUP_WEBHOOK_SECRET in Apps Script"
                      value={secretInput}
                      onChange={(e) => setSecretInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-10 pl-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-50 dark:placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                      onClick={() => setShowSecret((prev) => !prev)}
                      className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showSecret ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {connectionError && (
                  <p
                    id="backup-connection-error"
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[0.6875rem] font-medium text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300"
                  >
                    {connectionError}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2">
                  <p className="text-[0.625rem] text-slate-500 dark:text-slate-400">
                    Stored in shared household settings
                  </p>
                  <button
                    type="submit"
                    id="backup-save-connection-btn"
                    disabled={isSavingConnection}
                    className="inline-flex shrink-0 items-center justify-center rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white cursor-pointer"
                  >
                    {isSavingConnection ? 'Saving…' : 'Save Connection'}
                  </button>
                </div>
              </form>
            )}

            {connectionSaved && !connectionOpen && (
              <div className="border-t border-slate-200/80 px-4 py-2 text-[0.6875rem] font-medium text-emerald-600 dark:border-slate-700/60 dark:text-emerald-400">
                Connection settings saved.
              </div>
            )}
          </section>

          {/* 2. Manual Sync & Status Section */}
          <section className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/75 p-4 dark:border-slate-700/70 dark:bg-slate-900/40">
            <button
              type="button"
              id="backup-sync-now-btn"
              disabled={isSyncing || !isConnected}
              onClick={() => {
                void handleSyncNow()
              }}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-indigo-500 dark:hover:bg-indigo-400 cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
              />
              <span>{isSyncing ? 'Syncing to Sheets…' : 'Sync to Sheets'}</span>
            </button>

            {syncError && (
              <div
                id="backup-sync-error"
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{syncError}</span>
              </div>
            )}

            {syncSuccessMessage && (
              <div
                id="backup-sync-success"
                role="status"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/12 dark:text-emerald-300"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{syncSuccessMessage}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-slate-500 dark:text-slate-400">
              <p id="backup-last-sync-meta" className="tabular-nums">
                {backupSettings.lastSyncAt
                  ? `Synced ${formatBackupSyncTime(backupSettings.lastSyncAt)}${
                      lastSyncCounts
                        ? ` · ${pluralize(lastSyncCounts.transactions, 'entry', 'entries')} · ${pluralize(lastSyncCounts.recurringRules, 'recurring rule', 'recurring rules')}`
                        : ''
                    }`
                  : 'No backups synced yet'}
              </p>

              {safeSheetUrl && (
                <a
                  id="backup-open-sheet-link"
                  href={safeSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-indigo-600 transition-colors hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  <span>Open Google Sheet</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {backupSettings.lastSyncStatus === 'error' &&
              backupSettings.lastSyncError &&
              !syncError && (
                <p className="text-[0.6875rem] text-rose-600 dark:text-rose-400">
                  Last sync error: {backupSettings.lastSyncError}
                </p>
              )}
          </section>

          {/* 3. Automatic Schedule Section */}
          <section className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/75 p-4 dark:border-slate-700/70 dark:bg-slate-900/40">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Automatic Sync Schedule
              </p>
              <span className="text-[0.625rem] font-medium text-slate-400 dark:text-slate-500">
                Runs via GitHub Actions
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Automatic backup schedule"
              className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
            >
              {BACKUP_FREQUENCY_OPTIONS.map((opt) => {
                const active = backupSettings.frequency === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    id={`backup-freq-${opt.id}`}
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      void handleFrequencyChange(opt.id)
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-indigo-500 bg-indigo-500/12 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </section>

          {/* 4. One-Click Restore from Google Sheet */}
          <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/75 p-4 dark:border-slate-700/70 dark:bg-slate-900/40">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Restore from Google Sheet
              </p>
              <p className="text-[0.6875rem] leading-relaxed text-slate-500 dark:text-slate-400">
                Need an older snapshot? In Google Sheets open{' '}
                <strong className="font-semibold text-slate-700 dark:text-slate-300">
                  File → Version history
                </strong>
                , restore the revision you want, then click below to preview and
                sync it back into Hearth.
              </p>
            </div>

            {!incomingPayload && (
              <button
                type="button"
                id="backup-restore-fetch-btn"
                disabled={isFetchingRestore || !isConnected}
                onClick={() => {
                  void handleFetchRestore()
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-55 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200 cursor-pointer"
              >
                <RotateCcw
                  className={`h-3.5 w-3.5 ${isFetchingRestore ? 'animate-spin' : ''}`}
                />
                <span>
                  {isFetchingRestore
                    ? 'Loading Sheet snapshot…'
                    : 'Restore from Sheet'}
                </span>
              </button>
            )}

            {restoreError && (
              <div
                id="backup-restore-error"
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{restoreError}</span>
              </div>
            )}

            {restoreSuccessMessage && (
              <div
                id="backup-restore-success"
                role="status"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/12 dark:text-emerald-300"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{restoreSuccessMessage}</span>
              </div>
            )}

            {incomingPayload && restorePlan && (
              <div
                id="backup-restore-preview"
                className="space-y-3 rounded-xl border border-indigo-200/90 bg-indigo-50/55 p-3 dark:border-indigo-500/35 dark:bg-indigo-500/10"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <p className="text-xs font-semibold text-indigo-950 dark:text-indigo-100">
                    Restore Preview
                  </p>
                  <span className="text-[0.6875rem] font-medium text-indigo-700 tabular-nums dark:text-indigo-300">
                    Snapshot {formatBackupSyncTime(incomingPayload.syncedAt)}
                  </span>
                </div>

                {/* Mode toggle */}
                <div
                  role="radiogroup"
                  aria-label="Restore mode"
                  className="grid grid-cols-1 gap-1.5 sm:grid-cols-2"
                >
                  <button
                    type="button"
                    id="backup-restore-mode-merge"
                    role="radio"
                    aria-checked={restoreMode === 'merge'}
                    onClick={() => setRestoreMode('merge')}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                      restoreMode === 'merge'
                        ? 'border-indigo-500 bg-white text-indigo-700 shadow-xs dark:border-indigo-400 dark:bg-slate-800 dark:text-indigo-200'
                        : 'border-transparent bg-white/50 text-slate-600 hover:bg-white dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div>Merge (Recommended)</div>
                    <div className="mt-0.5 text-[0.625rem] font-normal text-slate-500 dark:text-slate-400">
                      Upserts by ID without deleting newer entries
                    </div>
                  </button>

                  <button
                    type="button"
                    id="backup-restore-mode-replace"
                    role="radio"
                    aria-checked={restoreMode === 'replace'}
                    onClick={() => setRestoreMode('replace')}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                      restoreMode === 'replace'
                        ? 'border-amber-500 bg-white text-amber-800 shadow-xs dark:border-amber-400 dark:bg-slate-800 dark:text-amber-200'
                        : 'border-transparent bg-white/50 text-slate-600 hover:bg-white dark:bg-slate-800/50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div>Full Replace</div>
                    <div className="mt-0.5 text-[0.625rem] font-normal text-slate-500 dark:text-slate-400">
                      Matches the Google Sheet snapshot exactly
                    </div>
                  </button>
                </div>

                {restoreMode === 'replace' && (
                  <div
                    id="backup-restore-replace-warning"
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[0.6875rem] font-medium text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Any transactions, recurring rules, or category limits not
                      present in the Google Sheet will be removed from Hearth.
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <DiffCountRow
                    label="Transactions"
                    counts={restorePlan.counts.transactions}
                    mode={restoreMode}
                    testId="restore-preview-transactions"
                  />
                  <DiffCountRow
                    label="Recurring Rules"
                    counts={restorePlan.counts.recurringRules}
                    mode={restoreMode}
                    testId="restore-preview-rules"
                  />
                  <DiffCountRow
                    label="Category Limits"
                    counts={restorePlan.counts.categoryLimits}
                    mode={restoreMode}
                    testId="restore-preview-limits"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    id="backup-restore-cancel-btn"
                    disabled={isApplyingRestore}
                    onClick={() => {
                      setIncomingPayload(null)
                      setRestoreError(null)
                    }}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    id="backup-restore-confirm-btn"
                    disabled={isApplyingRestore}
                    onClick={() => {
                      void handleConfirmRestore()
                    }}
                    className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-60 cursor-pointer ${
                      restoreMode === 'replace'
                        ? 'bg-amber-600 hover:bg-amber-700 dark:bg-amber-500 dark:hover:bg-amber-400'
                        : 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400'
                    }`}
                  >
                    {isApplyingRestore ? 'Restoring…' : 'Confirm Restore'}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
