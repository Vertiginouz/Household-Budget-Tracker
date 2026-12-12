import { RefreshCw, Sparkles, X } from 'lucide-react'
import { formatVersion } from '../utils/version'

interface UpdateBannerProps {
  currentVersion: string
  nextVersion?: string
  changelogPreview?: string
  isUpdating: boolean
  onRefresh: () => void
  onDismiss: () => void
}

export function UpdateBanner({
  currentVersion,
  nextVersion,
  changelogPreview,
  isUpdating,
  onRefresh,
  onDismiss,
}: UpdateBannerProps) {
  const headline = nextVersion
    ? `Update ready: ${formatVersion(currentVersion)} → ${formatVersion(nextVersion)}`
    : 'Update ready'

  return (
    <div
      id="update-banner"
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-50 mx-auto max-w-xl px-3 sm:px-4"
    >
      <div className="animate-tab-enter flex items-start justify-between gap-3 rounded-2xl border border-indigo-200/90 bg-white/95 p-3.5 shadow-lg shadow-slate-900/10 backdrop-blur-md dark:border-indigo-500/35 dark:bg-[#1E293B]/95 dark:shadow-black/40">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400">
            <Sparkles className="h-4 w-4" strokeWidth={2.2} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 sm:text-[0.8125rem] dark:text-slate-50">
              {headline}
            </p>
            {changelogPreview && (
              <p className="mt-0.5 line-clamp-2 text-[0.6875rem] leading-snug text-slate-500 first-letter:uppercase dark:text-slate-400">
                {changelogPreview}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            id="update-refresh-btn"
            disabled={isUpdating}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs shadow-indigo-600/20 transition-all hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isUpdating ? 'animate-spin' : ''}`}
              strokeWidth={2.2}
            />
            <span>{isUpdating ? 'Updating…' : 'Refresh Now'}</span>
          </button>

          <button
            type="button"
            id="update-dismiss-btn"
            aria-label="Dismiss update notification"
            onClick={onDismiss}
            className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}
