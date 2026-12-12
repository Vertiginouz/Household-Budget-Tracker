import { ArrowRight, Calendar, CalendarClock, Repeat, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import {
  EXPENSE_CATEGORIES,
  INCOME_SOURCES,
  isExcludedFromLeftover,
  SAVINGS_CATEGORIES,
} from '../data/categories'
import {
  getMemberPickerOptions,
  type HouseholdMember,
} from '../utils/members'
import type {
  CategoryOrSource,
  ExpenseCategory,
  IncomeSource,
  RecurringFrequency,
  RecurringRule,
  SavingsCategory,
  Transaction,
  TransactionType,
} from '../types'
import { formatFullDate, getTodayISO } from '../utils/format'
import {
  formatDayOrdinal,
  getConversionLastGeneratedDate,
  getNextDueDate,
  isValidISODate,
  parseISODate,
  type RecurringConversionSchedule,
} from '../utils/recurring'
import { normalizeExpenseCategory } from '../utils/spending'
import { MemberPicker } from './MemberPicker'

interface EditTransactionModalProps {
  transaction: Transaction
  linkedRule: RecurringRule | null
  members: HouseholdMember[]
  onSave: (updated: Transaction) => void
  onConvertToRecurring: (
    updated: Transaction,
    schedule: RecurringConversionSchedule
  ) => void
  onEditRule: (rule: RecurringRule) => void
  onClose: () => void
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

export function EditTransactionModal({
  transaction,
  linkedRule,
  members,
  onSave,
  onConvertToRecurring,
  onEditRule,
  onClose,
}: EditTransactionModalProps) {
  const memberOptions = getMemberPickerOptions(
    members,
    transaction.loggedByEmail,
    transaction.loggedByName
  )

  const [type, setType] = useState<TransactionType>(transaction.type)
  const [amountStr, setAmountStr] = useState(String(transaction.amount))
  const [category, setCategory] = useState<CategoryOrSource>(() =>
    transaction.type === 'expense'
      ? normalizeExpenseCategory(transaction.category)
      : transaction.category
  )
  const [note, setNote] = useState(transaction.note)
  const [date, setDate] = useState(transaction.date)
  const [selectedMemberEmail, setSelectedMemberEmail] = useState(() =>
    transaction.loggedByEmail.trim().toLowerCase()
  )

  // Conversion schedule controls (available for one-off & orphaned recurring entries)
  const [makeRecurring, setMakeRecurring] = useState(false)
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly')
  const [dayOfMonth, setDayOfMonth] = useState<number>(() =>
    isValidISODate(transaction.date) ? parseISODate(transaction.date).day : 1
  )
  const [dayCustomized, setDayCustomized] = useState(false)
  const [endDate, setEndDate] = useState('')

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const hasRecurringMeta = Boolean(
    transaction.isRecurring ||
      transaction.recurringRuleId ||
      transaction.id.startsWith('recurring_')
  )
  const hasActiveRule = Boolean(linkedRule)
  const isOrphanedRecurring = hasRecurringMeta && !hasActiveRule
  const canConvertToRecurring = !hasActiveRule

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType)
    if (nextType === 'expense') {
      const valid = EXPENSE_CATEGORIES.some((c) => c.id === category)
      if (!valid) setCategory('Groceries' as ExpenseCategory)
    } else if (nextType === 'income') {
      const valid = INCOME_SOURCES.some((c) => c.id === category)
      if (!valid) setCategory('Paycheck' as IncomeSource)
    } else {
      const valid = SAVINGS_CATEGORIES.some((c) => c.id === category)
      if (!valid) setCategory('Vacation' as SavingsCategory)
    }
  }

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate)
    if (!dayCustomized && isValidISODate(nextDate)) {
      setDayOfMonth(parseISODate(nextDate).day)
    }
  }

  const selectedMember =
    memberOptions.find((m) => m.email === selectedMemberEmail) ?? null
  const resolvedLoggedByName = selectedMember
    ? selectedMember.displayName
    : transaction.loggedByName
  const resolvedLoggedByEmail = selectedMember
    ? selectedMember.email
    : transaction.loggedByEmail

  const parsedAmount = parseFloat(amountStr)
  const isValidAmount = !Number.isNaN(parsedAmount) && parsedAmount > 0
  const isDateValid = isValidISODate(date)
  const isEndDateInvalid = Boolean(
    canConvertToRecurring &&
      makeRecurring &&
      endDate &&
      isDateValid &&
      endDate < date
  )
  const isValidSchedule =
    !canConvertToRecurring ||
    !makeRecurring ||
    (isDateValid && (!endDate || (isValidISODate(endDate) && endDate >= date)))
  const isValid = isValidAmount && isDateValid && isValidSchedule

  const todayISO = getTodayISO()
  const previewNextDue =
    canConvertToRecurring && makeRecurring && isDateValid && !isEndDateInvalid
      ? getNextDueDate(
          {
            id: 'preview',
            type,
            amount: isValidAmount ? Math.round(parsedAmount * 100) / 100 : 0,
            category,
            note: note.trim(),
            frequency,
            dayOfMonth: frequency === 'monthly' ? dayOfMonth : null,
            startDate: date,
            endDate: endDate && isValidISODate(endDate) ? endDate : null,
            paused: false,
            lastGeneratedDate: getConversionLastGeneratedDate(date, todayISO),
            createdByName: resolvedLoggedByName,
            createdByEmail: resolvedLoggedByEmail,
            createdAt: transaction.createdAt,
          },
          todayISO
        )
      : null

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!isValid) return
    const updatedTx: Transaction = {
      ...transaction,
      type,
      amount: Math.round(parsedAmount * 100) / 100,
      category,
      note: note.trim(),
      date,
      loggedByName: resolvedLoggedByName,
      loggedByEmail: resolvedLoggedByEmail,
    }
    if (canConvertToRecurring && makeRecurring) {
      onConvertToRecurring(updatedTx, {
        frequency,
        dayOfMonth: frequency === 'monthly' ? dayOfMonth : null,
        endDate: endDate || null,
      })
      return
    }
    onSave(updatedTx)
  }

  const options =
    type === 'expense'
      ? EXPENSE_CATEGORIES
      : type === 'income'
        ? INCOME_SOURCES
        : SAVINGS_CATEGORIES

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[22px] border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-[#1E293B]"
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2
              id="edit-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              Edit Entry
            </h2>
            {hasActiveRule && linkedRule && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <p className="inline-flex items-center gap-1 rounded-full bg-indigo-500/12 px-2 py-0.5 text-[0.625rem] font-semibold text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
                  <Repeat className="h-2.5 w-2.5 shrink-0" />
                  <span>Recurring entry · edits apply only to this entry</span>
                </p>
                <button
                  type="button"
                  id="edit-tx-edit-rule-btn"
                  onClick={() => onEditRule(linkedRule)}
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[0.625rem] font-semibold text-indigo-600 transition-colors hover:bg-indigo-500/20 dark:border-indigo-400/30 dark:bg-indigo-500/20 dark:text-indigo-300 dark:hover:bg-indigo-500/30 cursor-pointer"
                >
                  <span>Edit Rule</span>
                  <ArrowRight className="h-2.5 w-2.5" />
                </button>
              </div>
            )}
            {isOrphanedRecurring && (
              <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[0.625rem] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <Repeat className="h-2.5 w-2.5 shrink-0" />
                <span>Recurring entry · original rule deleted</span>
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Type Switch */}
          <div className="grid grid-cols-3 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-900/60">
            {(['expense', 'income', 'savings'] as TransactionType[]).map(
              (t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTypeChange(t)}
                  className={`rounded-lg py-1.5 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    type === t
                      ? t === 'income'
                        ? 'bg-emerald-500 text-white'
                        : t === 'savings'
                          ? 'bg-violet-500 text-white'
                          : 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t}
                </button>
              )
            )}
          </div>

          {/* Amount */}
          <div>
            <label
              htmlFor="edit-amount-input"
              className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Amount ($)
            </label>
            <input
              id="edit-amount-input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-lg font-bold text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-50"
              required
            />
          </div>

          {/* Category / Source Pills */}
          <div>
            <span className="mb-2 block text-xs font-medium text-slate-500 dark:text-slate-400">
              {type === 'expense'
                ? 'Category'
                : type === 'income'
                  ? 'Source'
                  : 'Savings Category'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {options.map((opt) => {
                const selected = category === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCategory(opt.id as CategoryOrSource)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? type === 'income'
                          ? 'border-emerald-500 bg-emerald-500 text-white'
                          : type === 'savings'
                            ? 'border-violet-500 bg-violet-500 text-white'
                            : 'border-indigo-500 bg-indigo-600 text-white dark:bg-indigo-500'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
            {type === 'savings' && isExcludedFromLeftover(category) && (
              <p className="mt-2 text-[0.6875rem] text-amber-600 dark:text-amber-400">
                Included in Savings, excluded from Leftover calculations.
              </p>
            )}
          </div>

          {/* Note */}
          <div>
            <label
              htmlFor="edit-note-input"
              className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Merchant / Note
            </label>
            <input
              id="edit-note-input"
              type="text"
              maxLength={80}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note"
              className="w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
            />
          </div>

          {/* Date */}
          <div>
            <label
              htmlFor="edit-date-input"
              className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Date
            </label>
            <input
              id="edit-date-input"
              type="date"
              value={date}
              onChange={(e) => handleDateChange(e.target.value)}
              className="w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
              required
            />
          </div>

          {/* Logged by */}
          <MemberPicker
            idPrefix="edit-tx-member"
            label="Logged by"
            members={memberOptions}
            selectedEmail={selectedMemberEmail}
            onSelect={(member) => setSelectedMemberEmail(member.email)}
          />

          {/* Compact Make Recurring Card (one-off or orphaned recurring entries) */}
          {canConvertToRecurring && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 transition-colors dark:border-slate-700/80 dark:bg-slate-900/45">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      makeRecurring
                        ? type === 'income'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : type === 'savings'
                            ? 'bg-violet-500/15 text-violet-600 dark:text-violet-400'
                            : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                        : 'bg-slate-200/70 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Repeat className="h-4 w-4" strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-50">
                      Make Recurring
                    </p>
                    <p className="truncate text-[0.6875rem] text-slate-500 dark:text-slate-400">
                      Auto-log future entries on a schedule
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  id="edit-tx-recurring-toggle"
                  role="switch"
                  aria-checked={makeRecurring}
                  aria-label="Make Recurring"
                  onClick={() => setMakeRecurring((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer ${
                    makeRecurring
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
                      makeRecurring ? 'translate-x-5.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {makeRecurring && (
                <div
                  id="edit-tx-recurring-options"
                  className="mt-3.5 space-y-3.5 border-t border-slate-200/80 pt-3.5 dark:border-slate-700/60"
                >
                  {/* Frequency Selector */}
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400">
                      Frequency
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {FREQUENCY_OPTIONS.map((opt) => {
                        const active = frequency === opt.id
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            id={`edit-tx-freq-${opt.id}`}
                            aria-pressed={active}
                            onClick={() => setFrequency(opt.id)}
                            className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                              active
                                ? type === 'income'
                                  ? 'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                  : type === 'savings'
                                    ? 'border-violet-500 bg-violet-500/12 text-violet-700 dark:text-violet-300'
                                    : 'border-indigo-500 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <span className="text-xs font-semibold">
                              {opt.label}
                            </span>
                            {opt.hint && (
                              <span className="text-[0.625rem] opacity-75">
                                {opt.hint}
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Day of Month (Monthly) */}
                  {frequency === 'monthly' && (
                    <div>
                      <label
                        htmlFor="edit-tx-recurring-day"
                        className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400"
                      >
                        Day of Month
                      </label>
                      <select
                        id="edit-tx-recurring-day"
                        value={dayOfMonth}
                        onChange={(e) => {
                          setDayOfMonth(Number(e.target.value))
                          setDayCustomized(true)
                        }}
                        className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
                      >
                        {DAYS_OF_MONTH.map((d) => (
                          <option key={d} value={d}>
                            {formatDayOrdinal(d)} of every month
                          </option>
                        ))}
                      </select>
                      {dayOfMonth >= 29 && (
                        <p className="mt-1.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                          Shorter months automatically log on their last day
                          (e.g., Feb 28).
                        </p>
                      )}
                    </div>
                  )}

                  {/* Optional End Date */}
                  <div>
                    <label
                      htmlFor="edit-tx-recurring-end"
                      className="mb-1 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400"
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
                          className="inline-flex items-center gap-0.5 text-[0.6875rem] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          Clear
                        </button>
                      )}
                    </label>
                    <input
                      id="edit-tx-recurring-end"
                      type="date"
                      min={date || undefined}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
                    />
                  </div>

                  {isEndDateInvalid && (
                    <p
                      role="alert"
                      className="text-xs font-medium text-rose-500"
                    >
                      End date must be on or after the entry date.
                    </p>
                  )}

                  {/* Live Schedule Preview */}
                  {isDateValid && !isEndDateInvalid && (
                    <div id="edit-tx-recurring-preview">
                      {previewNextDue ? (
                        <p className="flex items-start gap-2 rounded-xl border border-indigo-500/20 bg-indigo-500/8 px-3 py-2 text-[0.6875rem] font-medium text-indigo-700 dark:border-indigo-400/25 dark:bg-indigo-500/15 dark:text-indigo-200">
                          <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            Next auto-log: {formatFullDate(previewNextDue)} ·{' '}
                            {date < todayISO
                              ? "past dates won't be backfilled"
                              : "won't duplicate this entry"}
                          </span>
                        </p>
                      ) : (
                        <p className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[0.6875rem] font-medium text-amber-700 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200">
                          <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            No future occurrences before{' '}
                            {formatFullDate(endDate)} — only this entry will be
                            linked.
                          </span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:flex-1 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="edit-tx-save-btn"
              disabled={!isValid}
              className="min-w-0 flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-45 dark:bg-indigo-500 dark:hover:bg-indigo-400 cursor-pointer"
            >
              {canConvertToRecurring && makeRecurring
                ? 'Save & Make Recurring'
                : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

