import assert from 'node:assert/strict'
import test from 'node:test'
import type { HouseholdUser, RecurringRule, Transaction } from '../src/types.ts'
import {
  ALLOWED_EMAILS,
  FAMILY_MEMBER,
  FAMILY_MEMBER_EMAIL,
  FAMILY_MEMBER_NAME,
  getAttributionMembers,
  getMemberOptionIdSuffix,
  getMemberPickerOptions,
  getMemberPillClasses,
  getMemberTone,
  getShortName,
  isAllowedEmail,
  isFamilyEmail,
  resolveHouseholdMembers,
} from '../src/utils/members.ts'

function makeUser(overrides: Partial<HouseholdUser> = {}): HouseholdUser {
  return {
    uid: 'u1',
    displayName: 'Alex Wong',
    email: 'awong605@gmail.com',
    photoURL: null,
    ...overrides,
  }
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx_1',
    type: 'expense',
    amount: 25,
    category: 'Groceries',
    note: 'Market',
    date: '2026-05-01',
    loggedByName: 'Alex Wong',
    loggedByEmail: 'awong605@gmail.com',
    createdAt: 1700000000000,
    ...overrides,
  }
}

function makeRule(overrides: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id: 'rule_1',
    type: 'expense',
    amount: 100,
    category: 'Housing/Bills',
    note: 'Internet',
    frequency: 'monthly',
    dayOfMonth: 1,
    startDate: '2026-01-01',
    endDate: null,
    paused: false,
    lastGeneratedDate: null,
    createdByName: 'Alex Wong',
    createdByEmail: 'awong605@gmail.com',
    createdAt: 1700000000000,
    ...overrides,
  }
}

test('resolveHouseholdMembers resolves signed-in user and falls back when partner has no history', () => {
  const members = resolveHouseholdMembers(
    makeUser({
      email: 'AWONG605@GMAIL.COM',
      displayName: 'Alex Wong',
    }),
    [],
    []
  )

  assert.equal(members.length, 2)
  assert.deepEqual(members[0], {
    email: ALLOWED_EMAILS[0],
    displayName: 'Alex Wong',
    shortName: 'Alex',
    tone: 'primary',
  })
  assert.deepEqual(members[1], {
    email: ALLOWED_EMAILS[1],
    displayName: 'sokolovadi93',
    shortName: 'sokolovadi93',
    tone: 'secondary',
  })
})

test('resolveHouseholdMembers picks most recent non-empty name across transactions and recurring rules', () => {
  // Signed in as secondary member (case-insensitive), primary member has non-chronological history
  const secondaryUser = makeUser({
    uid: 'u2',
    email: 'SokolovaDi93@gmail.com',
    displayName: 'Diana Sokolova',
  })

  const transactions: Transaction[] = [
    makeTx({
      id: 'tx_newer',
      loggedByEmail: 'awong605@gmail.com',
      loggedByName: 'Alex W',
      createdAt: 2000,
    }),
    makeTx({
      id: 'tx_older',
      loggedByEmail: 'AWONG605@GMAIL.COM',
      loggedByName: 'Old Alex',
      createdAt: 1000,
    }),
    makeTx({
      id: 'tx_blank_newest',
      loggedByEmail: 'awong605@gmail.com',
      loggedByName: '   ',
      createdAt: 9000,
    }),
    makeTx({
      id: 'tx_secondary_newer',
      loggedByEmail: 'sokolovadi93@gmail.com',
      loggedByName: 'Historical Diana',
      createdAt: 9999,
    }),
  ]

  // Recurring rule with newer updatedAt overrides older transaction name for member 1
  const rulesFromRule: RecurringRule[] = [
    makeRule({
      id: 'rule_newer',
      createdByEmail: 'awong605@gmail.com',
      createdByName: 'Alexander Wong',
      createdAt: 1500,
      updatedAt: 3000,
    }),
  ]

  const resolvedWithRule = resolveHouseholdMembers(
    secondaryUser,
    transactions,
    rulesFromRule
  )
  assert.deepEqual(resolvedWithRule[0], {
    email: 'awong605@gmail.com',
    displayName: 'Alexander Wong',
    shortName: 'Alexander',
    tone: 'primary',
  })
  // currentUser.displayName still wins over older/newer history for signed-in email
  assert.deepEqual(resolvedWithRule[1], {
    email: 'sokolovadi93@gmail.com',
    displayName: 'Diana Sokolova',
    shortName: 'Diana',
    tone: 'secondary',
  })

  // When transaction is newer than recurring rule, transaction name wins
  const resolvedWithNewerTx = resolveHouseholdMembers(
    secondaryUser,
    [
      ...transactions,
      makeTx({
        id: 'tx_newest',
        loggedByEmail: 'awong605@gmail.com',
        loggedByName: 'Lex Wong',
        createdAt: 4000,
      }),
    ],
    rulesFromRule
  )
  assert.equal(resolvedWithNewerTx[0].displayName, 'Lex Wong')
  assert.equal(resolvedWithNewerTx[0].shortName, 'Lex')
})

test('getAttributionMembers and getMemberPickerOptions include Family and safely append legacy emails', () => {
  const baseMembers = resolveHouseholdMembers(makeUser(), [], [])

  const attribution = getAttributionMembers(baseMembers)
  assert.equal(attribution.length, 3)
  assert.deepEqual(attribution[0], FAMILY_MEMBER)
  assert.equal(attribution[1].email, ALLOWED_EMAILS[0])
  assert.equal(attribution[2].email, ALLOWED_EMAILS[1])

  // Deduplicates if Family is already present
  assert.equal(getAttributionMembers(attribution).length, 3)

  assert.equal(
    getMemberPickerOptions(baseMembers, 'awong605@gmail.com', 'Alex Wong')
      .length,
    3
  )
  assert.equal(
    getMemberPickerOptions(baseMembers, '  SOKOLOVADI93@GMAIL.COM ', '').length,
    3
  )
  assert.equal(
    getMemberPickerOptions(baseMembers, FAMILY_MEMBER_EMAIL, 'Family').length,
    3
  )
  assert.equal(getMemberPickerOptions(baseMembers, '', '').length, 3)

  const withLegacy = getMemberPickerOptions(
    baseMembers,
    'Legacy.Partner@Example.com',
    'Legacy Partner'
  )
  assert.equal(withLegacy.length, 4)
  assert.deepEqual(withLegacy[3], {
    email: 'legacy.partner@example.com',
    displayName: 'Legacy Partner',
    shortName: 'Legacy',
    tone: 'secondary',
  })

  const withLegacyFallbackName = getMemberPickerOptions(
    baseMembers,
    'old.member@example.com',
    '   '
  )
  assert.equal(withLegacyFallbackName[3].displayName, 'old.member')
  assert.equal(withLegacyFallbackName[3].shortName, 'old.member')
})

test('member utility helpers classify emails, tones, short names, pills, and option IDs safely', () => {
  assert.equal(isAllowedEmail('awong605@gmail.com'), true)
  assert.equal(isAllowedEmail(' SOKOLOVADI93@gmail.com '), true)
  assert.equal(isAllowedEmail(FAMILY_MEMBER_EMAIL), false)
  assert.equal(isAllowedEmail('FAMILY@HEARTH.LOCAL'), false)
  assert.equal(isAllowedEmail('other@example.com'), false)
  assert.equal(isAllowedEmail(null), false)

  assert.equal(isFamilyEmail(FAMILY_MEMBER_EMAIL), true)
  assert.equal(isFamilyEmail('  FAMILY@HEARTH.LOCAL  '), true)
  assert.equal(isFamilyEmail('awong605@gmail.com'), false)
  assert.equal(isFamilyEmail(null), false)

  assert.equal(getMemberTone(FAMILY_MEMBER_EMAIL), 'family')
  assert.equal(getMemberTone('  FAMILY@hearth.local '), 'family')
  assert.equal(getMemberTone('AWONG605@gmail.com'), 'primary')
  assert.equal(getMemberTone('sokolovadi93@gmail.com'), 'secondary')

  assert.match(getMemberPillClasses('family'), /amber/)
  assert.match(getMemberPillClasses('primary'), /indigo/)
  assert.match(getMemberPillClasses('secondary'), /teal/)

  assert.equal(
    getShortName('Shared Household', FAMILY_MEMBER_EMAIL),
    FAMILY_MEMBER_NAME
  )
  assert.equal(getShortName(undefined, FAMILY_MEMBER_EMAIL), FAMILY_MEMBER_NAME)
  assert.equal(getShortName('Alex Wong', 'awong605@gmail.com'), 'Alex')
  assert.equal(getShortName('  ', 'sokolovadi93@gmail.com'), 'sokolovadi93')
  assert.equal(getShortName(undefined, undefined), 'Member')

  assert.equal(getMemberOptionIdSuffix(FAMILY_MEMBER_EMAIL), 'family')
  assert.equal(getMemberOptionIdSuffix('awong605@gmail.com'), 'awong605')
  assert.equal(
    getMemberOptionIdSuffix('sokolovadi93@gmail.com'),
    'sokolovadi93'
  )
  assert.equal(
    getMemberOptionIdSuffix('awong605@example.com'),
    'awong605-example-com'
  )
})
