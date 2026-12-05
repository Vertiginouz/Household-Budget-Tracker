import { Calendar, Check, FileText, User } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { EXPENSE_CATEGORIES, INCOME_SOURCES } from '../data/categories'
import type {
  CategoryOrSource,
  ExpenseCategory,
  IncomeSource,
  Person,
  Transaction,
  TransactionType,
} from '../types'
import { formatCurrency, getTodayISO } from '../utils/format'

interface LogTabProps {
  onAddTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>) => void
}

export function LogTab({ onAddTransaction }: LogTabProps) {
  const [type, setType] = useState<TransactionType>('expense')
  const [amountStr, setAmountStr] = useState('')
  const [expenseCategory, setExpenseCategory] =
    useState<ExpenseCategory>('Groceries')
  const [incomeSource, setIncomeSource] = useState<IncomeSource>('Paycheck')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(getTodayISO)
  const [loggedBy, setLoggedBy] = useState<Person>('Me')
  const [toast, setToast] = useState<string | null>(null)

  const parsedAmount = parseFloat(amountStr)
  const isValidAmount = !Number.isNaN(parsedAmount) && parsedAmount > 0

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!isValidAmount) return

    const category: CategoryOrSource =
      type === 'expense' ? expenseCategory : incomeSource

    onAddTransaction({
      type,
      amount: Math.round(parsedAmount * 100) / 100,
      category,
      note: note.trim(),
      date: date || getTodayISO(),
      loggedBy,
    })

    const formatted = formatCurrency(parsedAmount)
    setToast(
      type === 'income'
        ? `Added +${formatted} (${category})`
        : `Logged ${formatted} in ${category}`
    )
    setAmountStr('')
    setNote('')

    window.setTimeout(() => {
      setToast((prev) => (prev ? null : prev))
    }, 2600)
  }

  const activeItems = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_SOURCES
  const selectedId = type === 'expense' ? expenseCategory : incomeSource

  return (
    <div className="animate-tab-enter space-y-4">
      {/* Segmented Pill Toggle: Expense / Income */}
      <div
        role="tablist"
        aria-label="Transaction type"
        className="grid grid-cols-2 rounded-2xl border border-slate-200 bg-slate-100/90 p-1 dark:border-slate-700/80 dark:bg-[#1E293B]"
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
      </div>

      {/* Success Toast */}
      {toast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/12 px-4 py-3 text-sm font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
            <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
          </span>
          <span>{toast}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Large Currency Amount Input Card */}
        <div className="rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]">
          <label
            htmlFor="log-amount-input"
            className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            {type === 'expense' ? 'Expense Amount' : 'Income Amount'}
          </label>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span
              className={`text-3xl font-bold tracking-tight ${
                type === 'income'
                  ? 'text-emerald-500'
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
            {type === 'expense' ? 'Category' : 'Income Source'}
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
                    } else {
                      setIncomeSource(item.id as IncomeSource)
                    }
                  }}
                  className={`flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-medium transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                    isSelected
                      ? type === 'income'
                        ? 'border-emerald-500 bg-emerald-500 text-white shadow-xs shadow-emerald-500/20'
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
        </div>

        {/* Details Card: Note, Date, Logged By */}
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
                  ? "e.g., Trader Joe's, Gas, Coffee..."
                  : 'e.g., Bi-weekly Salary, Freelance...'
              }
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Date */}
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

            {/* Logged By: Me / Wife */}
            <div>
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                <User className="h-3.5 w-3.5" />
                <span>Logged by</span>
              </span>
              <div
                role="radiogroup"
                aria-label="Logged by"
                className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100/90 p-1 dark:border-slate-700 dark:bg-slate-900/60"
              >
                {(['Me', 'Wife'] as Person[]).map((person) => {
                  const active = loggedBy === person
                  return (
                    <button
                      key={person}
                      type="button"
                      id={`log-person-${person.toLowerCase()}`}
                      role="radio"
                      aria-checked={active}
                      onClick={() => setLoggedBy(person)}
                      className={`rounded-lg py-1.5 text-sm font-semibold transition-all duration-150 cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {person}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          id="log-submit-btn"
          disabled={!isValidAmount}
          className={`w-full rounded-2xl py-3.5 text-[15px] font-semibold text-white shadow-sm transition-all duration-200 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer ${
            type === 'income'
              ? 'bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/20'
              : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20 dark:bg-indigo-500 dark:hover:bg-indigo-400'
          }`}
        >
          {type === 'income' ? 'Log Income' : 'Log Expense'}
        </button>
      </form>
    </div>
  )
}
