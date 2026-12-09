import {
  ArrowRight,
  Calendar,
  Check,
  FileText,
  Repeat,
  UserCheck,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  EXPENSE_CATEGORIES,
  getCategoryMeta,
  INCOME_SOURCES,
  isExcludedFromLeftover,
  SAVINGS_CATEGORIES,
} from '../data/categories'
import { getMemberTone, getShortName } from '../lib/firebase'
import type {
  CategoryOrSource,
  ExpenseCategory,
  HouseholdUser,
  IncomeSource,
  RecurringFrequency,
  RecurringRule,
  SavingsCategory,
  TabId,
  Transaction,
  TransactionType,
} from '../types'
import {
  formatCurrency,
  formatMonthLabel,
  formatShortDate,
  getCurrentMonthKey,
  getMonthKey,
  getTodayISO,
} from '../utils/format'
import {
  formatDayOrdinal,
  isValidISODate,
  parseISODate,
} from '../utils/recurring'

interface LogTabProps {
  user: HouseholdUser
  transactions: Transaction[]
  recurringCount: number
  initialRecurring?: boolean
  onAddTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>) => void
  onAddRecurringRule: (
    rule: Omit<
      RecurringRule,
      'id' | 'createdAt' | 'paused' | 'lastGeneratedDate'
    >
  ) => { generatedCount: number; nextDueDate: string | null }
  onNavigate: (tab: TabId) => void
}

const FREQUENCY_OPTIONS: Array<{
  id: RecurringFrequency
  label: string
  hint?: string
}> = [
  { id: 'weekly', label: 'Weekly' },
  { id: 'biweekly', label: 'Bi-Weekly', hint: 'Every 2 weeks' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
]

const DAYS_OF_MONTH = Array.from({ length: 31 }, (_, i) => i + 1)

export function LogTab({
  user,
  transactions,
  recurringCount,
  initialRecurring = false,
  onAddTransaction,
  onAddRecurringRule,
  onNavigate,
}: LogTabProps) {
  const [type, setType] = useState<TransactionType>('expense')
  const [amountStr, setAmountStr] = useState('')
  const [expenseCategory, setExpenseCategory] =
    useState<ExpenseCategory>('Groceries')
  const [incomeSource, setIncomeSource] = useState<IncomeSource>('Paycheck')
  const [savingsCategory, setSavingsCategory] =
    useState<SavingsCategory>('Vacation')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(getTodayISO)

  // Recurring controls
  const [isRecurring, setIsRecurring] = useState(initialRecurring)
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly')
  const [startDate, setStartDate] = useState(getTodayISO)
  const [dayOfMonth, setDayOfMonth] = useState<number>(() =>
    parseISODate(getTodayISO()).day
  )
  const [dayCustomized, setDayCustomized] = useState(false)
  const [endDate, setEndDate] = useState('')

  const [popup, setPopup] = useState<{
    message: string
    visible: boolean
  } | null>(null)
  const fadeTimerRef = useRef<number | null>(null)
  const clearTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current)
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current)
    }
  }, [])

  const parsedAmount = parseFloat(amountStr)
  const isValidAmount = !Number.isNaN(parsedAmount) && parsedAmount > 0
  const isEndDateInvalid = Boolean(
    isRecurring &&
      endDate &&
      isValidISODate(startDate) &&
      endDate < startDate
  )
  const isValidSchedule =
    !isRecurring ||
    (isValidISODate(startDate) &&
      (!endDate || (isValidISODate(endDate) && endDate >= startDate)))
  const canSubmit = isValidAmount && isValidSchedule

  const showToast = (message: string) => {
    if (fadeTimerRef.current) window.clearTimeout(fadeTimerRef.current)
    if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current)

    setPopup({ message, visible: true })

    fadeTimerRef.current = window.setTimeout(() => {
      setPopup((prev) => (prev ? { ...prev, visible: false } : null))
    }, 1000)

    clearTimerRef.current = window.setTimeout(() => {
      setPopup(null)
    }, 1300)
  }

  const handleToggleRecurring = () => {
    const next = !isRecurring
    setIsRecurring(next)
    if (next) {
      const baseDate = isValidISODate(date) ? date : getTodayISO()
      setStartDate(baseDate)
      if (!dayCustomized) {
        setDayOfMonth(parseISODate(baseDate).day)
      }
    }
  }

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart)
    if (!dayCustomized && isValidISODate(nextStart)) {
      setDayOfMonth(parseISODate(nextStart).day)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return

    const category: CategoryOrSource =
      type === 'expense'
        ? expenseCategory
        : type === 'income'
          ? incomeSource
          : savingsCategory

    const authorName =
      user.displayName || getShortName(user.displayName, user.email)
    const authorEmail = user.email.toLowerCase()
    const roundedAmount = Math.round(parsedAmount * 100) / 100

    if (isRecurring) {
      const effectiveStart = isValidISODate(startDate)
        ? startDate
        : getTodayISO()
      const { generatedCount, nextDueDate } = onAddRecurringRule({
        type,
        amount: roundedAmount,
        category,
        note: note.trim(),
        frequency,
        dayOfMonth: frequency === 'monthly' ? dayOfMonth : null,
        startDate: effectiveStart,
        endDate: endDate || null,
        createdByName: authorName,
        createdByEmail: authorEmail,
      })

      const formatted = formatCurrency(roundedAmount)
      const label =
        type === 'income'
          ? 'recurring income'
          : type === 'savings'
            ? 'recurring savings'
            : 'recurring expense'
      const suffix =
        generatedCount > 0
          ? `${generatedCount} ${generatedCount === 1 ? 'entry' : 'entries'} logged`
          : nextDueDate
            ? `next ${formatShortDate(nextDueDate)}`
            : category

      showToast(`Saved ${formatted} ${label} · ${suffix}`)
      setAmountStr('')
      setNote('')
      setEndDate('')
      setIsRecurring(false)
      setDayCustomized(false)
      return
    }

    onAddTransaction({
      type,
      amount: roundedAmount,
      category,
      note: note.trim(),
      date: date || getTodayISO(),
      loggedByName: authorName,
      loggedByEmail: authorEmail,
    })

    const formatted = formatCurrency(roundedAmount)
    const message =
      type === 'income'
        ? `Added +${formatted} (${category})`
        : type === 'savings'
          ? `Saved ${formatted} in ${category}`
          : `Logged ${formatted} in ${category}`

    showToast(message)
    setAmountStr('')
    setNote('')
  }

  const activeItems =
    type === 'expense'
      ? EXPENSE_CATEGORIES
      : type === 'income'
        ? INCOME_SOURCES
        : SAVINGS_CATEGORIES
  const selectedId =
    type === 'expense'
      ? expenseCategory
      : type === 'income'
        ? incomeSource
        : savingsCategory

  // Live current-month snapshot for foldable / tablet / desktop side panel
  const currentMonthKey = getCurrentMonthKey()
  const monthTx = transactions.filter(
    (t) => getMonthKey(t.date) === currentMonthKey
  )
  const monthIncome = monthTx
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0)
  const monthExpenses = monthTx
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0)
  const monthSavings = monthTx
    .filter((t) => t.type === 'savings')
    .reduce((sum, t) => sum + t.amount, 0)
  const monthLeftoverSavings = monthTx
    .filter(
      (t) => t.type === 'savings' && !isExcludedFromLeftover(t.category)
    )
    .reduce((sum, t) => sum + t.amount, 0)
  const monthLeftover = monthIncome - monthExpenses - monthLeftoverSavings
  const isPositive = monthLeftover >= 0
  const allocatedTotal = monthExpenses + monthLeftoverSavings
  const allocatedRatio =
    monthIncome > 0
      ? Math.min(100, Math.round((allocatedTotal / monthIncome) * 100))
      : allocatedTotal > 0
        ? 100
        : 0

  const recentTx = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, 5)

  const userTone = getMemberTone(user.email)

  return (
    <div className="animate-tab-enter grid grid-cols-1 items-start gap-5 md:grid-cols-12">
      {/* Floating Confirmation Popup (1s visible, then fades out) */}
      {popup && (
        <div
          id="log-confirm-popup"
          role="status"
          aria-live="polite"
          className={`pointer-events-none fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-500/30 bg-slate-900/95 px-4 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition-all duration-300 md:bottom-8 dark:border-emerald-400/30 dark:bg-slate-800/95 ${
            popup.visible
              ? 'translate-y-0 opacity-100'
              : 'translate-y-1.5 opacity-0'
          }`}
        >
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
            <Check className="h-2.5 w-2.5" strokeWidth={3} />
          </span>
          <span className="whitespace-nowrap">{popup.message}</span>
        </div>
      )}

      {/* Primary Column: Quick Log Form */}
      <div className="space-y-4 md:col-span-7">
        {/* Segmented Pill Toggle: Expense / Income / Savings */}
        <div
          role="tablist"
          aria-label="Transaction type"
          className="grid grid-cols-3 rounded-2xl border border-slate-200 bg-slate-100/90 p-1 dark:border-slate-700/80 dark:bg-[#1E293B]"
        >
          <button
            type="button"
            id="log-type-expense"
            role="tab"
            aria-selected={type === 'expense'}
            onClick={() => setType('expense')}
            className={`rounded-xl py-2.5 text-sm font-semibold transition-all duration-200 cursor-pointer ${
              type === 'expense'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Expense
          </button>
          <button
            type="button"
            id="log-type-income"
            role="tab"
            aria-selected={type === 'income'}
            onClick={() => setType('income')}
            className={`rounded-xl py-2.5 text-sm font-semibold transition-all duration-200 cursor-pointer ${
              type === 'income'
                ? 'bg-emerald-500 text-white shadow-xs shadow-emerald-500/20'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Income
          </button>
          <button
            type="button"
            id="log-type-savings"
            role="tab"
            aria-selected={type === 'savings'}
            onClick={() => setType('savings')}
            className={`rounded-xl py-2.5 text-sm font-semibold transition-all duration-200 cursor-pointer ${
              type === 'savings'
                ? 'bg-violet-500 text-white shadow-xs shadow-violet-500/20'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Savings
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Large Currency Amount Input Card */}
          <div className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]">
            <label
              htmlFor="log-amount-input"
              className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              {type === 'expense'
                ? 'Expense Amount'
                : type === 'income'
                  ? 'Income Amount'
                  : 'Savings Amount'}
            </label>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span
                className={`text-3xl font-bold tracking-tight ${
                  type === 'income'
                    ? 'text-emerald-500'
                    : type === 'savings'
                      ? 'text-violet-500'
                      : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                $
              </span>
              <input
                id="log-amount-input"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full bg-transparent text-4xl font-bold tracking-tight text-slate-900 placeholder:text-slate-300 focus:outline-none tabular-nums dark:text-slate-50 dark:placeholder:text-slate-600"
                required
              />
            </div>
          </div>

          {/* Category / Source Pills Card */}
          <div className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]">
            <p className="mb-3 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {type === 'expense'
                ? 'Category'
                : type === 'income'
                  ? 'Income Source'
                  : 'Savings Category'}
            </p>
            <div className="flex flex-wrap gap-2">
              {activeItems.map((item) => {
                const Icon = item.icon
                const isSelected = selectedId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    id={`pill-${item.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                    onClick={() => {
                      if (type === 'expense') {
                        setExpenseCategory(item.id as ExpenseCategory)
                      } else if (type === 'income') {
                        setIncomeSource(item.id as IncomeSource)
                      } else {
                        setSavingsCategory(item.id as SavingsCategory)
                      }
                    }}
                    className={`flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-medium transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                      isSelected
                        ? type === 'income'
                          ? 'border-emerald-500 bg-emerald-500 text-white shadow-xs shadow-emerald-500/20'
                          : type === 'savings'
                            ? 'border-violet-500 bg-violet-500 text-white shadow-xs shadow-violet-500/20'
                            : 'border-indigo-500 bg-indigo-600 text-white shadow-xs shadow-indigo-500/20 dark:bg-indigo-500'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-700/80'
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        isSelected ? 'text-white' : item.textClass
                      }`}
                      strokeWidth={2.2}
                    />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </div>
            {type === 'savings' && isExcludedFromLeftover(savingsCategory) && (
              <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">
                Included in Savings, excluded from Leftover calculations.
              </p>
            )}
          </div>

          {/* Details Card: Note, Date (when one-off), Auto-tagged Signed-In User */}
          <div className="space-y-4 rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]">
            {/* Merchant / Note */}
            <div>
              <label
                htmlFor="log-note-input"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>
                  {type === 'expense'
                    ? 'Merchant / Note (optional)'
                    : 'Note (optional)'}
                </span>
              </label>
              <input
                id="log-note-input"
                type="text"
                maxLength={80}
                placeholder={
                  type === 'expense'
                    ? "e.g., Trader Joe's, Gas, Rent..."
                    : type === 'income'
                      ? 'e.g., Bi-weekly Salary, Freelance...'
                      : 'e.g., Emergency Fund, HYSA, 401(k)...'
                }
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
              />
            </div>

            <div
              className={`grid grid-cols-1 gap-4 ${isRecurring ? '' : 'sm:grid-cols-2'}`}
            >
              {/* Date (shown for one-off entries; Start Date handles recurring) */}
              {!isRecurring && (
                <div>
                  <label
                    htmlFor="log-date-input"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Date</span>
                  </label>
                  <input
                    id="log-date-input"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                    required
                  />
                </div>
              )}

              {/* Automatic User Attribution */}
              <div>
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Logged automatically as</span>
                </span>
                <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900/50">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${
                      userTone === 'primary' ? 'bg-indigo-500' : 'bg-teal-500'
                    }`}
                  >
                    {getShortName(user.displayName, user.email)
                      .charAt(0)
                      .toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {user.displayName ||
                        getShortName(user.displayName, user.email)}
                    </p>
                    <p className="truncate text-[10px] text-slate-400 dark:text-slate-500">
                      {user.email}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Make Recurring Card */}
          <div className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    isRecurring
                      ? type === 'income'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : type === 'savings'
                          ? 'bg-violet-500/15 text-violet-600 dark:text-violet-400'
                          : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Repeat className="h-4 w-4" strokeWidth={2.2} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    Make Recurring
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    Auto-log this {type} on a schedule
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                {recurringCount > 0 && (
                  <button
                    type="button"
                    id="log-manage-recurring-btn"
                    onClick={() => onNavigate('recurring')}
                    className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-indigo-500/12 hover:text-indigo-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300 cursor-pointer"
                  >
                    Manage ({recurringCount})
                  </button>
                )}

                <button
                  type="button"
                  id="log-recurring-toggle"
                  role="switch"
                  aria-checked={isRecurring}
                  aria-label="Make Recurring"
                  onClick={handleToggleRecurring}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ${
                    isRecurring
                      ? type === 'income'
                        ? 'bg-emerald-500'
                        : type === 'savings'
                          ? 'bg-violet-500'
                          : 'bg-indigo-600 dark:bg-indigo-500'
                      : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform duration-200 ${
                      isRecurring ? 'translate-x-5.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {isRecurring && (
              <div
                id="log-recurring-options"
                className="mt-4 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-700/60"
              >
                {/* Frequency Selector */}
                <div>
                  <span className="mb-2 block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Frequency
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {FREQUENCY_OPTIONS.map((opt) => {
                      const active = frequency === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          id={`log-freq-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => setFrequency(opt.id)}
                          className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
                            active
                              ? type === 'income'
                                ? 'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : type === 'savings'
                                  ? 'border-violet-500 bg-violet-500/12 text-violet-700 dark:text-violet-300'
                                  : 'border-indigo-500 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          <span className="text-xs font-semibold">
                            {opt.label}
                          </span>
                          {opt.hint && (
                            <span className="text-[10px] opacity-75">
                              {opt.hint}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Day of Month Selector (Monthly only) */}
                {frequency === 'monthly' && (
                  <div>
                    <label
                      htmlFor="log-recurring-day"
                      className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400"
                    >
                      Day of Month
                    </label>
                    <select
                      id="log-recurring-day"
                      value={dayOfMonth}
                      onChange={(e) => {
                        setDayOfMonth(Number(e.target.value))
                        setDayCustomized(true)
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                    >
                      {DAYS_OF_MONTH.map((d) => (
                        <option key={d} value={d}>
                          {formatDayOrdinal(d)} of every month
                        </option>
                      ))}
                    </select>
                    {dayOfMonth >= 29 && (
                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Shorter months automatically log on their last day
                        (e.g., Feb 28).
                      </p>
                    )}
                  </div>
                )}

                {/* Start Date & Optional End Date */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="log-recurring-start"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>Start Date</span>
                    </label>
                    <input
                      id="log-recurring-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => handleStartDateChange(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="log-recurring-end"
                      className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400"
                    >
                      <span className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>End Date (optional)</span>
                      </span>
                      {endDate && (
                        <button
                          type="button"
                          onClick={() => setEndDate('')}
                          aria-label="Clear end date"
                          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          Clear
                        </button>
                      )}
                    </label>
                    <input
                      id="log-recurring-end"
                      type="date"
                      min={startDate || undefined}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-100 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
                    />
                  </div>
                </div>

                {isEndDateInvalid && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-rose-500"
                  >
                    End date must be on or after the start date.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            id="log-submit-btn"
            disabled={!canSubmit}
            className={`w-full rounded-2xl py-3.5 text-[15px] font-semibold text-white shadow-sm transition-all duration-200 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer ${
              type === 'income'
                ? 'bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/20'
                : type === 'savings'
                  ? 'bg-violet-500 hover:bg-violet-600 shadow-violet-500/20'
                  : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20 dark:bg-indigo-500 dark:hover:bg-indigo-400'
            }`}
          >
            {isRecurring
              ? type === 'income'
                ? 'Save Recurring Income'
                : type === 'savings'
                  ? 'Save Recurring Savings'
                  : 'Save Recurring Expense'
              : type === 'income'
                ? 'Log Income'
                : type === 'savings'
                  ? 'Log Savings'
                  : 'Log Expense'}
          </button>
        </form>
      </div>

      {/* Companion Side Panel for Foldable / Tablet / Desktop (md+) */}
      <aside className="hidden space-y-4 md:col-span-5 md:block">
        {/* Live Month Snapshot */}
        <section className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {formatMonthLabel(currentMonthKey)}
              </p>
              <p
                className={`mt-1 text-2xl font-bold tracking-tight tabular-nums ${
                  isPositive ? 'text-emerald-500' : 'text-rose-500'
                }`}
              >
                {isPositive ? '+' : '-'}
                {formatCurrency(Math.abs(monthLeftover))}
              </p>
              <p className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Leftover
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('overview')}
              className="flex items-center gap-1 rounded-full bg-indigo-500/12 px-3 py-1.5 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-500/20 dark:bg-indigo-500/20 dark:text-indigo-300 cursor-pointer"
            >
              <span>Overview</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-900/50">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Income
              </span>
              <p className="mt-0.5 truncate text-sm font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                {formatCurrency(monthIncome)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-900/50">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Expenses
              </span>
              <p className="mt-0.5 truncate text-sm font-bold text-slate-900 tabular-nums dark:text-slate-50">
                {formatCurrency(monthExpenses)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-900/50">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Savings
              </span>
              <p className="mt-0.5 truncate text-sm font-bold text-violet-600 tabular-nums dark:text-violet-400">
                {formatCurrency(monthSavings)}
              </p>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>Allocated (Expenses + Savings)</span>
              <span className="tabular-nums">{allocatedRatio}% of income</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                style={{ width: `${allocatedRatio}%` }}
                className={`h-full rounded-full transition-all duration-500 ${
                  !isPositive
                    ? 'bg-rose-500'
                    : 'bg-indigo-500 dark:bg-indigo-400'
                }`}
              />
            </div>
          </div>
        </section>

        {/* Recent Activity Quick Feed */}
        <section className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
            >
              View all
            </button>
          </div>

          {recentTx.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-400 dark:text-slate-500">
              No entries yet. Log your first income, expense, or savings!
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {recentTx.map((tx) => {
                const meta = getCategoryMeta(tx.category)
                const Icon = meta.icon
                const isIncome = tx.type === 'income'
                const isSavings = tx.type === 'savings'
                const isAutoRecurring = Boolean(
                  tx.isRecurring ||
                    tx.recurringRuleId ||
                    tx.id.startsWith('recurring_')
                )
                return (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.softBg} ${meta.textClass}`}
                      >
                        <Icon className="h-4 w-4" strokeWidth={2} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <p className="truncate text-[13px] font-medium text-slate-900 dark:text-slate-100">
                            {tx.note || tx.category}
                          </p>
                          {isAutoRecurring && (
                            <Repeat
                              className="h-3 w-3 shrink-0 text-indigo-500 dark:text-indigo-400"
                              aria-label="Recurring entry"
                            />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500">
                          {formatShortDate(tx.date)} ·{' '}
                          {getShortName(tx.loggedByName, tx.loggedByEmail)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-[13px] font-semibold tabular-nums ${
                        isIncome
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : isSavings
                            ? 'text-violet-600 dark:text-violet-400'
                            : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {isIncome ? '+' : ''}
                      {formatCurrency(tx.amount)}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </aside>
    </div>
  )
}
