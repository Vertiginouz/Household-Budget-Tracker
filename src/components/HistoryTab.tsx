import { Pencil, Repeat, Search, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { getCategoryMeta, isExcludedFromLeftover } from '../data/categories'
import { getMemberTone, getShortName } from '../lib/firebase'
import type { Transaction } from '../types'
import { formatCurrency, formatDateGroupHeader } from '../utils/format'

interface HistoryTabProps {
  transactions: Transaction[]
  onEdit: (tx: Transaction) => void
  onDelete: (id: string) => void
}

type FilterMode = 'all' | 'income' | 'expense' | 'savings'

export function HistoryTab({
  transactions,
  onEdit,
  onDelete,
}: HistoryTabProps) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<FilterMode>('all')

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return transactions
      .filter((tx) => {
        if (filter !== 'all' && tx.type !== filter) return false
        if (!query) return true
        return (
          tx.note.toLowerCase().includes(query) ||
          tx.category.toLowerCase().includes(query) ||
          tx.loggedByName.toLowerCase().includes(query) ||
          tx.loggedByEmail.toLowerCase().includes(query) ||
          String(tx.amount).includes(query)
        )
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  }, [transactions, search, filter])

  // Group chronologically by date
  const grouped = useMemo(() => {
    const map = new Map<string, Transaction[]>()
    for (const tx of filtered) {
      const list = map.get(tx.date) ?? []
      list.push(tx)
      map.set(tx.date, list)
    }
    return Array.from(map.entries())
  }, [filtered])

  // Summary metrics for the active filter/search (shown in md+ side panel)
  const summaryIncome = filtered
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0)
  const summaryExpenses = filtered
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0)
  const summarySavings = filtered
    .filter((t) => t.type === 'savings')
    .reduce((sum, t) => sum + t.amount, 0)
  const summaryLeftoverSavings = filtered
    .filter(
      (t) => t.type === 'savings' && !isExcludedFromLeftover(t.category)
    )
    .reduce((sum, t) => sum + t.amount, 0)
  const summaryLeftover =
    summaryIncome - summaryExpenses - summaryLeftoverSavings

  return (
    <div className="animate-tab-enter space-y-4 md:space-y-5">
      {/* Search + Filter Controls (Side-by-side on md+) */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="history-search-input"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search merchant, category, or person..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs transition-colors focus:border-indigo-500 focus:outline-none dark:border-slate-700/80 dark:bg-[#1E293B] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400"
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter transactions"
          className="grid grid-cols-4 rounded-2xl border border-slate-200 bg-slate-100/90 p-1 md:w-96 md:shrink-0 dark:border-slate-700/80 dark:bg-[#1E293B]"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'income', label: 'Income' },
              { id: 'expense', label: 'Expenses' },
              { id: 'savings', label: 'Savings' },
            ] as { id: FilterMode; label: string }[]
          ).map((tab) => {
            const active = filter === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                id={`history-filter-${tab.id}`}
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`rounded-xl py-2 text-xs font-semibold transition-all duration-150 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Main Content Grid: Chronological Feed + Sticky Filtered Summary on md+ */}
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-12">
        <div className="md:col-span-8">
          {grouped.length === 0 ? (
            <div className="rounded-[20px] border border-slate-200 bg-white px-5 py-10 text-center shadow-2xs dark:border-slate-700/80 dark:bg-[#1E293B]">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                No matching transactions found
              </p>
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                {search || filter !== 'all'
                  ? 'Try clearing your search or switching filters.'
                  : 'Log a new expense or income on the Log tab.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {grouped.map(([dateISO, items]) => (
                <section key={dateISO} className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {formatDateGroupHeader(dateISO)}
                    </h3>
                    <span className="text-[0.6875rem] font-medium text-slate-400 dark:text-slate-500">
                      {items.length} {items.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100 overflow-hidden rounded-[20px] border border-slate-200 bg-white shadow-2xs transition-colors dark:divide-slate-700/60 dark:border-slate-700/80 dark:bg-[#1E293B]">
                    {items.map((tx) => {
                      const meta = getCategoryMeta(tx.category)
                      const Icon = meta.icon
                      const isIncome = tx.type === 'income'
                      const isSavings = tx.type === 'savings'
                      const isRecurring = Boolean(
                        tx.isRecurring ||
                          tx.recurringRuleId ||
                          tx.id.startsWith('recurring_')
                      )

                      return (
                        <div
                          key={tx.id}
                          data-testid="history-tx-row"
                          data-tx-id={tx.id}
                          className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div
                              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.softBg} ${meta.textClass}`}
                            >
                              <Icon className="h-5 w-5" strokeWidth={2} />
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                                  {tx.note || tx.category}
                                </p>
                                {isRecurring && (
                                  <span
                                    data-testid="recurring-entry-icon"
                                    title="Auto-generated recurring entry"
                                    aria-label="Recurring entry"
                                    className="inline-flex shrink-0 items-center text-indigo-500/80 dark:text-indigo-400/80"
                                  >
                                    <Repeat
                                      className="h-3.5 w-3.5"
                                      strokeWidth={2.2}
                                    />
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  {tx.category}
                                </span>
                                <span
                                  data-testid="history-member-pill"
                                  data-member-email={tx.loggedByEmail
                                    .trim()
                                    .toLowerCase()}
                                  data-member-tone={getMemberTone(
                                    tx.loggedByEmail
                                  )}
                                  title={tx.loggedByEmail}
                                  className={`rounded-full px-1.5 py-0.5 text-[0.625rem] font-semibold leading-none ${
                                    getMemberTone(tx.loggedByEmail) ===
                                    'primary'
                                      ? 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                                      : 'bg-teal-500/12 text-teal-600 dark:bg-teal-500/20 dark:text-teal-300'
                                  }`}
                                >
                                  {getShortName(
                                    tx.loggedByName,
                                    tx.loggedByEmail
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={`text-sm font-bold tabular-nums ${
                                isIncome
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : isSavings
                                    ? 'text-violet-600 dark:text-violet-400'
                                    : 'text-slate-900 dark:text-slate-50'
                              }`}
                            >
                              {isIncome ? '+' : ''}
                              {formatCurrency(tx.amount)}
                            </span>

                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                aria-label={`Edit ${tx.note || tx.category}`}
                                onClick={() => onEdit(tx)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-500 dark:hover:bg-slate-700/70 dark:hover:text-indigo-400 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${tx.note || tx.category}`}
                                onClick={() => onDelete(tx.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Filtered Summary Sidebar (md+) */}
        <aside className="hidden rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors md:sticky md:top-20 md:col-span-4 md:block dark:border-slate-700/80 dark:bg-[#1E293B]">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Filtered Summary
          </h2>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            {filtered.length}{' '}
            {filtered.length === 1 ? 'transaction' : 'transactions'} shown
          </p>

          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-slate-900/50">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Income
              </span>
              <span className="text-sm font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                +{formatCurrency(summaryIncome)}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-slate-900/50">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Expenses
              </span>
              <span className="text-sm font-bold text-slate-900 tabular-nums dark:text-slate-50">
                {formatCurrency(summaryExpenses)}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-slate-900/50">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Savings
              </span>
              <span className="text-sm font-bold text-violet-600 tabular-nums dark:text-violet-400">
                {formatCurrency(summarySavings)}
              </span>
            </div>

            <div className="border-t border-slate-100 pt-3 dark:border-slate-700/60">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Leftover
                </span>
                <span
                  className={`text-base font-bold tabular-nums ${
                    summaryLeftover >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {summaryLeftover >= 0 ? '+' : '-'}
                  {formatCurrency(Math.abs(summaryLeftover))}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
