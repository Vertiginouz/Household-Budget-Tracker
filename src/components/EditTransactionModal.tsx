import { Repeat, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import {
  EXPENSE_CATEGORIES,
  INCOME_SOURCES,
  isExcludedFromLeftover,
  SAVINGS_CATEGORIES,
} from '../data/categories'
import { getShortName } from '../lib/firebase'
import type {
  CategoryOrSource,
  ExpenseCategory,
  IncomeSource,
  SavingsCategory,
  Transaction,
  TransactionType,
} from '../types'

interface EditTransactionModalProps {
  transaction: Transaction
  onSave: (updated: Transaction) => void
  onClose: () => void
}

export function EditTransactionModal({
  transaction,
  onSave,
  onClose,
}: EditTransactionModalProps) {
  const [type, setType] = useState<TransactionType>(transaction.type)
  const [amountStr, setAmountStr] = useState(String(transaction.amount))
  const [category, setCategory] = useState<CategoryOrSource>(
    transaction.category
  )
  const [note, setNote] = useState(transaction.note)
  const [date, setDate] = useState(transaction.date)
  const isAutoRecurring = Boolean(
    transaction.isRecurring ||
      transaction.recurringRuleId ||
      transaction.id.startsWith('recurring_')
  )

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

  const parsedAmount = parseFloat(amountStr)
  const isValid = !Number.isNaN(parsedAmount) && parsedAmount > 0

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!isValid) return
    onSave({
      ...transaction,
      type,
      amount: Math.round(parsedAmount * 100) / 100,
      category,
      note: note.trim(),
      date,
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
      aria-labelledby="edit-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[22px] border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-[#1E293B]"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2
              id="edit-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              Edit Entry
            </h2>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Logged by{' '}
              {getShortName(
                transaction.loggedByName,
                transaction.loggedByEmail
              )}{' '}
              ({transaction.loggedByEmail})
            </p>
            {isAutoRecurring && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-indigo-500/12 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
                <Repeat className="h-2.5 w-2.5" />
                <span>Recurring entry · edits apply only to this entry</span>
              </p>
            )}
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
              <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400">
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
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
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
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100"
              required
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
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
