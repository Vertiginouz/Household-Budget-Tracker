import assert from 'node:assert/strict'
import test from 'node:test'
import type { CategoryLimits, RecurringRule, Transaction } from '../src/types.ts'
import {
  BACKUP_SCHEMA_VERSION,
  buildBackupDashboardMeta,
  createBackupPayload,
  DEFAULT_BACKUP_SETTINGS,
  DEFAULT_DASHBOARD_MEMBERS,
  normalizeBackupSettings,
  parseAndValidateBackupPayload,
  planBackupRestore,
  shouldRunScheduledBackup,
  validateAppsScriptUrl,
} from '../src/utils/backup.ts'

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    type: 'expense',
    amount: 42.5,
    category: 'Groceries',
    note: 'Trader Joe’s',
    date: '2026-12-15',
    loggedByName: 'Andrew Wong',
    loggedByEmail: 'awong605@gmail.com',
    createdAt: 1700000001000,
    ...overrides,
  }
}

function makeRule(overrides: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id: 'rule-1',
    type: 'expense',
    amount: 2200,
    category: 'Housing/Bills',
    note: 'Rent',
    frequency: 'monthly',
    dayOfMonth: 1,
    startDate: '2026-11-01',
    endDate: null,
    paused: false,
    lastGeneratedDate: '2026-12-01',
    createdByName: 'Andrew Wong',
    createdByEmail: 'awong605@gmail.com',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    ...overrides,
  }
}

test('DEFAULT_BACKUP_SETTINGS defaults to weekly frequency', () => {
  assert.equal(DEFAULT_BACKUP_SETTINGS.frequency, 'weekly')
  assert.equal(DEFAULT_BACKUP_SETTINGS.webhookUrl, null)
  assert.equal(DEFAULT_BACKUP_SETTINGS.lastSyncAt, null)

  const normalized = normalizeBackupSettings({ frequency: 'invalid' as never, webhookUrl: '  https://script.google.com/macros/s/abc/exec  ' })
  assert.equal(normalized.frequency, 'weekly')
  assert.equal(normalized.webhookUrl, 'https://script.google.com/macros/s/abc/exec')
})

test('validateAppsScriptUrl accepts valid deployed Exec URLs and rejects invalid URLs', () => {
  const validStandard = validateAppsScriptUrl(
    'https://script.google.com/macros/s/AKfycbx123_abc-XYZ/exec'
  )
  assert.equal(validStandard.valid, true)
  if (validStandard.valid) {
    assert.equal(
      validStandard.normalizedUrl,
      'https://script.google.com/macros/s/AKfycbx123_abc-XYZ/exec'
    )
  }

  const validWorkspace = validateAppsScriptUrl(
    'https://script.google.com/a/macros/example.com/s/AKfycbx999/exec/'
  )
  assert.equal(validWorkspace.valid, true)
  if (validWorkspace.valid) {
    assert.equal(
      validWorkspace.normalizedUrl,
      'https://script.google.com/a/macros/example.com/s/AKfycbx999/exec'
    )
  }

  assert.equal(validateAppsScriptUrl('').valid, false)
  assert.equal(validateAppsScriptUrl('not-a-url').valid, false)
  assert.equal(
    validateAppsScriptUrl('http://script.google.com/macros/s/abc/exec').valid,
    false
  )
  assert.equal(
    validateAppsScriptUrl('https://evil.example.com/macros/s/abc/exec').valid,
    false
  )

  const devUrl = validateAppsScriptUrl('https://script.google.com/macros/s/abc/dev')
  assert.equal(devUrl.valid, false)
  if (!devUrl.valid) {
    assert.match(devUrl.error, /\/exec/)
  }

  const editorUrl = validateAppsScriptUrl('https://script.google.com/home/projects/123/edit')
  assert.equal(editorUrl.valid, false)
})

test('createBackupPayload produces deterministic sorted snapshot and round-trips through parseAndValidateBackupPayload', () => {
  const txA = makeTx({
    id: 'tx-b',
    date: '2026-12-10',
    amount: 12.349,
    category: 'Health/Personal' as never,
    loggedByEmail: 'AWONG605@GMAIL.COM',
    note: '  Pharmacy  ',
  })
  const txB = makeTx({
    id: 'tx-a',
    date: '2026-12-18',
    type: 'savings',
    category: 'Vacation',
    amount: 500,
    recurringRuleId: 'rule-1',
    isRecurring: true,
  })
  const rule = makeRule({
    id: 'rule-2',
    frequency: 'weekly',
    dayOfMonth: 15,
    createdByEmail: 'SOKOLOVADI93@GMAIL.COM',
  })
  const limits: CategoryLimits = {
    Shopping: 250,
    Groceries: 600.456,
  }

  const payload = createBackupPayload({
    transactions: [txA, txB],
    recurringRules: [rule],
    categoryLimits: limits,
    appVersion: '2.3',
    syncedAt: '2026-12-23T17:00:00.000Z',
  })

  assert.equal(payload.schemaVersion, BACKUP_SCHEMA_VERSION)
  assert.equal(payload.transactions[0].id, 'tx-a')
  assert.equal(payload.transactions[1].id, 'tx-b')
  assert.equal(payload.transactions[1].amount, 12.35)
  assert.equal(payload.transactions[1].category, 'Health')
  assert.equal(payload.transactions[1].loggedByEmail, 'awong605@gmail.com')
  assert.equal(payload.transactions[1].note, 'Pharmacy')
  assert.equal(payload.recurringRules[0].dayOfMonth, null)
  assert.equal(payload.recurringRules[0].createdByEmail, 'sokolovadi93@gmail.com')
  assert.deepEqual(Object.keys(payload.categoryLimits), ['Groceries', 'Shopping'])
  assert.equal(payload.categoryLimits.Groceries, 600.46)

  const parsed = parseAndValidateBackupPayload(JSON.stringify(payload))
  assert.equal(parsed.ok, true)
  if (parsed.ok) {
    assert.deepEqual(parsed.payload, payload)
  }
})

test('parseAndValidateBackupPayload rejects malformed payloads with clear errors', () => {
  const base = createBackupPayload({
    transactions: [makeTx()],
    recurringRules: [makeRule()],
    categoryLimits: { Groceries: 500 },
    appVersion: '2.3',
    syncedAt: '2026-12-23T17:00:00.000Z',
  })

  // Wrong schema version
  assert.equal(
    parseAndValidateBackupPayload({ ...base, schemaVersion: 2 }).ok,
    false
  )

  // Invalid date
  const badDate = parseAndValidateBackupPayload({
    ...base,
    transactions: [makeTx({ date: '2026-02-30' })],
  })
  assert.equal(badDate.ok, false)
  if (!badDate.ok) assert.match(badDate.error, /date/i)

  // Non-positive amount
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      transactions: [makeTx({ amount: 0 })],
    }).ok,
    false
  )
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      transactions: [makeTx({ amount: -10 })],
    }).ok,
    false
  )
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      transactions: [makeTx({ amount: Number.NaN })],
    }).ok,
    false
  )

  // Invalid type & mismatched category
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      transactions: [makeTx({ type: 'transfer' as never })],
    }).ok,
    false
  )
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      transactions: [makeTx({ type: 'income', category: 'Groceries' })],
    }).ok,
    false
  )

  // Slash in ID & duplicate ID
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      transactions: [makeTx({ id: 'bad/id' })],
    }).ok,
    false
  )
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      transactions: [makeTx({ id: 'dup' }), makeTx({ id: 'dup' })],
    }).ok,
    false
  )

  // Invalid recurring rule fields
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      recurringRules: [makeRule({ dayOfMonth: 32 })],
    }).ok,
    false
  )
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      recurringRules: [makeRule({ startDate: '2026-12-10', endDate: '2026-12-01' })],
    }).ok,
    false
  )
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      recurringRules: [makeRule({ paused: 'false' as never })],
    }).ok,
    false
  )

  // Invalid category limits
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      categoryLimits: { UnknownCategory: 100 } as never,
    }).ok,
    false
  )
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      categoryLimits: { Groceries: -50 },
    }).ok,
    false
  )
})

test('planBackupRestore computes exact diffs for merge, replace, and idempotent re-run', () => {
  const sharedTx = makeTx({ id: 'tx-same', amount: 100, note: 'Unchanged' })
  const currentOnlyTx = makeTx({ id: 'tx-local-only', amount: 25 })
  const modifiedCurrentTx = makeTx({ id: 'tx-mod', amount: 50, note: 'Old note' })
  const modifiedIncomingTx = makeTx({ id: 'tx-mod', amount: 75, note: 'New note' })
  const incomingNewTx = makeTx({ id: 'tx-new', amount: 19.99 })

  const sharedRule = makeRule({ id: 'rule-same' })
  const localOnlyRule = makeRule({ id: 'rule-local-only' })
  const incomingNewRule = makeRule({ id: 'rule-new', note: 'Internet' })

  const current = {
    transactions: [sharedTx, currentOnlyTx, modifiedCurrentTx],
    recurringRules: [sharedRule, localOnlyRule],
    categoryLimits: { Groceries: 600, 'Dining Out': 250, Shopping: 200 },
  }

  const incoming = createBackupPayload({
    transactions: [sharedTx, modifiedIncomingTx, incomingNewTx],
    recurringRules: [sharedRule, incomingNewRule],
    categoryLimits: { Groceries: 600, 'Dining Out': 300, Travel: 400 },
    appVersion: '2.3',
    syncedAt: '2026-12-23T17:00:00.000Z',
  })

  // Merge mode: never deletes current-only items
  const mergePlan = planBackupRestore(current, incoming, 'merge')
  assert.equal(mergePlan.hasChanges, true)
  assert.deepEqual(mergePlan.counts.transactions, {
    total: 3,
    new: 1,
    updated: 1,
    unchanged: 1,
    removed: 0,
  })
  assert.deepEqual(mergePlan.operations.transactionIdsToDelete, [])
  assert.deepEqual(mergePlan.counts.recurringRules, {
    total: 2,
    new: 1,
    updated: 0,
    unchanged: 1,
    removed: 0,
  })
  assert.deepEqual(mergePlan.counts.categoryLimits, {
    total: 3,
    new: 1,
    updated: 1,
    unchanged: 1,
    removed: 0,
  })
  assert.deepEqual(mergePlan.operations.nextCategoryLimits, {
    Groceries: 600,
    'Dining Out': 300,
    Shopping: 200,
    Travel: 400,
  })

  // Replace mode: marks current-only items for removal
  const replacePlan = planBackupRestore(current, incoming, 'replace')
  assert.deepEqual(replacePlan.counts.transactions, {
    total: 3,
    new: 1,
    updated: 1,
    unchanged: 1,
    removed: 1,
  })
  assert.deepEqual(replacePlan.operations.transactionIdsToDelete, ['tx-local-only'])
  assert.deepEqual(replacePlan.counts.recurringRules, {
    total: 2,
    new: 1,
    updated: 0,
    unchanged: 1,
    removed: 1,
  })
  assert.deepEqual(replacePlan.operations.recurringRuleIdsToDelete, [
    'rule-local-only',
  ])
  assert.deepEqual(replacePlan.counts.categoryLimits, {
    total: 3,
    new: 1,
    updated: 1,
    unchanged: 1,
    removed: 1,
  })
  assert.deepEqual(replacePlan.operations.nextCategoryLimits, {
    Groceries: 600,
    'Dining Out': 300,
    Travel: 400,
  })

  // Idempotent when current already matches incoming
  const idempotent = planBackupRestore(
    {
      transactions: incoming.transactions,
      recurringRules: incoming.recurringRules,
      categoryLimits: incoming.categoryLimits,
    },
    incoming,
    'replace'
  )
  assert.equal(idempotent.hasChanges, false)
  assert.equal(idempotent.operations.transactionsToUpsert.length, 0)
  assert.equal(idempotent.operations.transactionIdsToDelete.length, 0)
  assert.equal(idempotent.operations.shouldUpdateCategoryLimits, false)
})

test('shouldRunScheduledBackup honors frequency thresholds, missing lastSyncAt, and force flag', () => {
  const now = Date.parse('2026-12-23T08:00:00.000Z')
  const hour = 60 * 60 * 1000
  const day = 24 * hour

  // Missing or invalid lastSyncAt always runs
  assert.equal(shouldRunScheduledBackup({ frequency: 'monthly', lastSyncAt: null }, now), true)
  assert.equal(
    shouldRunScheduledBackup({ frequency: 'weekly', lastSyncAt: 'not-a-date' }, now),
    true
  )

  // Force always runs even if synced 1 minute ago
  assert.equal(
    shouldRunScheduledBackup(
      { frequency: 'monthly', lastSyncAt: new Date(now - 60_000).toISOString() },
      now,
      true
    ),
    true
  )

  // Daily: >= 20h
  assert.equal(
    shouldRunScheduledBackup(
      { frequency: 'daily', lastSyncAt: new Date(now - 19.9 * hour).toISOString() },
      now
    ),
    false
  )
  assert.equal(
    shouldRunScheduledBackup(
      { frequency: 'daily', lastSyncAt: new Date(now - 20 * hour).toISOString() },
      now
    ),
    true
  )

  // Weekly: >= 6.5d
  assert.equal(
    shouldRunScheduledBackup(
      { frequency: 'weekly', lastSyncAt: new Date(now - 6.4 * day).toISOString() },
      now
    ),
    false
  )
  assert.equal(
    shouldRunScheduledBackup(
      { frequency: 'weekly', lastSyncAt: new Date(now - 6.5 * day).toISOString() },
      now
    ),
    true
  )

  // Bi-weekly: >= 13.5d
  assert.equal(
    shouldRunScheduledBackup(
      { frequency: 'biweekly', lastSyncAt: new Date(now - 13.4 * day).toISOString() },
      now
    ),
    false
  )
  assert.equal(
    shouldRunScheduledBackup(
      { frequency: 'biweekly', lastSyncAt: new Date(now - 13.5 * day).toISOString() },
      now
    ),
    true
  )

  // Monthly: >= 29.5d
  assert.equal(
    shouldRunScheduledBackup(
      { frequency: 'monthly', lastSyncAt: new Date(now - 29.4 * day).toISOString() },
      now
    ),
    false
  )
  assert.equal(
    shouldRunScheduledBackup(
      { frequency: 'monthly', lastSyncAt: new Date(now - 29.5 * day).toISOString() },
      now
    ),
    true
  )
})

test('buildBackupDashboardMeta deduplicates custom categories/members and falls back cleanly', () => {
  const defaults = buildBackupDashboardMeta()
  assert.ok(defaults.expenseCategories.includes('Groceries'))
  assert.ok(defaults.savingsCategories.includes('Vacation'))
  assert.deepEqual(defaults.excludedFromLeftoverCategories, ['Pre-tax retirement'])
  assert.deepEqual(defaults.members, [...DEFAULT_DASHBOARD_MEMBERS])

  const custom = buildBackupDashboardMeta({
    expenseCategories: [' Groceries ', 'Groceries', 'Subscriptions', ''],
    savingsCategories: ['Vacation', 'Emergency Fund', 'Vacation'],
    members: [
      { name: 'Andrew', email: 'AWONG605@GMAIL.COM' },
      { name: 'Duplicate Andrew', email: 'awong605@gmail.com' },
      { name: 'Guest', email: 'guest@example.com' },
    ],
    excludedFromLeftoverCategories: ['Pre-tax retirement', 'HSA', 'HSA'],
  })

  assert.deepEqual(custom.expenseCategories, ['Groceries', 'Subscriptions'])
  assert.deepEqual(custom.savingsCategories, ['Vacation', 'Emergency Fund'])
  assert.deepEqual(custom.members, [
    { name: 'Andrew', email: 'awong605@gmail.com' },
    { name: 'Guest', email: 'guest@example.com' },
  ])
  assert.deepEqual(custom.excludedFromLeftoverCategories, [
    'Pre-tax retirement',
    'HSA',
  ])
})

test('parseAndValidateBackupPayload accepts omitted or valid dashboardMeta and rejects malformed dashboardMeta', () => {
  const base = createBackupPayload({
    transactions: [makeTx()],
    recurringRules: [makeRule()],
    categoryLimits: { Groceries: 500 },
    appVersion: '2.3',
    syncedAt: '2026-12-23T17:00:00.000Z',
  })

  // Omitted dashboardMeta (legacy Sheet payload) stays valid and populates defaults
  const withoutMeta = { ...base }
  delete withoutMeta.dashboardMeta
  const parsedLegacy = parseAndValidateBackupPayload(withoutMeta)
  assert.equal(parsedLegacy.ok, true)
  if (parsedLegacy.ok) {
    assert.deepEqual(parsedLegacy.payload.dashboardMeta, buildBackupDashboardMeta())
  }

  // Valid custom dashboardMeta round-trips
  const customMeta = buildBackupDashboardMeta({
    expenseCategories: ['Groceries', 'Subscriptions'],
    savingsCategories: ['Vacation', 'Pre-tax retirement'],
    members: [
      { name: 'Andrew', email: 'awong605@gmail.com' },
      { name: 'Diana', email: 'sokolovadi93@gmail.com' },
      { name: 'Family', email: 'family@hearth.local' },
    ],
  })
  const parsedCustom = parseAndValidateBackupPayload({
    ...base,
    dashboardMeta: customMeta,
  })
  assert.equal(parsedCustom.ok, true)
  if (parsedCustom.ok) {
    assert.deepEqual(parsedCustom.payload.dashboardMeta, customMeta)
  }

  // Malformed dashboardMeta rejected
  assert.equal(
    parseAndValidateBackupPayload({ ...base, dashboardMeta: 'bad' as never }).ok,
    false
  )
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      dashboardMeta: { expenseCategories: 'Groceries' } as never,
    }).ok,
    false
  )
  assert.equal(
    parseAndValidateBackupPayload({
      ...base,
      dashboardMeta: { members: 'Andrew' } as never,
    }).ok,
    false
  )
})
