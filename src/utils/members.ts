import type { HouseholdUser, RecurringRule, Transaction } from '../types'

export const ALLOWED_EMAILS = [
  'awong605@gmail.com',
  'sokolovadi93@gmail.com',
] as const

export type MemberTone = 'primary' | 'secondary'

export interface HouseholdMember {
  email: string
  displayName: string
  shortName: string
  tone: MemberTone
}

export function isAllowedEmail(email?: string | null): boolean {
  if (!email) return false
  return (ALLOWED_EMAILS as readonly string[]).includes(
    email.trim().toLowerCase()
  )
}

export function getMemberTone(email: string): MemberTone {
  return email.trim().toLowerCase() === ALLOWED_EMAILS[0]
    ? 'primary'
    : 'secondary'
}

export function getShortName(
  displayName?: string | null,
  email?: string
): string {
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

export function getMemberPickerOptions(
  members: ReadonlyArray<HouseholdMember>,
  currentEmail?: string | null,
  currentName?: string | null
): HouseholdMember[] {
  const normalizedEmail = (currentEmail ?? '').trim().toLowerCase()
  if (!normalizedEmail || members.some((m) => m.email === normalizedEmail)) {
    return [...members]
  }
  const trimmedName = currentName?.trim()
  const displayName = trimmedName || getShortName(undefined, normalizedEmail)
  return [
    ...members,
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
  if ((ALLOWED_EMAILS as readonly string[]).includes(normalized)) {
    return normalized.split('@')[0].replace(/[^a-z0-9]+/g, '-')
  }
  return (
    normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'member'
  )
}
