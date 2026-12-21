import {
  CalendarClock,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { getCategoryMeta } from '../data/categories'
import {
  getMemberPillClasses,
  getMemberTone,
  getShortName,
  isFamilyEmail,
} from '../lib/firebase'
import type { RecurringRule, TransactionType } from '../types'
import { formatCurrency, formatFullDate, getTodayISO } from '../utils/format'
import {
  formatFrequencyLabel,
  getNextDueDate,
  isRuleEnded,
} from '../utils/recurring'

interface RecurringTabProps {
  rules: RecurringRule[]
  onTogglePause: (rule: RecurringRule) => void
  onEdit: (rule: RecurringRule) => void
  onDelete: (ruleId: string) => void
  onCreateNew: () => void
}

const RULE_GROUPS: Array<{
  type: TransactionType
  title: string
  emptyLabel: string
  badgeClass: string
  dotClass: string
}> = [
  {
    type: 'income',
    title: 'Recurring Income',
    emptyLabel: 'No recurring income rules yet.',
    badgeClass:
      'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
    dotClass: 'bg-emerald-500',
  },
  {
    type: 'expense',
    title: 'Recurring Expenses',
    emptyLabel: 'No recurring expense rules yet.',
    badgeClass:
      'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400',
    dotClass: 'bg-indigo-500',
  },
  {
    type: 'savings',
    title: 'Recurring Savings',
    emptyLabel: 'No recurring savings rules yet.',
    badgeClass:
      'bg-violet-500/12 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
    dotClass: 'bg-violet-500',
  },
]

export function RecurringTab({
  rules,
  onTogglePause,
  onEdit,
  onDelete,
  onCreateNew,
}: RecurringTabProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const todayISO = getTodayISO()

  const activeCount = rules.filter(
    (r) => !r.paused && !isRuleEnded(r, todayISO)
  ).length
  const pausedCount = rules.filter((r) => r.paused).length

  return (
    <div className="animate-tab-enter space-y-4 md:space-y-5">
      {/* Header Summary Card */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-slate-200 bg-white p-5 shadow-2xs transition-colors dark:border-slate-700/80 dark:bg-[#1E293B]">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400">
            <Repeat className="h-5 w-5" strokeWidth={2.1} />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Recurring Rules
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {rules.length === 0
                ? 'Automatically log regular income, bills, and savings'
                : `${activeCount} active${pausedCount > 0 ? ` · ${pausedCount} paused` : ''}`}
            </p>
          </div>
        </div>

        <button
          type="button"
          id="recurring-add-btn"
          onClick={onCreateNew}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
          <span>New Recurring</span>
        </button>
      </section>

      {rules.length === 0 ? (
        <div className="rounded-[20px] border border-slate-200 bg-white px-5 py-10 text-center shadow-2xs dark:border-slate-700/80 dark:bg-[#1E293B]">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400">
            <Repeat className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
            No recurring rules set up yet
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Toggle &ldquo;Make Recurring&rdquo; on the Log tab to schedule
            repeating paychecks, bills, or automatic savings.
          </p>
          <button
            type="button"
            id="recurring-empty-add-btn"
            onClick={onCreateNew}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
            <span>Create First Rule</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {RULE_GROUPS.map((group) => {
            const groupRules = rules.filter((r) => r.type === group.type)

            return (
              <section
                key={group.type}
                id={`recurring-group-${group.type}`}
                className="space-y-2.5"
              >
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${group.dotClass}`}
                    />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {group.title}
                    </h3>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold tabular-nums ${group.badgeClass}`}
                  >
                    {groupRules.length}
                  </span>
                </div>

                {groupRules.length === 0 ? (
                  <div className="rounded-[20px] border border-dashed border-slate-200 bg-white/60 px-4 py-4 text-center text-xs text-slate-400 dark:border-slate-700/70 dark:bg-[#1E293B]/50 dark:text-slate-500">
                    {group.emptyLabel}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {groupRules.map((rule) => {
                      const meta = getCategoryMeta(rule.category)
                      const Icon = meta.icon
                      const isIncome = rule.type === 'income'
                      const isSavings = rule.type === 'savings'
                      const nextDue = getNextDueDate(rule, todayISO)
                      const ended = isRuleEnded(rule, todayISO)
                      const isConfirmingDelete = confirmDeleteId === rule.id
                      const creatorTone = getMemberTone(rule.createdByEmail)

                      return (
                        <article
                          key={rule.id}
                          data-testid="recurring-rule-card"
                          data-rule-id={rule.id}
                          className={`rounded-[20px] border bg-white p-4 shadow-2xs transition-colors dark:bg-[#1E293B] ${
                            rule.paused
                              ? 'border-amber-300/70 dark:border-amber-500/35'
                              : 'border-slate-200 dark:border-slate-700/80'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-3">
                              <div
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.softBg} ${meta.textClass} ${
                                  rule.paused || ended ? 'opacity-65' : ''
                                }`}
                              >
                                <Icon className="h-5 w-5" strokeWidth={2} />
                              </div>

                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
                                    {rule.note || rule.category}
                                  </p>
                                  {rule.paused && (
                                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[0.625rem] font-semibold text-amber-700 dark:text-amber-300">
                                      Paused
                                    </span>
                                  )}
                                  {!rule.paused && ended && (
                                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[0.625rem] font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                      Ended
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  {rule.category}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`shrink-0 text-base font-bold tabular-nums ${
                                isIncome
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : isSavings
                                    ? 'text-violet-600 dark:text-violet-400'
                                    : 'text-slate-900 dark:text-slate-50'
                              }`}
                            >
                              {isIncome ? '+' : ''}
                              {formatCurrency(rule.amount)}
                            </span>
                          </div>

                          {/* Metadata chips: Frequency, Next due date, End date, Creator */}
                          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[0.6875rem] text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              <Repeat className="h-3 w-3 text-slate-400" />
                              {formatFrequencyLabel(
                                rule.frequency,
                                rule.dayOfMonth
                              )}
                            </span>

                            <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                              <CalendarClock className="h-3 w-3 text-slate-400" />
                              {ended
                                ? `Ended ${rule.endDate ? formatFullDate(rule.endDate) : ''}`
                                : rule.paused
                                  ? nextDue
                                    ? `Paused · Next ${formatFullDate(nextDue)}`
                                    : 'Paused'
                                  : nextDue
                                    ? `Next: ${formatFullDate(nextDue)}`
                                    : 'Scheduled'}
                            </span>

                            {rule.endDate && !ended && (
                              <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                                Ends {formatFullDate(rule.endDate)}
                              </span>
                            )}

                            <span
                              data-testid="rule-member-pill"
                              data-member-email={rule.createdByEmail
                                .trim()
                                .toLowerCase()}
                              data-member-tone={creatorTone}
                              title={
                                isFamilyEmail(rule.createdByEmail)
                                  ? 'Family (Shared)'
                                  : rule.createdByEmail
                              }
                              className={`rounded-full px-2 py-0.5 text-[0.625rem] font-semibold ${getMemberPillClasses(
                                creatorTone
                              )}`}
                            >
                              By{' '}
                              {getShortName(
                                rule.createdByName,
                                rule.createdByEmail
                              )}
                            </span>
                          </div>

                          {/* Actions */}
                          {!isConfirmingDelete ? (
                            <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-700/60">
                              {!ended && (
                                <button
                                  type="button"
                                  data-testid="rule-toggle-pause"
                                  onClick={() => onTogglePause(rule)}
                                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                                    rule.paused
                                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300'
                                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                                  }`}
                                >
                                  {rule.paused ? (
                                    <>
                                      <Play className="h-3.5 w-3.5" />
                                      <span>Resume</span>
                                    </>
                                  ) : (
                                    <>
                                      <Pause className="h-3.5 w-3.5" />
                                      <span>Pause</span>
                                    </>
                                  )}
                                </button>
                              )}

                              <button
                                type="button"
                                data-testid="rule-edit-btn"
                                onClick={() => onEdit(rule)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>Edit</span>
                              </button>

                              <button
                                type="button"
                                data-testid="rule-delete-btn"
                                onClick={() => setConfirmDeleteId(rule.id)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          ) : (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/25 bg-rose-500/8 px-3 py-2.5">
                              <p className="text-xs font-medium text-rose-700 dark:text-rose-300">
                                Delete this rule? Past logged entries stay in
                                History.
                              </p>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  data-testid="rule-cancel-delete"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  data-testid="rule-confirm-delete"
                                  onClick={() => {
                                    setConfirmDeleteId(null)
                                    onDelete(rule.id)
                                  }}
                                  className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                                >
                                  Delete Rule
                                </button>
                              </div>
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
