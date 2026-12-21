import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  formatMonthLabel,
  getCurrentMonthKey,
  shiftMonthKey,
} from '../utils/format'

interface MonthSelectorProps {
  monthKey: string
  onChange: (nextMonthKey: string) => void
}

export function MonthSelector({ monthKey, onChange }: MonthSelectorProps) {
  const isCurrentMonth = monthKey === getCurrentMonthKey()

  return (
    <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-2 py-1.5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]">
      <button
        type="button"
        id="month-prev-btn"
        aria-label="Previous month"
        onClick={() => onChange(shiftMonthKey(monthKey, -1))}
        className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white cursor-pointer"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <div className="flex items-center gap-2">
        <span
          id="month-label"
          className="text-[0.9375rem] font-semibold tracking-tight text-slate-900 dark:text-slate-50"
        >
          {formatMonthLabel(monthKey)}
        </span>
        {!isCurrentMonth && (
          <button
            type="button"
            onClick={() => onChange(getCurrentMonthKey())}
            className="rounded-full bg-indigo-500/12 px-2 py-0.5 text-[0.6875rem] font-semibold text-indigo-600 transition-colors hover:bg-indigo-500/20 dark:bg-indigo-500/20 dark:text-indigo-300 cursor-pointer"
          >
            Today
          </button>
        )}
      </div>

      <button
        type="button"
        id="month-next-btn"
        aria-label="Next month"
        onClick={() => onChange(shiftMonthKey(monthKey, 1))}
        className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white cursor-pointer"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  )
}
