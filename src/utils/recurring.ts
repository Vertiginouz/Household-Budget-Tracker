import type { RecurringFrequency, RecurringRule, Transaction } from '../types'

export const RECURRING_RULE_DOC_PREFIX = 'recurring_'

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function isValidISODate(iso: string): boolean {
  if (!ISO_DATE_RE.test(iso)) return false
  const [year, month, day] = iso.split('-').map(Number)
  if (month < 1 || month > 12 || day < 1) return false
  return day <= getDaysInMonth(year, month)
}

export function parseISODate(iso: string): {
  year: number
  month: number
  day: number
} {
  const [year, month, day] = iso.split('-').map(Number)
  return { year, month, day }
}

export function formatISODate(
  year: number,
  month: number,
  day: number
): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function addDaysISO(iso: string, days: number): string {
  const { year, month, day } = parseISODate(iso)
  const d = new Date(Date.UTC(year, month - 1, day + days))
  return formatISODate(
    d.getUTCFullYear(),
    d.getUTCMonth() + 1,
    d.getUTCDate()
  )
}

export function generateRuleId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12)
  }
  const ts = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 10)
  return `${ts}${rand}`.replace(/[^a-z0-9]/gi, '').slice(0, 12)
}

export function getRecurringTransactionId(
  ruleId: string,
  occurrenceDate: string
): string {
  return `recurring_${ruleId}_${occurrenceDate}`
}

function getEffectiveMonthDay(
  year: number,
  month: number,
  targetDay: number
): string {
  const clamped = Math.min(
    Math.max(1, targetDay),
    getDaysInMonth(year, month)
  )
  return formatISODate(year, month, clamped)
}

export function getOccurrencesUpTo(
  rule: Pick<
    RecurringRule,
    'frequency' | 'dayOfMonth' | 'startDate' | 'endDate'
  >,
  toInclusiveISO: string,
  maxIterations = 1000
): string[] {
  if (!isValidISODate(rule.startDate) || !isValidISODate(toInclusiveISO)) {
    return []
  }

  const effectiveEnd =
    rule.endDate && isValidISODate(rule.endDate) && rule.endDate < toInclusiveISO
      ? rule.endDate
      : toInclusiveISO

  if (rule.startDate > effectiveEnd) return []

  const results: string[] = []

  if (rule.frequency === 'weekly' || rule.frequency === 'biweekly') {
    const stepDays = rule.frequency === 'weekly' ? 7 : 14
    let current = rule.startDate
    let count = 0
    while (current <= effectiveEnd && count < maxIterations) {
      results.push(current)
      current = addDaysISO(current, stepDays)
      count += 1
    }
    return results
  }

  if (rule.frequency === 'monthly') {
    const { year: startYear, month: startMonth, day: startDay } = parseISODate(
      rule.startDate
    )
    const targetDay =
      typeof rule.dayOfMonth === 'number' && rule.dayOfMonth >= 1
        ? Math.min(31, Math.floor(rule.dayOfMonth))
        : startDay

    for (let k = 0; k < maxIterations; k += 1) {
      const totalMonths = startYear * 12 + (startMonth - 1) + k
      const y = Math.floor(totalMonths / 12)
      const m = (totalMonths % 12) + 1
      const candidate = getEffectiveMonthDay(y, m, targetDay)
      if (candidate < rule.startDate) {
        continue
      }
      if (candidate > effectiveEnd) {
        break
      }
      results.push(candidate)
    }
    return results
  }

  // yearly
  const { year: startYear, month: startMonth, day: startDay } = parseISODate(
    rule.startDate
  )
  for (let k = 0; k < maxIterations; k += 1) {
    const candidate = getEffectiveMonthDay(startYear + k, startMonth, startDay)
    if (candidate > effectiveEnd) {
      break
    }
    if (candidate >= rule.startDate) {
      results.push(candidate)
    }
  }
  return results
}

export function getDueOccurrences(
  rule: RecurringRule,
  todayISO: string
): string[] {
  if (rule.paused) return []
  if (!isValidISODate(rule.startDate) || !isValidISODate(todayISO)) return []
  if (rule.startDate > todayISO) return []

  const occurrences = getOccurrencesUpTo(rule, todayISO)
  if (!rule.lastGeneratedDate) {
    return occurrences
  }
  const lastGen = rule.lastGeneratedDate
  return occurrences.filter((d) => d > lastGen)
}

function findNextOccurrenceAtOrAfter(
  rule: Pick<
    RecurringRule,
    'frequency' | 'dayOfMonth' | 'startDate' | 'endDate'
  >,
  minDateISO: string,
  maxIterations = 2000
): string | null {
  if (!isValidISODate(rule.startDate) || !isValidISODate(minDateISO)) {
    return null
  }
  const floorDate = minDateISO > rule.startDate ? minDateISO : rule.startDate
  if (rule.endDate && isValidISODate(rule.endDate) && floorDate > rule.endDate) {
    return null
  }

  if (rule.frequency === 'weekly' || rule.frequency === 'biweekly') {
    const stepDays = rule.frequency === 'weekly' ? 7 : 14
    const startMs = Date.parse(`${rule.startDate}T00:00:00Z`)
    const floorMs = Date.parse(`${floorDate}T00:00:00Z`)
    const diffDays = Math.max(0, Math.round((floorMs - startMs) / 86400000))
    const steps = Math.ceil(diffDays / stepDays)
    const candidate = addDaysISO(rule.startDate, steps * stepDays)
    if (rule.endDate && isValidISODate(rule.endDate) && candidate > rule.endDate) {
      return null
    }
    return candidate
  }

  if (rule.frequency === 'monthly') {
    const { year: startYear, month: startMonth, day: startDay } = parseISODate(
      rule.startDate
    )
    const { year: floorYear, month: floorMonth } = parseISODate(floorDate)
    const targetDay =
      typeof rule.dayOfMonth === 'number' && rule.dayOfMonth >= 1
        ? Math.min(31, Math.floor(rule.dayOfMonth))
        : startDay

    const initialK = Math.max(
      0,
      (floorYear - startYear) * 12 + (floorMonth - startMonth)
    )
    for (let k = initialK; k < initialK + maxIterations; k += 1) {
      const totalMonths = startYear * 12 + (startMonth - 1) + k
      const y = Math.floor(totalMonths / 12)
      const m = (totalMonths % 12) + 1
      const candidate = getEffectiveMonthDay(y, m, targetDay)
      if (candidate < floorDate) continue
      if (
        rule.endDate &&
        isValidISODate(rule.endDate) &&
        candidate > rule.endDate
      ) {
        return null
      }
      return candidate
    }
    return null
  }

  // yearly
  const { year: startYear, month: startMonth, day: startDay } = parseISODate(
    rule.startDate
  )
  const { year: floorYear } = parseISODate(floorDate)
  const initialK = Math.max(0, floorYear - startYear)
  for (let k = initialK; k < initialK + maxIterations; k += 1) {
    const candidate = getEffectiveMonthDay(startYear + k, startMonth, startDay)
    if (candidate < floorDate) continue
    if (
      rule.endDate &&
      isValidISODate(rule.endDate) &&
      candidate > rule.endDate
    ) {
      return null
    }
    return candidate
  }
  return null
}

export function getNextDueDate(
  rule: RecurringRule,
  todayISO: string
): string | null {
  if (!isValidISODate(rule.startDate) || !isValidISODate(todayISO)) {
    return null
  }

  let floorDate = rule.startDate
  if (rule.paused && todayISO > floorDate) {
    floorDate = todayISO
  }
  if (rule.lastGeneratedDate && isValidISODate(rule.lastGeneratedDate)) {
    const dayAfterLast = addDaysISO(rule.lastGeneratedDate, 1)
    if (dayAfterLast > floorDate) {
      floorDate = dayAfterLast
    }
  }
  return findNextOccurrenceAtOrAfter(rule, floorDate)
}

export function isRuleEnded(rule: RecurringRule, todayISO: string): boolean {
  if (!rule.endDate || !isValidISODate(rule.endDate)) return false
  return getNextDueDate(rule, todayISO) === null
}

export function getResumeLastGeneratedDate(
  rule: Pick<RecurringRule, 'lastGeneratedDate'>,
  todayISO: string
): string {
  const yesterday = addDaysISO(todayISO, -1)
  if (
    rule.lastGeneratedDate &&
    isValidISODate(rule.lastGeneratedDate) &&
    rule.lastGeneratedDate > yesterday
  ) {
    return rule.lastGeneratedDate
  }
  return yesterday
}

export interface RecurringConversionSchedule {
  frequency: RecurringFrequency
  dayOfMonth?: number | null
  endDate?: string | null
}

export interface BuildRuleFromTransactionOptions {
  todayISO: string
  createdByName?: string
  createdByEmail?: string
  ruleId?: string
  now?: number
}

export interface BuildRuleFromTransactionResult {
  rule: RecurringRule
  linkedTransaction: Transaction
}

export function getConversionLastGeneratedDate(
  entryDateISO: string,
  todayISO: string
): string {
  const entryValid = isValidISODate(entryDateISO)
  const todayValid = isValidISODate(todayISO)
  if (entryValid && todayValid) {
    return entryDateISO >= todayISO ? entryDateISO : todayISO
  }
  if (entryValid) return entryDateISO
  return todayISO
}

export function buildRuleFromTransaction(
  transaction: Transaction,
  schedule: RecurringConversionSchedule,
  options: BuildRuleFromTransactionOptions
): BuildRuleFromTransactionResult {
  const ruleId = options.ruleId ?? generateRuleId()
  const now = options.now ?? Date.now()
  const roundedAmount = Math.round(transaction.amount * 100) / 100
  const trimmedNote = transaction.note.trim()
  const resolvedDayOfMonth =
    schedule.frequency === 'monthly'
      ? typeof schedule.dayOfMonth === 'number' && schedule.dayOfMonth >= 1
        ? Math.min(31, Math.floor(schedule.dayOfMonth))
        : isValidISODate(transaction.date)
          ? parseISODate(transaction.date).day
          : 1
      : null
  const resolvedEndDate =
    schedule.endDate && isValidISODate(schedule.endDate)
      ? schedule.endDate
      : null
  const lastGeneratedDate = getConversionLastGeneratedDate(
    transaction.date,
    options.todayISO
  )
  const createdByName =
    options.createdByName?.trim() || transaction.loggedByName
  const createdByEmail = (
    options.createdByEmail?.trim() || transaction.loggedByEmail
  ).toLowerCase()

  const rule: RecurringRule = {
    id: ruleId,
    type: transaction.type,
    amount: roundedAmount,
    category: transaction.category,
    note: trimmedNote,
    frequency: schedule.frequency,
    dayOfMonth: resolvedDayOfMonth,
    startDate: transaction.date,
    endDate: resolvedEndDate,
    paused: false,
    lastGeneratedDate,
    createdByName,
    createdByEmail,
    createdAt: now,
    updatedAt: now,
  }

  const linkedTransaction: Transaction = {
    ...transaction,
    amount: roundedAmount,
    note: trimmedNote,
    recurringRuleId: rule.id,
    isRecurring: true,
  }

  return { rule, linkedTransaction }
}

export function buildRecurringTransaction(
  rule: RecurringRule,
  occurrenceDate: string
): Transaction {
  return {
    id: getRecurringTransactionId(rule.id, occurrenceDate),
    type: rule.type,
    amount: Math.round(rule.amount * 100) / 100,
    category: rule.category,
    note: rule.note,
    date: occurrenceDate,
    loggedByName: rule.createdByName,
    loggedByEmail: rule.createdByEmail,
    createdAt: Date.parse(`${occurrenceDate}T12:00:00Z`),
    recurringRuleId: rule.id,
    isRecurring: true,
  }
}

export interface PlannedRecurringSync {
  transactionsToUpsert: Transaction[]
  ruleUpdates: Array<{ ruleId: string; lastGeneratedDate: string }>
}

export function planRecurringSync(
  rules: RecurringRule[],
  existingTransactions: Transaction[],
  todayISO: string
): PlannedRecurringSync {
  const existingIds = new Set(existingTransactions.map((tx) => tx.id))
  const transactionsToUpsert: Transaction[] = []
  const ruleUpdates: Array<{ ruleId: string; lastGeneratedDate: string }> = []

  for (const rule of rules) {
    const dueDates = getDueOccurrences(rule, todayISO)
    if (dueDates.length === 0) continue

    for (const date of dueDates) {
      const txId = getRecurringTransactionId(rule.id, date)
      if (!existingIds.has(txId)) {
        transactionsToUpsert.push(buildRecurringTransaction(rule, date))
        existingIds.add(txId)
      }
    }

    ruleUpdates.push({
      ruleId: rule.id,
      lastGeneratedDate: dueDates[dueDates.length - 1],
    })
  }

  return { transactionsToUpsert, ruleUpdates }
}

export function formatDayOrdinal(day: number): string {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`
  switch (day % 10) {
    case 1:
      return `${day}st`
    case 2:
      return `${day}nd`
    case 3:
      return `${day}rd`
    default:
      return `${day}th`
  }
}

export function formatFrequencyLabel(
  frequency: RecurringFrequency,
  dayOfMonth?: number | null
): string {
  switch (frequency) {
    case 'weekly':
      return 'Weekly'
    case 'biweekly':
      return 'Bi-Weekly (Every 2 Weeks)'
    case 'monthly':
      return typeof dayOfMonth === 'number' && dayOfMonth >= 1
        ? `Monthly · ${formatDayOrdinal(dayOfMonth)}`
        : 'Monthly'
    case 'yearly':
      return 'Yearly'
  }
}
