import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Coins,
  PiggyBank,
  Users,
} from 'lucide-react'
import {
  EXPENSE_CATEGORIES,
  isExcludedFromLeftover,
  SAVINGS_CATEGORIES,
  SAVINGS_META,
} from '../data/categories'
import { resolveHouseholdMembers } from '../utils/members'
import type {
  HouseholdUser,
  RecurringRule,
  TabId,
  Transaction,
} from '../types'
import { formatCurrency, getMonthKey } from '../utils/format'
import { computeOverviewLeftover } from '../utils/overview'
import { normalizeExpenseCategory } from '../utils/spending'
import { MonthSelector } from './MonthSelector'

interface OverviewTabProps {
  user: HouseholdUser
  transactions: Transaction[]
  recurringRules: RecurringRule[]
  selectedMonth: string
  onMonthChange: (monthKey: string) => void
  includeSavingsInLeftover: boolean
  onIncludeSavingsInLeftoverChange: (include: boolean) => void
  onNavigate: (tab: TabId) => void
}

export function OverviewTab({
  user,
  transactions,
  recurringRules,
  selectedMonth,
  onMonthChange,
  includeSavingsInLeftover,
  onIncludeSavingsInLeftoverChange,
  onNavigate,
}: OverviewTabProps) {
  const monthTx = transactions.filter(
    (t) => getMonthKey(t.date) === selectedMonth
  )

  const {
    totalIncome,
    totalExpenses,
    totalSavings,
    preTaxSavings: excludedSavings,
    nonPreTaxSavings: leftoverSavings,
    leftover,
    leftoverRate,
    isPositive,
  } = computeOverviewLeftover(monthTx, includeSavingsInLeftover)

  // Comparison bar heights (relative to max of all 4 buckets)
  const maxVal = Math.max(
    totalIncome,
    totalExpenses,
    totalSavings,
    Math.abs(leftover),
    1
  )
  const incomeBarPct = Math.max(
    totalIncome > 0 ? 8 : 0,
    Math.round((totalIncome / maxVal) * 100)
  )
  const expensesBarPct = Math.max(
    totalExpenses > 0 ? 8 : 0,
    Math.round((totalExpenses / maxVal) * 100)
  )
  const savingsBarPct = Math.max(
    totalSavings > 0 ? 8 : 0,
    Math.round((totalSavings / maxVal) * 100)
  )
  const leftoverBarPct = Math.max(
    leftover !== 0 ? 8 : 0,
    Math.round((Math.abs(leftover) / maxVal) * 100)
  )

  // Per-category segments for Expenses & Savings stacked bars (largest at bottom)
  const expenseSegments = EXPENSE_CATEGORIES.map((meta) => ({
    meta,
    amount: monthTx
      .filter(
        (t) =>
          t.type === 'expense' &&
          normalizeExpenseCategory(t.category) === meta.id
      )
      .reduce((sum, t) => sum + t.amount, 0),
  }))
    .filter((s) => s.amount > 0)
    .sort((a, b) => b.amount - a.amount)

  const allSavingsMetas = [...SAVINGS_CATEGORIES, SAVINGS_META]
  const savingsSegments = allSavingsMetas
    .map((meta) => ({
      meta,
      excluded: isExcludedFromLeftover(meta.id),
      amount: monthTx
        .filter((t) => t.type === 'savings' && t.category === meta.id)
        .reduce((sum, t) => sum + t.amount, 0),
    }))
    .filter((s) => s.amount > 0)
    .sort((a, b) => b.amount - a.amount)

  const preTaxSavingsSegments = savingsSegments.filter((s) => s.excluded)
  const normalSavingsSegments = savingsSegments.filter((s) => !s.excluded)

  // Resolve real display names for the two household members
  const [member1, member2] = resolveHouseholdMembers(
    user,
    transactions,
    recurringRules
  )
  const member1Email = member1.email
  const member2Email = member2.email
  const member1Name = member1.shortName
  const member2Name = member2.shortName

  const m1Income = monthTx
    .filter(
      (t) =>
        t.type === 'income' &&
        t.loggedByEmail.trim().toLowerCase() === member1Email
    )
    .reduce((sum, t) => sum + t.amount, 0)
  const m2Income = monthTx
    .filter(
      (t) =>
        t.type === 'income' &&
        t.loggedByEmail.trim().toLowerCase() === member2Email
    )
    .reduce((sum, t) => sum + t.amount, 0)

  const m1Expenses = monthTx
    .filter(
      (t) =>
        t.type === 'expense' &&
        t.loggedByEmail.trim().toLowerCase() === member1Email
    )
    .reduce((sum, t) => sum + t.amount, 0)
  const m2Expenses = monthTx
    .filter(
      (t) =>
        t.type === 'expense' &&
        t.loggedByEmail.trim().toLowerCase() === member2Email
    )
    .reduce((sum, t) => sum + t.amount, 0)

  const m1Savings = monthTx
    .filter(
      (t) =>
        t.type === 'savings' &&
        t.loggedByEmail.trim().toLowerCase() === member1Email
    )
    .reduce((sum, t) => sum + t.amount, 0)
  const m2Savings = monthTx
    .filter(
      (t) =>
        t.type === 'savings' &&
        t.loggedByEmail.trim().toLowerCase() === member2Email
    )
    .reduce((sum, t) => sum + t.amount, 0)

  const m1IncomePct =
    totalIncome > 0 ? Math.round((m1Income / totalIncome) * 100) : 50
  const m2IncomePct = totalIncome > 0 ? 100 - m1IncomePct : 50

  const m1ExpensePct =
    totalExpenses > 0 ? Math.round((m1Expenses / totalExpenses) * 100) : 50
  const m2ExpensePct = totalExpenses > 0 ? 100 - m1ExpensePct : 50

  const m1SavingsPct =
    totalSavings > 0 ? Math.round((m1Savings / totalSavings) * 100) : 50
  const m2SavingsPct = totalSavings > 0 ? 100 - m1SavingsPct : 50

  // Top 3 spending categories preview for wider screens
  const topCategories = EXPENSE_CATEGORIES.map((meta) => {
    const spent = monthTx
      .filter(
        (t) =>
          t.type === 'expense' &&
          normalizeExpenseCategory(t.category) === meta.id
      )
      .reduce((sum, t) => sum + t.amount, 0)
    return {
      meta,
      spent,
      pct: totalExpenses > 0 ? (spent / totalExpenses) * 100 : 0,
    }
  })
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 3)

  return (
    <div className="animate-tab-enter space-y-4 md:space-y-5">
      <div className="md:max-w-sm">
        <MonthSelector monthKey={selectedMonth} onChange={onMonthChange} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-12 md:gap-5">
        {/* 4-Bucket Hero Card: Income, Expenses, Savings, Leftover */}
        <section className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors md:col-span-7 dark:border-slate-700/80 dark:bg-[#1E293B]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Leftover
              </p>
              <p
                id="overview-leftover-hero"
                className={`mt-1 text-3xl font-bold tracking-tight tabular-nums ${
                  isPositive ? 'text-emerald-500' : 'text-rose-500'
                }`}
              >
                {isPositive ? '+' : '-'}
                {formatCurrency(Math.abs(leftover))}
              </p>
              <p
                id="overview-leftover-formula"
                className="mt-0.5 text-[0.6875rem] text-slate-400 dark:text-slate-500"
              >
                {includeSavingsInLeftover
                  ? excludedSavings > 0
                    ? `Income − Expenses − Savings (excl. ${formatCurrency(excludedSavings)} pre-tax)`
                    : 'Income − Expenses − Savings'
                  : 'Income − Expenses (Savings excluded)'}
              </p>
            </div>
            {totalIncome > 0 && (
              <span
                id="overview-leftover-rate"
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                  isPositive
                    ? 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                    : 'bg-rose-500/12 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                }`}
              >
                {isPositive
                  ? `${leftoverRate}% left`
                  : `${Math.abs(leftoverRate)}% over`}
              </span>
            )}
          </div>

          {/* Toggle: Include or Exclude Savings Bucket in Leftover */}
          <div
            id="overview-savings-toggle-row"
            className="mt-3.5 flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/90 px-3.5 py-2.5 dark:border-slate-700/60 dark:bg-slate-900/45"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                  includeSavingsInLeftover
                    ? 'bg-violet-500/15 text-violet-500 dark:text-violet-400'
                    : 'bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <PiggyBank className="h-3.5 w-3.5" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <label
                  htmlFor="overview-include-savings-toggle"
                  className="block cursor-pointer text-xs font-semibold leading-tight text-slate-700 dark:text-slate-200"
                >
                  Include Savings in Leftover
                </label>
                <p className="mt-0.5 text-[0.6875rem] leading-snug text-slate-400 dark:text-slate-500">
                  Pre-tax retirement is always excluded
                </p>
              </div>
            </div>

            <button
              type="button"
              id="overview-include-savings-toggle"
              role="switch"
              aria-checked={includeSavingsInLeftover}
              aria-label="Include Savings in Leftover"
              onClick={() =>
                onIncludeSavingsInLeftoverChange(!includeSavingsInLeftover)
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ${
                includeSavingsInLeftover
                  ? 'bg-violet-500'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform duration-200 ${
                  includeSavingsInLeftover ? 'translate-x-5.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* 4 Buckets Grid: Income, Expenses, Savings, Leftover */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
            <div
              id="bucket-income"
              className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50/90 p-3 sm:p-3.5 dark:border-slate-700/60 dark:bg-slate-900/45"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                  <ArrowDownLeft className="h-3.5 w-3.5" strokeWidth={2.4} />
                </span>
                <span className="truncate">Income</span>
              </div>
              <p className="mt-2 truncate text-base font-bold tracking-tight text-emerald-600 tabular-nums sm:text-lg dark:text-emerald-400">
                {formatCurrency(totalIncome)}
              </p>
            </div>

            <button
              type="button"
              id="bucket-expenses"
              aria-label={`View Expenses breakdown (${formatCurrency(totalExpenses)})`}
              onClick={() => onNavigate('spending')}
              className="group min-w-0 cursor-pointer rounded-2xl border border-slate-100 bg-slate-50/90 p-3 text-left transition-all hover:border-indigo-300/80 hover:bg-indigo-50/40 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 sm:p-3.5 dark:border-slate-700/60 dark:bg-slate-900/45 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-500/10"
            >
              <div className="flex items-center justify-between gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-500 dark:text-indigo-400">
                    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.4} />
                  </span>
                  <span className="truncate">Expenses</span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-500 dark:text-slate-500 dark:group-hover:text-indigo-400"
                />
              </div>
              <p className="mt-2 truncate text-base font-bold tracking-tight text-slate-900 tabular-nums sm:text-lg dark:text-slate-50">
                {formatCurrency(totalExpenses)}
              </p>
            </button>

            <button
              type="button"
              id="bucket-savings"
              aria-label={`View Savings breakdown (${formatCurrency(totalSavings)})`}
              onClick={() => onNavigate('savings')}
              className="group min-w-0 cursor-pointer rounded-2xl border border-slate-100 bg-slate-50/90 p-3 text-left transition-all hover:border-violet-300/80 hover:bg-violet-50/40 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 sm:p-3.5 dark:border-slate-700/60 dark:bg-slate-900/45 dark:hover:border-violet-500/50 dark:hover:bg-violet-500/10"
            >
              <div className="flex items-center justify-between gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-violet-500 dark:text-violet-400">
                    <PiggyBank className="h-3.5 w-3.5" strokeWidth={2.2} />
                  </span>
                  <span className="truncate">Savings</span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-violet-500 dark:text-slate-500 dark:group-hover:text-violet-400"
                />
              </div>
              {excludedSavings > 0 ? (
                <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
                  <span className="text-base font-bold tracking-tight text-violet-600 sm:text-lg dark:text-violet-400">
                    {formatCurrency(leftoverSavings)}
                  </span>
                  <span
                    title="Pre-tax retirement (excluded from Leftover)"
                    className="text-xs font-semibold text-violet-600/55 dark:text-violet-400/55"
                  >
                    + {formatCurrency(excludedSavings)} pre-tax
                  </span>
                </div>
              ) : (
                <p className="mt-2 truncate text-base font-bold tracking-tight text-violet-600 tabular-nums sm:text-lg dark:text-violet-400">
                  {formatCurrency(totalSavings)}
                </p>
              )}
              {!includeSavingsInLeftover && (
                <p
                  id="bucket-savings-excluded-note"
                  className="mt-1 text-[0.625rem] font-medium text-slate-400 dark:text-slate-500"
                >
                  Excluded from Leftover
                </p>
              )}
            </button>

            <div
              id="bucket-leftover"
              className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50/90 p-3 sm:p-3.5 dark:border-slate-700/60 dark:bg-slate-900/45"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                    isPositive
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-rose-500/15 text-rose-500'
                  }`}
                >
                  <Coins className="h-3.5 w-3.5" strokeWidth={2.2} />
                </span>
                <span className="truncate">Leftover</span>
              </div>
              <p
                className={`mt-2 truncate text-base font-bold tracking-tight tabular-nums sm:text-lg ${
                  isPositive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {isPositive ? '+' : '-'}
                {formatCurrency(Math.abs(leftover))}
              </p>
            </div>
          </div>

          {/* 4-Bucket Side-by-Side Comparison Bar Chart */}
          <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-700/60">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Monthly Buckets
              </span>
              <span className="text-[0.6875rem] font-medium text-slate-400 dark:text-slate-500">
                {monthTx.length} {monthTx.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="grid grid-cols-4 items-end gap-2 px-0.5 pt-2 sm:gap-5 sm:px-3">
              {/* Income Bar */}
              <div className="flex min-w-0 flex-col items-center">
                <span className="mb-2 max-w-full truncate text-[0.6875rem] font-semibold text-emerald-600 tabular-nums sm:text-xs dark:text-emerald-400">
                  {formatCurrency(totalIncome, true)}
                </span>
                <div className="flex h-36 w-full max-w-[84px] items-end rounded-2xl bg-slate-100/90 p-1.5 md:h-44 dark:bg-slate-900/60">
                  <div
                    style={{ height: `${incomeBarPct}%` }}
                    className="w-full rounded-xl bg-emerald-500 transition-all duration-500 ease-out"
                  />
                </div>
                <span className="mt-2.5 max-w-full truncate text-[0.6875rem] font-medium text-slate-600 sm:text-xs dark:text-slate-300">
                  Income
                </span>
              </div>

              {/* Expenses Bar (segmented by expense category) */}
              <button
                type="button"
                id="overview-bar-expenses"
                aria-label={`View Expenses breakdown (${formatCurrency(totalExpenses)})`}
                onClick={() => onNavigate('spending')}
                className="group flex min-w-0 cursor-pointer flex-col items-center rounded-2xl p-1 -m-1 transition-all hover:bg-indigo-50/60 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:hover:bg-indigo-500/10"
              >
                <span className="mb-2 max-w-full truncate text-[0.6875rem] font-semibold text-slate-700 tabular-nums sm:text-xs dark:text-slate-200">
                  {formatCurrency(totalExpenses, true)}
                </span>
                <div className="flex h-36 w-full max-w-[84px] items-end rounded-2xl bg-slate-100/90 p-1.5 ring-1 ring-transparent transition-all group-hover:ring-indigo-300/80 md:h-44 dark:bg-slate-900/60 dark:group-hover:ring-indigo-500/50">
                  {totalExpenses > 0 && (
                    <div
                      id="expenses-bar-segmented"
                      style={{ height: `${expensesBarPct}%` }}
                      className="flex w-full flex-col-reverse gap-px overflow-hidden rounded-xl transition-all duration-500 ease-out"
                    >
                      {expenseSegments.map((seg) => (
                        <div
                          key={seg.meta.id}
                          title={`${seg.meta.label}: ${formatCurrency(seg.amount)}`}
                          style={{
                            flexGrow: seg.amount,
                            backgroundColor: seg.meta.color,
                          }}
                          className="min-h-[4px] w-full basis-0 transition-all duration-500 ease-out"
                        />
                      ))}
                    </div>
                  )}
                </div>
                <span className="mt-2.5 max-w-full truncate text-[0.6875rem] font-medium text-slate-600 transition-colors group-hover:text-indigo-600 sm:text-xs dark:text-slate-300 dark:group-hover:text-indigo-400">
                  Expenses
                </span>
              </button>

              {/* Savings Bar (segmented by savings category; pre-tax retirement transparent on top) */}
              <button
                type="button"
                id="overview-bar-savings"
                aria-label={`View Savings breakdown (${formatCurrency(totalSavings)})`}
                onClick={() => onNavigate('savings')}
                className="group flex min-w-0 cursor-pointer flex-col items-center rounded-2xl p-1 -m-1 transition-all hover:bg-violet-50/60 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 dark:hover:bg-violet-500/10"
              >
                {excludedSavings > 0 ? (
                  <span className="mb-2 flex max-w-full flex-wrap items-baseline justify-center gap-x-1 text-center text-[0.6875rem] font-semibold tabular-nums sm:text-xs">
                    <span className="text-violet-600 dark:text-violet-400">
                      {formatCurrency(leftoverSavings, true)}
                    </span>
                    <span
                      title="Pre-tax retirement (excluded from Leftover)"
                      className="text-[0.625rem] text-violet-600/55 sm:text-[0.6875rem] dark:text-violet-400/55"
                    >
                      +{formatCurrency(excludedSavings, true)}
                    </span>
                  </span>
                ) : (
                  <span className="mb-2 max-w-full truncate text-[0.6875rem] font-semibold text-violet-600 tabular-nums sm:text-xs dark:text-violet-400">
                    {formatCurrency(totalSavings, true)}
                  </span>
                )}
                <div className="flex h-36 w-full max-w-[84px] items-end rounded-2xl bg-slate-100/90 p-1.5 ring-1 ring-transparent transition-all group-hover:ring-violet-300/80 md:h-44 dark:bg-slate-900/60 dark:group-hover:ring-violet-500/50">
                  {totalSavings > 0 && (
                    <div
                      id="savings-bar-segmented"
                      style={{ height: `${savingsBarPct}%` }}
                      className="flex w-full flex-col transition-all duration-500 ease-out"
                    >
                      {preTaxSavingsSegments.map((seg, idx) => (
                        <div
                          key={seg.meta.id}
                          id="savings-bar-pretax"
                          title={`${seg.meta.label}: ${formatCurrency(seg.amount)} (excluded from Leftover)`}
                          style={{
                            flexGrow: seg.amount,
                            backgroundColor: `${seg.meta.color}2E`,
                            borderColor: `${seg.meta.color}BF`,
                          }}
                          className={`min-h-[6px] w-full basis-0 border border-dashed transition-all duration-500 ease-out ${
                            idx === 0 && normalSavingsSegments.length > 0
                              ? 'rounded-t-xl border-b-0'
                              : idx === 0 &&
                                  preTaxSavingsSegments.length === 1
                                ? 'rounded-xl'
                                : ''
                          }`}
                        />
                      ))}
                      {normalSavingsSegments.length > 0 && (
                        <div
                          id="savings-bar-normal"
                          style={{ flexGrow: leftoverSavings }}
                          className={`flex min-h-[6px] w-full basis-0 flex-col-reverse gap-px overflow-hidden transition-all duration-500 ease-out ${
                            preTaxSavingsSegments.length > 0
                              ? 'rounded-b-xl'
                              : 'rounded-xl'
                          } ${includeSavingsInLeftover ? '' : 'opacity-50'}`}
                        >
                          {normalSavingsSegments.map((seg) => (
                            <div
                              key={seg.meta.id}
                              title={`${seg.meta.label}: ${formatCurrency(seg.amount)}${
                                includeSavingsInLeftover
                                  ? ''
                                  : ' (excluded from Leftover)'
                              }`}
                              style={{
                                flexGrow: seg.amount,
                                backgroundColor: seg.meta.color,
                              }}
                              className="min-h-[4px] w-full basis-0 transition-all duration-500 ease-out"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <span className="mt-2.5 max-w-full truncate text-[0.6875rem] font-medium text-slate-600 transition-colors group-hover:text-violet-600 sm:text-xs dark:text-slate-300 dark:group-hover:text-violet-400">
                  Savings
                </span>
              </button>

              {/* Leftover Bar */}
              <div className="flex min-w-0 flex-col items-center">
                <span
                  className={`mb-2 max-w-full truncate text-[0.6875rem] font-semibold tabular-nums sm:text-xs ${
                    isPositive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-500'
                  }`}
                >
                  {!isPositive && '-'}
                  {formatCurrency(Math.abs(leftover), true)}
                </span>
                <div className="flex h-36 w-full max-w-[84px] items-end rounded-2xl bg-slate-100/90 p-1.5 md:h-44 dark:bg-slate-900/60">
                  <div
                    style={{ height: `${leftoverBarPct}%` }}
                    className={`w-full rounded-xl transition-all duration-500 ease-out ${
                      isPositive
                        ? 'bg-teal-500 dark:bg-teal-400'
                        : 'bg-rose-500'
                    }`}
                  />
                </div>
                <span className="mt-2.5 max-w-full truncate text-[0.6875rem] font-medium text-slate-600 sm:text-xs dark:text-slate-300">
                  Leftover
                </span>
              </div>
            </div>

            {/* Category Breakdown Legend for Expenses & Savings Bars */}
            {(expenseSegments.length > 0 || savingsSegments.length > 0) && (
              <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3.5 dark:border-slate-700/60">
                {expenseSegments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.6875rem]">
                    <span className="font-semibold text-slate-500 dark:text-slate-400">
                      Expenses:
                    </span>
                    {expenseSegments.map((seg) => (
                      <span
                        key={seg.meta.id}
                        className="flex items-center gap-1.5 text-slate-600 tabular-nums dark:text-slate-300"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{ backgroundColor: seg.meta.color }}
                        />
                        <span>
                          {seg.meta.label}{' '}
                          <span className="text-slate-400 dark:text-slate-500">
                            {formatCurrency(seg.amount, true)}
                          </span>
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                {savingsSegments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.6875rem]">
                    <span className="font-semibold text-slate-500 dark:text-slate-400">
                      Savings:
                    </span>
                    {savingsSegments.map((seg) => (
                      <span
                        key={seg.meta.id}
                        className="flex items-center gap-1.5 text-slate-600 tabular-nums dark:text-slate-300"
                      >
                        {seg.excluded ? (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-xs border border-dashed"
                            style={{
                              backgroundColor: `${seg.meta.color}2E`,
                              borderColor: `${seg.meta.color}BF`,
                            }}
                          />
                        ) : (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-xs"
                            style={{ backgroundColor: seg.meta.color }}
                          />
                        )}
                        <span>
                          {seg.meta.label}{' '}
                          <span className="text-slate-400 dark:text-slate-500">
                            {formatCurrency(seg.amount, true)}
                          </span>
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {excludedSavings > 0 && (
              <div
                id="savings-pretax-note"
                className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 dark:border-amber-400/20 dark:bg-amber-400/8"
              >
                <p className="text-[0.6875rem] leading-relaxed text-slate-500 dark:text-slate-400">
                  The transparent pre-tax retirement segment never factors into
                  Leftover since it is pre-tax money already taken out of your
                  take-home paycheck.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Household Split + Top Spending Preview */}
        <div className="space-y-4 md:col-span-5">
          {/* Household Split Card */}
          <section
            id="overview-household-split"
            className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400">
                  <Users className="h-4 w-4" />
                </span>
                <h2 className="text-[0.9375rem] font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                  Household Split
                </h2>
              </div>
              <div className="flex items-center gap-3 text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-indigo-500" />
                  {member1Name}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-teal-400" />
                  {member2Name}
                </span>
              </div>
            </div>

            <div className="space-y-5">
              {/* Income Split */}
              <div id="split-income">
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Income Logged
                  </span>
                  <span className="font-medium text-slate-400 tabular-nums dark:text-slate-500">
                    {formatCurrency(totalIncome)}
                  </span>
                </div>

                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {totalIncome > 0 ? (
                    <>
                      <div
                        style={{ width: `${m1IncomePct}%` }}
                        className="h-full bg-indigo-500 transition-all duration-500"
                      />
                      <div
                        style={{ width: `${m2IncomePct}%` }}
                        className="h-full bg-teal-400 transition-all duration-500"
                      />
                    </>
                  ) : null}
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs tabular-nums">
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {member1Name}:{' '}
                    </span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(m1Income)}
                    </span>
                    {totalIncome > 0 && (
                      <span className="ml-1 text-slate-400">
                        ({m1IncomePct}%)
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {member2Name}:{' '}
                    </span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(m2Income)}
                    </span>
                    {totalIncome > 0 && (
                      <span className="ml-1 text-slate-400">
                        ({m2IncomePct}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-700/60" />

              {/* Expenses Split */}
              <div id="split-expenses">
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Expenses Logged
                  </span>
                  <span className="font-medium text-slate-400 tabular-nums dark:text-slate-500">
                    {formatCurrency(totalExpenses)}
                  </span>
                </div>

                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {totalExpenses > 0 ? (
                    <>
                      <div
                        style={{ width: `${m1ExpensePct}%` }}
                        className="h-full bg-indigo-500 transition-all duration-500"
                      />
                      <div
                        style={{ width: `${m2ExpensePct}%` }}
                        className="h-full bg-teal-400 transition-all duration-500"
                      />
                    </>
                  ) : null}
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs tabular-nums">
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {member1Name}:{' '}
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {formatCurrency(m1Expenses)}
                    </span>
                    {totalExpenses > 0 && (
                      <span className="ml-1 text-slate-400">
                        ({m1ExpensePct}%)
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {member2Name}:{' '}
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {formatCurrency(m2Expenses)}
                    </span>
                    {totalExpenses > 0 && (
                      <span className="ml-1 text-slate-400">
                        ({m2ExpensePct}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-700/60" />

              {/* Savings Split */}
              <div id="split-savings">
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Savings Logged
                  </span>
                  <span className="font-medium text-slate-400 tabular-nums dark:text-slate-500">
                    {formatCurrency(totalSavings)}
                  </span>
                </div>

                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {totalSavings > 0 ? (
                    <>
                      <div
                        style={{ width: `${m1SavingsPct}%` }}
                        className="h-full bg-indigo-500 transition-all duration-500"
                      />
                      <div
                        style={{ width: `${m2SavingsPct}%` }}
                        className="h-full bg-teal-400 transition-all duration-500"
                      />
                    </>
                  ) : null}
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs tabular-nums">
                  <div>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {member1Name}:{' '}
                    </span>
                    <span className="font-semibold text-violet-600 dark:text-violet-400">
                      {formatCurrency(m1Savings)}
                    </span>
                    {totalSavings > 0 && (
                      <span className="ml-1 text-slate-400">
                        ({m1SavingsPct}%)
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {member2Name}:{' '}
                    </span>
                    <span className="font-semibold text-violet-600 dark:text-violet-400">
                      {formatCurrency(m2Savings)}
                    </span>
                    {totalSavings > 0 && (
                      <span className="ml-1 text-slate-400">
                        ({m2SavingsPct}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Top Categories Quick Card (visible on md+ to balance column heights) */}
          {topCategories.length > 0 && (
            <section className="hidden rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors md:block dark:border-slate-700/80 dark:bg-[#1E293B]">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Top Spending Categories
              </h2>
              <div className="space-y-3">
                {topCategories.map(({ meta, spent, pct }) => {
                  const Icon = meta.icon
                  return (
                    <div key={meta.id} className="flex items-center gap-3">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.softBg} ${meta.textClass}`}
                      >
                        <Icon className="h-4 w-4" strokeWidth={2} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                            {meta.label}
                          </span>
                          <span className="font-bold text-slate-900 tabular-nums dark:text-slate-50">
                            {formatCurrency(spent)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            style={{
                              width: `${Math.max(5, Math.round(pct))}%`,
                              backgroundColor: meta.color,
                            }}
                            className="h-full rounded-full"
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
