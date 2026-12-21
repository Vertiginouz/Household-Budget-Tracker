import type { HouseholdUser, RecurringRule, Transaction } from '../types'

export const ALLOWED_EMAILS = [
  'awong605@gmail.com',
  'sokolovadi93@gmail.com',
] as const

export const FAMILY_MEMBER_EMAIL = 'family@hearth.local' as const
export const FAMILY_MEMBER_NAME = 'Family' as const

export type MemberTone = 'primary' | 'secondary' | 'family'

export interface HouseholdMember {
  email: string
  displayName: string
  shortName: string
  tone: MemberTone
}

export const FAMILY_MEMBER: HouseholdMember = {
  email: FAMILY_MEMBER_EMAIL,
  displayName: FAMILY_MEMBER_NAME,
  shortName: FAMILY_MEMBER_NAME,
  tone: 'family',
}

export function isAllowedEmail(email?: string | null): boolean {
  if (!email) return false
  return (ALLOWED_EMAILS as readonly string[]).includes(
    email.trim().toLowerCase()
  )
}

export function isFamilyEmail(email?: string | null): boolean {
  if (!email) return false
  return email.trim().toLowerCase() === FAMILY_MEMBER_EMAIL
}

export function getMemberTone(email: string): MemberTone {
  const normalized = email.trim().toLowerCase()
  if (normalized === FAMILY_MEMBER_EMAIL) return 'family'
  return normalized === ALLOWED_EMAILS[0] ? 'primary' : 'secondary'
}

export function getMemberPillClasses(tone: MemberTone): string {
  if (tone === 'family') {
    return 'bg-amber-500/12 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
  }
  if (tone === 'primary') {
    return 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
  }
  return 'bg-teal-500/12 text-teal-600 dark:bg-teal-500/20 dark:text-teal-300'
}

export function getShortName(
  displayName?: string | null,
  email?: string
): string {
  if (isFamilyEmail(email)) {
    return FAMILY_MEMBER_NAME
  }
  const trimmed = displayName?.trim()
  if (trimmed) {
    return trimmed.split(/\s+/)[0]
  }
  const trimmedEmail = email?.trim()
  if (trimmedEmail) {
    return trimmedEmail.split('@')[0]
  }
  return 'Member'
}

export function resolveHouseholdMembers(
  currentUser?: Pick<HouseholdUser, 'email' | 'displayName'> | null,
  transactions: ReadonlyArray<
    Pick<Transaction, 'loggedByEmail' | 'loggedByName' | 'createdAt'>
  > = [],
  recurringRules: ReadonlyArray<
    Pick<
      RecurringRule,
      'createdByEmail' | 'createdByName' | 'createdAt' | 'updatedAt'
    >
  > = []
): HouseholdMember[] {
  const currentUserEmail = currentUser?.email.trim().toLowerCase() ?? ''
  const currentUserDisplayName = currentUser?.displayName?.trim() ?? ''

  return ALLOWED_EMAILS.map((email) => {
    let resolvedDisplayName = ''

    if (currentUserEmail === email && currentUserDisplayName) {
      resolvedDisplayName = currentUserDisplayName
    } else {
      let bestTs = -Infinity
      let bestName = ''

      for (const tx of transactions) {
        if (tx.loggedByEmail.trim().toLowerCase() !== email) continue
        const candidateName = tx.loggedByName?.trim()
        if (!candidateName) continue
        const ts = tx.createdAt || 0
        if (ts > bestTs) {
          bestTs = ts
          bestName = candidateName
        }
      }

      for (const rule of recurringRules) {
        if (rule.createdByEmail.trim().toLowerCase() !== email) continue
        const candidateName = rule.createdByName?.trim()
        if (!candidateName) continue
        const ts = rule.updatedAt ?? rule.createdAt ?? 0
        if (ts > bestTs) {
          bestTs = ts
          bestName = candidateName
        }
      }

      resolvedDisplayName = bestName || getShortName(undefined, email)
    }

    return {
      email,
      displayName: resolvedDisplayName,
      shortName: getShortName(resolvedDisplayName, email),
      tone: getMemberTone(email),
    }
  })
}

export function getAttributionMembers(
  members: ReadonlyArray<HouseholdMember>
): HouseholdMember[] {
  const realMembers = members.filter((m) => !isFamilyEmail(m.email))
  return [FAMILY_MEMBER, ...realMembers]
}

export function getMemberPickerOptions(
  members: ReadonlyArray<HouseholdMember>,
  currentEmail?: string | null,
  currentName?: string | null
): HouseholdMember[] {
  const baseOptions = getAttributionMembers(members)
  const normalizedEmail = (currentEmail ?? '').trim().toLowerCase()
  if (
    !normalizedEmail ||
    baseOptions.some((m) => m.email === normalizedEmail)
  ) {
    return baseOptions
  }
  const trimmedName = currentName?.trim()
  const displayName = trimmedName || getShortName(undefined, normalizedEmail)
  return [
    ...baseOptions,
    {
      email: normalizedEmail,
      displayName,
      shortName: getShortName(displayName, normalizedEmail),
      tone: getMemberTone(normalizedEmail),
    },
  ]
}

export function getMemberOptionIdSuffix(email: string): string {
  const normalized = email.trim().toLowerCase()
  if (isFamilyEmail(normalized)) {
    return 'family'
  }
  if ((ALLOWED_EMAILS as readonly string[]).includes(normalized)) {
    return normalized.split('@')[0].replace(/[^a-z0-9]+/g, '-')
  }
  return (
    normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'member'
  )
}
