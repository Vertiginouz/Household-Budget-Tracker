import { ChevronDown, RefreshCw, Sparkles, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  CHANGELOG_ENTRIES,
  compareVersions,
  formatVersion,
  type VersionManifest,
} from '../utils/version'

interface WhatsNewModalProps {
  currentVersion: string
  currentChangelog: string
  currentReleasedAt: string
  justUpdated: boolean
  remoteUpdate: VersionManifest | null
  updateAvailable: boolean
  isUpdating: boolean
  onRefresh: () => void
  onClose: () => void
}

function formatReleaseDate(dateISO: string): string {
  if (!dateISO) return ''
  const [y, m, d] = dateISO.split('-').map(Number)
  if (!y || !m || !d) return dateISO
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function WhatsNewModal({
  currentVersion,
  currentChangelog,
  currentReleasedAt,
  justUpdated,
  remoteUpdate,
  updateAvailable,
  isUpdating,
  onRefresh,
  onClose,
}: WhatsNewModalProps) {
  const [showPastVersions, setShowPastVersions] = useState(false)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const currentEntry = CHANGELOG_ENTRIES.find(
    (entry) => compareVersions(entry.version, currentVersion) === 0
  )
  const currentItems =
    currentEntry && currentEntry.items.length > 0
      ? currentEntry.items
      : currentChangelog
        ? [currentChangelog]
        : []
  const displayDate = currentEntry?.date || currentReleasedAt

  const pastEntries = CHANGELOG_ENTRIES.filter(
    (entry) => compareVersions(entry.version, currentVersion) < 0
  )

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="whats-new-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[22px] border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-[#1E293B]"
      >
        {/* Header */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400">
              <Sparkles className="h-4.5 w-4.5" strokeWidth={2.2} />
            </div>
            <div>
              <h2
                id="whats-new-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-50"
              >
                {justUpdated
                  ? `Updated to ${formatVersion(currentVersion)}`
                  : "What's New"}
              </h2>
              <p className="text-[0.6875rem] font-medium text-slate-400 dark:text-slate-500">
                Running {formatVersion(currentVersion)}
                {displayDate ? ` · ${formatReleaseDate(displayDate)}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5">
          {/* Pending Update Callout inside Modal */}
          {updateAvailable && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-500/35 dark:bg-indigo-500/12">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                  {remoteUpdate
                    ? `Update ready: ${formatVersion(currentVersion)} → ${formatVersion(remoteUpdate.version)}`
                    : 'A newer version is ready'}
                </p>
                {remoteUpdate?.changelog && (
                  <p className="mt-0.5 line-clamp-2 text-[0.6875rem] text-indigo-700/80 first-letter:uppercase dark:text-indigo-300/80">
                    {remoteUpdate.changelog}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={isUpdating}
                onClick={onRefresh}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isUpdating ? 'animate-spin' : ''}`}
                />
                <span>{isUpdating ? 'Updating…' : 'Refresh Now'}</span>
              </button>
            </div>
          )}

          {/* Current Version Notes */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-slate-700/70 dark:bg-slate-900/45">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center rounded-full bg-indigo-500/12 px-2.5 py-0.5 text-xs font-semibold text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
                {formatVersion(currentVersion)}
              </span>
              {displayDate && (
                <span className="text-[0.6875rem] font-medium text-slate-400 dark:text-slate-500">
                  {formatReleaseDate(displayDate)}
                </span>
              )}
            </div>

            {currentItems.length > 0 ? (
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                {currentItems.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500 dark:bg-indigo-400" />
                    <span className="leading-relaxed first-letter:uppercase">
                      {item}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                You are running the latest version of Hearth.
              </p>
            )}
          </div>

          {/* Past Versions (from CHANGELOG.md) */}
          {pastEntries.length > 0 && (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70">
              <button
                type="button"
                id="whats-new-past-toggle"
                aria-expanded={showPastVersions}
                onClick={() => setShowPastVersions((prev) => !prev)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 cursor-pointer"
              >
                <span>View past versions ({pastEntries.length})</span>
                <ChevronDown
                  className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                    showPastVersions ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showPastVersions && (
                <div className="max-h-56 space-y-3 overflow-y-auto border-t border-slate-100 px-4 py-3 dark:border-slate-700/60">
                  {pastEntries.map((entry) => (
                    <div key={entry.version} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {formatVersion(entry.version)}
                        </span>
                        {entry.date && (
                          <span className="text-[0.6875rem] text-slate-400 dark:text-slate-500">
                            {formatReleaseDate(entry.date)}
                          </span>
                        )}
                      </div>
                      <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {entry.items.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" />
                            <span className="leading-relaxed first-letter:uppercase">
                              {item}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            id="whats-new-close-btn"
            onClick={onClose}
            className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  )
}
