import {
  Check,
  ChevronDown,
  Pencil,
  Repeat,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { EXPENSE_CATEGORIES } from '../data/categories'
import {
  FAMILY_MEMBER,
  getMemberOptionIdSuffix,
  getMemberPillClasses,
  getMemberTone,
  getShortName,
  isFamilyEmail,
  type HouseholdMember,
} from '../lib/firebase'
import type { CategoryLimits, ExpenseCategory, Transaction } from '../types'
import {
  formatCurrency,
  formatShortDate,
  getMonthKey,
} from '../utils/format'
import {
  computeDonutSegments,
  filterTransactionsByMember,
  normalizeExpenseCategory,
  type SpendingMemberFilter,
} from '../utils/spending'
import { MonthSelector } from './MonthSelector'

interface SpendingTabProps {
  transactions: Transaction[]
  members?: HouseholdMember[]
  selectedMonth: string
  onMonthChange: (monthKey: string) => void
  categoryLimits: CategoryLimits
  onUpdateLimit: (category: ExpenseCategory, limit: number | undefined) => void
  onEdit: (tx: Transaction) => void
}

export function SpendingTab({
  transactions,
  members = [],
  selectedMonth,
  onMonthChange,
  categoryLimits,
  onUpdateLimit,
  onEdit,
}: SpendingTabProps) {
  const [memberFilter, setMemberFilter] = useState<SpendingMemberFilter>('all')
  const [expandedCategory, setExpandedCategory] =
    useState<ExpenseCategory | null>(null)
  const [editingLimitFor, setEditingLimitFor] =
    useState<ExpenseCategory | null>(null)
  const [limitInput, setLimitInput] = useState('')

  const realMembers = members.filter((m) => !isFamilyEmail(m.email))
  const filterOptions: Array<{
    id: SpendingMemberFilter
    label: string
    suffix: string
    dotClass: string | null
  }> = [
    { id: 'all', label: 'All', suffix: 'all', dotClass: null },
    ...realMembers.map((m) => ({
      id: m.email,
      label: m.shortName,
      suffix: getMemberOptionIdSuffix(m.email),
      dotClass: m.tone === 'primary' ? 'bg-indigo-500' : 'bg-teal-400',
    })),
    {
      id: FAMILY_MEMBER.email,
      label: FAMILY_MEMBER.shortName,
      suffix: 'family',
      dotClass: 'bg-amber-500',
    },
  ]

  const activeFilterOption =
    filterOptions.find((opt) => opt.id === memberFilter) ?? filterOptions[0]

  const allMonthExpenses = transactions
    .filter((t) => t.type === 'expense' && getMonthKey(t.date) === selectedMonth)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)

  const monthExpenses = filterTransactionsByMember(
    allMonthExpenses,
    memberFilter
  )

  const totalSpending = monthExpenses.reduce((sum, t) => sum + t.amount, 0)

  const categoryBreakdown = EXPENSE_CATEGORIES.map((meta) => {
    const items = monthExpenses.filter(
      (t) => normalizeExpenseCategory(t.category) === meta.id
    )
    const spent = items.reduce((sum, t) => sum + t.amount, 0)
    const pct = totalSpending > 0 ? (spent / totalSpending) * 100 : 0
    const limit = categoryLimits[meta.id]
    return {
      meta,
      items,
      spent,
      pct,
      limit,
    }
  }).sort((a, b) => b.spent - a.spent)

  const activeSegments = categoryBreakdown.filter((c) => c.spent > 0)

  // Donut SVG math
  const radius = 68
  const strokeWidth = 20
  const circumference = 2 * Math.PI * radius
  const donutSegments = computeDonutSegments(activeSegments, { radius })

  const startEditingLimit = (
    e: React.MouseEvent,
    category: ExpenseCategory,
    currentLimit?: number
  ) => {
    e.stopPropagation()
    setEditingLimitFor(category)
    setLimitInput(currentLimit ? String(currentLimit) : '')
  }

  const saveLimit = (e: React.MouseEvent, category: ExpenseCategory) => {
    e.stopPropagation()
    const val = parseFloat(limitInput)
    if (!limitInput.trim() || Number.isNaN(val) || val <= 0) {
      onUpdateLimit(category, undefined)
    } else {
      onUpdateLimit(category, Math.round(val))
    }
    setEditingLimitFor(null)
    setLimitInput('')
  }

  const expandedData = expandedCategory
    ? categoryBreakdown.find((c) => c.meta.id === expandedCategory)
    : null

  return (
    <div className="animate-tab-enter space-y-4 md:space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="md:w-full md:max-w-sm">
          <MonthSelector monthKey={selectedMonth} onChange={onMonthChange} />
        </div>

        {/* Member Attribution Filter */}
        <div
          id="spending-member-filter"
          role="tablist"
          aria-label="Filter spending by member"
          className="grid rounded-2xl border border-slate-200 bg-slate-100/90 p-1 md:w-96 md:shrink-0 dark:border-slate-700/80 dark:bg-[#1E293B]"
          style={{
            gridTemplateColumns: `repeat(${filterOptions.length}, minmax(0, 1fr))`,
          }}
        >
          {filterOptions.map((opt) => {
            const active = memberFilter === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                id={`spending-member-filter-${opt.suffix}`}
                data-testid="spending-member-filter-option"
                data-filter-value={opt.id}
                role="tab"
                aria-selected={active}
                onClick={() => setMemberFilter(opt.id)}
                className={`flex min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-xs font-semibold transition-all duration-150 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.dotClass && (
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${opt.dotClass}`}
                  />
                )}
                <span className="truncate">{opt.label}</span>
              </button>
            )
          })}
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
                aria-label="Monthly spending breakdown donut chart"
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
                    !expandedCategory || expandedCategory === seg.meta.id

                  return (
                    <circle
                      key={seg.meta.id}
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke={seg.meta.color}
                      strokeWidth={
                        expandedCategory === seg.meta.id
                          ? strokeWidth + 3
                          : strokeWidth
                      }
                      strokeDasharray={`${visibleLength} ${circumference}`}
                      strokeDashoffset={dashOffset}
                      strokeLinecap="butt"
                      opacity={isHighlighted ? 1 : 0.28}
                      data-testid="spending-donut-segment"
                      data-category={seg.meta.id}
                      className="cursor-pointer transition-all duration-300"
                      onClick={() =>
                        setExpandedCategory((prev) =>
                          prev === seg.meta.id ? null : seg.meta.id
                        )
                      }
                    />
                  )
                })}
              </svg>

              {/* Center readout */}
              <div
                id="spending-donut-center"
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center"
              >
                <span className="text-[0.6875rem] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-400">
                  {expandedData ? expandedData.meta.label : 'Total Spent'}
                </span>
                <span className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums md:text-2xl dark:text-slate-50">
                  {formatCurrency(
                    expandedData ? expandedData.spent : totalSpending
                  )}
                </span>
                {expandedData && totalSpending > 0 && (
                  <span className="mt-0.5 text-[0.6875rem] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                    {expandedData.pct.toFixed(1)}% of total
                  </span>
                )}
              </div>
            </div>

            {/* Compact Legend Pills */}
            {activeSegments.length > 0 ? (
              <div className="mt-4 flex flex-wrap justify-center gap-x-3.5 gap-y-2">
                {activeSegments.map((seg) => (
                  <button
                    key={seg.meta.id}
                    type="button"
                    data-testid="spending-legend-pill"
                    data-category={seg.meta.id}
                    onClick={() =>
                      setExpandedCategory((prev) =>
                        prev === seg.meta.id ? null : seg.meta.id
                      )
                    }
                    className={`flex items-center gap-1.5 text-xs transition-opacity cursor-pointer ${
                      expandedCategory && expandedCategory !== seg.meta.id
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
                id="spending-empty-state"
                className="mt-2 text-center text-sm text-slate-500 dark:text-slate-400"
              >
                {memberFilter !== 'all'
                  ? `No expenses logged for ${activeFilterOption.label} this month.`
                  : 'No expenses logged for this month yet.'}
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

          {categoryBreakdown.map(({ meta, items, spent, pct, limit }) => {
            const Icon = meta.icon
            const isExpanded = expandedCategory === meta.id
            const isEditingLimit = editingLimitFor === meta.id
            const isOverLimit = limit !== undefined && spent > limit
            const progressPct = limit
              ? Math.min(100, Math.round((spent / limit) * 100))
              : Math.round(pct)

            return (
              <div
                key={meta.id}
                className="overflow-hidden rounded-[20px] border border-slate-200 bg-white shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]"
              >
                <div
                  role="button"
                  tabIndex={0}
                  id={`spending-cat-${meta.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpandedCategory((prev) =>
                      prev === meta.id ? null : meta.id
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setExpandedCategory((prev) =>
                        prev === meta.id ? null : meta.id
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
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                            {meta.label}
                          </span>
                          <span className="text-xs font-medium text-slate-400 tabular-nums dark:text-slate-500">
                            {pct.toFixed(0)}%
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {items.length}{' '}
                          {items.length === 1 ? 'transaction' : 'transactions'}
                          {limit !== undefined && (
                            <span
                              className={`ml-1.5 tabular-nums ${
                                isOverLimit
                                  ? 'font-semibold text-rose-500'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              · Target {formatCurrency(limit, true)}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`text-[0.9375rem] font-bold tabular-nums ${
                          isOverLimit
                            ? 'text-rose-500'
                            : 'text-slate-900 dark:text-slate-50'
                        }`}
                      >
                        {formatCurrency(spent)}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </div>

                  {/* Progress Bar (Limit-based if set, otherwise share-of-spend) */}
                  <div className="mt-3 flex items-center gap-2.5">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        style={{
                          width: `${spent > 0 ? Math.max(4, progressPct) : 0}%`,
                          backgroundColor: isOverLimit ? '#F43F5E' : meta.color,
                        }}
                        className="h-full rounded-full transition-all duration-500 ease-out"
                      />
                    </div>

                    {!isEditingLimit ? (
                      <button
                        type="button"
                        onClick={(e) => startEditingLimit(e, meta.id, limit)}
                        title="Set monthly target limit"
                        className="flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-medium text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-700/70 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        <span>{limit ? 'Limit' : 'Set limit'}</span>
                      </button>
                    ) : (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1"
                      >
                        <div className="flex items-center rounded-lg border border-indigo-400 bg-white px-2 py-0.5 dark:bg-slate-900">
                          <span className="text-xs text-slate-400">$</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            placeholder="0"
                            value={limitInput}
                            onChange={(e) => setLimitInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                const val = parseFloat(limitInput)
                                onUpdateLimit(
                                  meta.id,
                                  !limitInput.trim() ||
                                    Number.isNaN(val) ||
                                    val <= 0
                                    ? undefined
                                    : Math.round(val)
                                )
                                setEditingLimitFor(null)
                              } else if (e.key === 'Escape') {
                                setEditingLimitFor(null)
                              }
                            }}
                            autoFocus
                            className="w-16 bg-transparent text-xs font-semibold text-slate-900 focus:outline-none tabular-nums dark:text-slate-100"
                          />
                        </div>
                        <button
                          type="button"
                          aria-label="Save limit"
                          onClick={(e) => saveLimit(e, meta.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500 text-white hover:bg-emerald-600 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Cancel"
                          onClick={(e) => {
                            e.stopPropagation()
                            setEditingLimitFor(null)
                          }}
                          className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-200 text-slate-600 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-300 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Expanded Transactions inside this Category */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-slate-700/60 dark:bg-slate-900/35">
                    {items.length === 0 ? (
                      <p className="py-1 text-center text-xs text-slate-400 dark:text-slate-500">
                        No {meta.label.toLowerCase()} expenses this month.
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
                                data-testid="spending-tx-row"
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
                                        data-testid="spending-recurring-entry-icon"
                                        className="h-3 w-3 shrink-0 text-indigo-500/80 dark:text-indigo-400/80"
                                        aria-label="Recurring entry"
                                      />
                                    )}
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-2 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                                    <span>{formatShortDate(tx.date)}</span>
                                    <span
                                      data-testid="spending-member-pill"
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
