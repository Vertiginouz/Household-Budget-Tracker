import { ChevronDown, Landmark, Pencil, Repeat } from 'lucide-react'
import { useState } from 'react'
import {
  getCategoryMeta,
  isExcludedFromLeftover,
  SAVINGS_CATEGORIES,
  SAVINGS_META,
} from '../data/categories'
import {
  getMemberPillClasses,
  getMemberTone,
  getShortName,
} from '../lib/firebase'
import type { Transaction } from '../types'
import { formatCurrency, formatShortDate } from '../utils/format'
import {
  computeSavingsBreakdown,
  computeSavingsDonutSegments,
  DEFAULT_INCLUDE_PRETAX_RETIREMENT,
  type SavingsBreakdownCategory,
} from '../utils/savings'
import { MonthSelector } from './MonthSelector'

interface SavingsTabProps {
  transactions: Transaction[]
  selectedMonth: string
  onMonthChange: (monthKey: string) => void
  onEdit: (tx: Transaction) => void
}

const SAVINGS_META_MAP = new Map(
  [...SAVINGS_CATEGORIES, SAVINGS_META].map((m) => [m.id, m])
)

export function SavingsTab({
  transactions,
  selectedMonth,
  onMonthChange,
  onEdit,
}: SavingsTabProps) {
  const [includePreTax, setIncludePreTax] = useState<boolean>(
    DEFAULT_INCLUDE_PRETAX_RETIREMENT
  )
  const [expandedCategory, setExpandedCategory] =
    useState<SavingsBreakdownCategory | null>(null)

  const { totalSaved, preTaxTotal, categories, activeSegments } =
    computeSavingsBreakdown(transactions, selectedMonth, includePreTax)

  const categoryBreakdown = categories.map((entry) => ({
    ...entry,
    meta: SAVINGS_META_MAP.get(entry.category) ?? getCategoryMeta(entry.category),
  }))

  const activeWithMeta = activeSegments.map((entry) => ({
    ...entry,
    meta: SAVINGS_META_MAP.get(entry.category) ?? getCategoryMeta(entry.category),
  }))

  // Clear selection if Pre-tax retirement was selected and toggled off
  const effectiveExpandedCategory =
    !includePreTax &&
    expandedCategory &&
    isExcludedFromLeftover(expandedCategory)
      ? null
      : expandedCategory

  // Donut SVG math
  const radius = 68
  const strokeWidth = 20
  const circumference = 2 * Math.PI * radius
  const donutSegments = computeSavingsDonutSegments(activeWithMeta, { radius })

  const expandedData = effectiveExpandedCategory
    ? categoryBreakdown.find((c) => c.category === effectiveExpandedCategory)
    : null

  const handleTogglePreTax = () => {
    setIncludePreTax((prev) => {
      const next = !prev
      if (
        !next &&
        expandedCategory &&
        isExcludedFromLeftover(expandedCategory)
      ) {
        setExpandedCategory(null)
      }
      return next
    })
  }

  return (
    <div className="animate-tab-enter space-y-4 md:space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="md:w-full md:max-w-sm">
          <MonthSelector monthKey={selectedMonth} onChange={onMonthChange} />
        </div>

        {/* Toggle: Include or Exclude Pre-tax Retirement */}
        <div
          id="savings-pretax-toggle-row"
          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                includePreTax
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Landmark className="h-3.5 w-3.5" strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <label
                htmlFor="savings-pretax-toggle"
                className="block cursor-pointer text-xs font-semibold leading-tight text-slate-700 dark:text-slate-200"
              >
                Include Pre-tax Retirement
              </label>
              <p className="mt-0.5 text-[0.6875rem] leading-snug text-slate-400 tabular-nums dark:text-slate-500">
                {preTaxTotal > 0
                  ? includePreTax
                    ? `Including ${formatCurrency(preTaxTotal)} pre-tax`
                    : `Excluding ${formatCurrency(preTaxTotal)} pre-tax`
                  : '401(k) & pre-tax contributions'}
              </p>
            </div>
          </div>

          <button
            type="button"
            id="savings-pretax-toggle"
            data-testid="savings-pretax-toggle"
            role="switch"
            aria-checked={includePreTax}
            aria-label="Include Pre-tax Retirement"
            onClick={handleTogglePreTax}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ${
              includePreTax
                ? 'bg-amber-500'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform duration-200 ${
                includePreTax ? 'translate-x-5.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-12 md:gap-5">
        {/* Donut Chart Card (Sticky Left Column on md+) */}
        <section className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors md:sticky md:top-20 md:col-span-5 dark:border-slate-700/80 dark:bg-[#1E293B]">
          <div className="flex flex-col items-center">
            <div className="relative flex h-48 w-48 items-center justify-center md:h-56 md:w-56">
              <svg
                viewBox="0 0 180 180"
                className="h-full w-full -rotate-90"
                role="img"
                aria-label="Monthly savings breakdown donut chart"
              >
                {/* Background ring */}
                <circle
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={strokeWidth}
                  className="text-slate-100 dark:text-slate-800"
                />

                {/* Category segments */}
                {donutSegments.map(({ seg, visibleLength, dashOffset }) => {
                  const isHighlighted =
                    !effectiveExpandedCategory ||
                    effectiveExpandedCategory === seg.category

                  return (
                    <circle
                      key={seg.category}
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke={seg.meta.color}
                      strokeWidth={
                        effectiveExpandedCategory === seg.category
                          ? strokeWidth + 3
                          : strokeWidth
                      }
                      strokeDasharray={`${visibleLength} ${circumference}`}
                      strokeDashoffset={dashOffset}
                      strokeLinecap="butt"
                      opacity={isHighlighted ? 1 : 0.28}
                      data-testid="savings-donut-segment"
                      data-category={seg.category}
                      className="cursor-pointer transition-all duration-300"
                      onClick={() =>
                        setExpandedCategory((prev) =>
                          prev === seg.category ? null : seg.category
                        )
                      }
                    />
                  )
                })}
              </svg>

              {/* Center readout */}
              <div
                id="savings-donut-center"
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center"
              >
                <span className="text-[0.6875rem] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-400">
                  {expandedData ? expandedData.meta.label : 'Total Saved'}
                </span>
                <span className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums md:text-2xl dark:text-slate-50">
                  {formatCurrency(
                    expandedData ? expandedData.saved : totalSaved
                  )}
                </span>
                {expandedData && totalSaved > 0 && (
                  <span className="mt-0.5 text-[0.6875rem] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                    {expandedData.pct.toFixed(1)}% of total
                  </span>
                )}
              </div>
            </div>

            {/* Compact Legend Pills */}
            {activeWithMeta.length > 0 ? (
              <div className="mt-4 flex flex-wrap justify-center gap-x-3.5 gap-y-2">
                {activeWithMeta.map((seg) => (
                  <button
                    key={seg.category}
                    type="button"
                    data-testid="savings-legend-pill"
                    data-category={seg.category}
                    onClick={() =>
                      setExpandedCategory((prev) =>
                        prev === seg.category ? null : seg.category
                      )
                    }
                    className={`flex items-center gap-1.5 text-xs transition-opacity cursor-pointer ${
                      effectiveExpandedCategory &&
                      effectiveExpandedCategory !== seg.category
                        ? 'opacity-45'
                        : 'opacity-100'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: seg.meta.color }}
                    />
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      {seg.meta.label}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p
                id="savings-empty-state"
                className="mt-2 text-center text-sm text-slate-500 dark:text-slate-400"
              >
                {preTaxTotal > 0 && !includePreTax
                  ? 'Only pre-tax retirement savings logged this month.'
                  : 'No savings logged for this month yet.'}
              </p>
            )}
          </div>
        </section>

        {/* Ranked Category Breakdown List (Right Column on md+) */}
        <section className="space-y-2.5 md:col-span-7">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Categories
            </h2>
            <span className="text-[0.6875rem] font-medium text-slate-400 dark:text-slate-500">
              Tap a category to inspect
            </span>
          </div>

          {categoryBreakdown.map(({ category, meta, items, saved, pct, isPreTax }) => {
            const Icon = meta.icon
            const isExpanded = effectiveExpandedCategory === category
            const progressPct = Math.round(pct)
            const slug = category.toLowerCase().replace(/[^a-z0-9]+/g, '-')

            return (
              <div
                key={category}
                className="overflow-hidden rounded-[20px] border border-slate-200 bg-white shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]"
              >
                <div
                  role="button"
                  tabIndex={0}
                  id={`savings-cat-${slug}`}
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpandedCategory((prev) =>
                      prev === category ? null : category
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setExpandedCategory((prev) =>
                        prev === category ? null : category
                      )
                    }
                  }}
                  className="w-full p-4 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.softBg} ${meta.textClass}`}
                      >
                        <Icon className="h-5 w-5" strokeWidth={2} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                            {meta.label}
                          </span>
                          {isPreTax && (
                            <span
                              data-testid="savings-pretax-badge"
                              className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[0.625rem] font-semibold leading-none text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-300"
                            >
                              Pre-tax
                            </span>
                          )}
                          <span className="text-xs font-medium text-slate-400 tabular-nums dark:text-slate-500">
                            {pct.toFixed(0)}%
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {items.length}{' '}
                          {items.length === 1 ? 'transaction' : 'transactions'}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-[0.9375rem] font-bold text-slate-900 tabular-nums dark:text-slate-50">
                        {formatCurrency(saved)}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </div>

                  {/* Share Progress Bar */}
                  <div className="mt-3 flex items-center gap-2.5">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        style={{
                          width: `${saved > 0 ? Math.max(4, progressPct) : 0}%`,
                          backgroundColor: meta.color,
                        }}
                        className="h-full rounded-full transition-all duration-500 ease-out"
                      />
                    </div>
                  </div>
                </div>

                {/* Expanded Transactions inside this Category */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-slate-700/60 dark:bg-slate-900/35">
                    {items.length === 0 ? (
                      <p className="py-1 text-center text-xs text-slate-400 dark:text-slate-500">
                        No {meta.label.toLowerCase()} savings this month.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-200/70 dark:divide-slate-800">
                        {items.map((tx) => {
                          const isRecurring = Boolean(
                            tx.isRecurring ||
                              tx.recurringRuleId ||
                              tx.id.startsWith('recurring_')
                          )
                          return (
                            <li key={tx.id} className="py-1 first:pt-0 last:pb-0">
                              <button
                                type="button"
                                data-testid="savings-tx-row"
                                data-tx-id={tx.id}
                                aria-label={`Edit ${tx.note || meta.label}`}
                                onClick={() => onEdit(tx)}
                                className="group flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-slate-100/80 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:hover:bg-slate-800/60 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="truncate text-[0.8125rem] font-medium text-slate-800 dark:text-slate-100">
                                      {tx.note || meta.label}
                                    </p>
                                    {isRecurring && (
                                      <Repeat
                                        data-testid="savings-recurring-entry-icon"
                                        className="h-3 w-3 shrink-0 text-indigo-500/80 dark:text-indigo-400/80"
                                        aria-label="Recurring entry"
                                      />
                                    )}
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-2 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                                    <span>{formatShortDate(tx.date)}</span>
                                    <span
                                      data-testid="savings-member-pill"
                                      data-member-email={tx.loggedByEmail
                                        .trim()
                                        .toLowerCase()}
                                      data-member-tone={getMemberTone(
                                        tx.loggedByEmail
                                      )}
                                      className={`rounded-full px-1.5 py-0.25 text-[0.625rem] font-semibold ${getMemberPillClasses(
                                        getMemberTone(tx.loggedByEmail)
                                      )}`}
                                    >
                                      {getShortName(
                                        tx.loggedByName,
                                        tx.loggedByEmail
                                      )}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span className="text-[0.8125rem] font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                    {formatCurrency(tx.amount)}
                                  </span>
                                  <Pencil
                                    aria-hidden="true"
                                    className="h-3.5 w-3.5 text-slate-400 transition-colors group-hover:text-indigo-600 dark:text-slate-500 dark:group-hover:text-indigo-400"
                                  />
                                </div>
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </section>
      </div>
    </div>
  )
}
