import { X } from 'lucide-react'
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
  TransactionType,
} from '../types'
import {
  formatDayOrdinal,
  isValidISODate,
  parseISODate,
} from '../utils/recurring'
import { normalizeExpenseCategory } from '../utils/spending'
import { MemberPicker } from './MemberPicker'

interface EditRecurringModalProps {
  rule: RecurringRule
  members: HouseholdMember[]
  onSave: (updated: RecurringRule) => void
  onClose: () => void
}

const FREQUENCY_OPTIONS: Array<{ id: RecurringFrequency; label: string }> = [
  { id: 'weekly', label: 'Weekly' },
  { id: 'biweekly', label: 'Bi-Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
]

const DAYS_OF_MONTH = Array.from({ length: 31 }, (_, i) => i + 1)

export function EditRecurringModal({
  rule,
  members,
  onSave,
  onClose,
}: EditRecurringModalProps) {
  const memberOptions = getMemberPickerOptions(
    members,
    rule.createdByEmail,
    rule.createdByName
  )

  const [type, setType] = useState<TransactionType>(rule.type)
  const [amountStr, setAmountStr] = useState(String(rule.amount))
  const [category, setCategory] = useState<CategoryOrSource>(() =>
    rule.type === 'expense'
      ? normalizeExpenseCategory(rule.category)
      : rule.category
  )
  const [note, setNote] = useState(rule.note)
  const [frequency, setFrequency] = useState<RecurringFrequency>(rule.frequency)
  const [startDate, setStartDate] = useState(rule.startDate)
  const [dayOfMonth, setDayOfMonth] = useState<number>(() => {
    if (typeof rule.dayOfMonth === 'number' && rule.dayOfMonth >= 1) {
      return rule.dayOfMonth
    }
    return isValidISODate(rule.startDate)
      ? parseISODate(rule.startDate).day
      : 1
  })
  const [endDate, setEndDate] = useState(rule.endDate ?? '')
  const [selectedMemberEmail, setSelectedMemberEmail] = useState(() =>
    rule.createdByEmail.trim().toLowerCase()
  )

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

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

  const selectedMember =
    memberOptions.find((m) => m.email === selectedMemberEmail) ?? null
  const resolvedCreatedByName = selectedMember
    ? selectedMember.displayName
    : rule.createdByName
  const resolvedCreatedByEmail = selectedMember
    ? selectedMember.email
    : rule.createdByEmail

  const parsedAmount = parseFloat(amountStr)
  const isEndDateInvalid = Boolean(
    endDate && isValidISODate(startDate) && endDate < startDate
  )
  const isValid =
    !Number.isNaN(parsedAmount) &&
    parsedAmount > 0 &&
    isValidISODate(startDate) &&
    (!endDate || (isValidISODate(endDate) && endDate >= startDate))

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!isValid) return
    onSave({
      ...rule,
      type,
      amount: Math.round(parsedAmount * 100) / 100,
      category,
      note: note.trim(),
      frequency,
      dayOfMonth: frequency === 'monthly' ? dayOfMonth : null,
      startDate,
      endDate: endDate || null,
      createdByName: resolvedCreatedByName,
      createdByEmail: resolvedCreatedByEmail,
      updatedAt: Date.now(),
    })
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
      aria-labelledby="edit-recurring-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-[22px] border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-[#1E293B]"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2
              id="edit-recurring-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              Edit Recurring Rule
            </h2>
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
              htmlFor="edit-recurring-amount"
              className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Amount ($)
            </label>
            <input
              id="edit-recurring-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-lg font-bold text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-50"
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
              htmlFor="edit-recurring-note"
              className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Merchant / Note
            </label>
            <input
              id="edit-recurring-note"
              type="text"
              maxLength={80}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
            />
          </div>

          {/* Frequency */}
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
                    onClick={() => setFrequency(opt.id)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-indigo-500 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Day of Month (Monthly) */}
          {frequency === 'monthly' && (
            <div>
              <label
                htmlFor="edit-recurring-day"
                className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Day of Month
              </label>
              <select
                id="edit-recurring-day"
                value={dayOfMonth}
                onChange={(e) => setDayOfMonth(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
              >
                {DAYS_OF_MONTH.map((d) => (
                  <option key={d} value={d}>
                    {formatDayOrdinal(d)} of every month
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Start & End Dates */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-recurring-start"
                className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                Start Date
              </label>
              <input
                id="edit-recurring-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
                required
              />
            </div>

            <div>
              <label
                htmlFor="edit-recurring-end"
                className="mb-1 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                <span>End Date (optional)</span>
                {endDate && (
                  <button
                    type="button"
                    onClick={() => setEndDate('')}
                    className="text-[0.6875rem] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </label>
              <input
                id="edit-recurring-end"
                type="date"
                min={startDate || undefined}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
              />
            </div>
          </div>

          {isEndDateInvalid && (
            <p role="alert" className="text-xs font-medium text-rose-500">
              End date must be on or after the start date.
            </p>
          )}

          {/* Attributed to */}
          <MemberPicker
            idPrefix="edit-recurring-member"
            label="Attributed to"
            members={memberOptions}
            selectedEmail={selectedMemberEmail}
            onSelect={(member) => setSelectedMemberEmail(member.email)}
          />

          <p className="text-[0.6875rem] text-slate-400 dark:text-slate-500">
            Updates apply to future entries only; past logged entries stay
            unchanged.
          </p>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="edit-recurring-save-btn"
              disabled={!isValid}
              className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-45 dark:bg-indigo-500 dark:hover:bg-indigo-400 cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
