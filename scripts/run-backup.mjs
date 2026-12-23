import { createSign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const SCHEDULE_THRESHOLDS_MS = {
  daily: 20 * HOUR_MS,
  weekly: 6.5 * DAY_MS,
  biweekly: 13.5 * DAY_MS,
  monthly: 29.5 * DAY_MS,
}
const RECURRING_RULE_DOC_PREFIX = 'recurring_'
const DEFAULT_FREQUENCY = 'weekly'

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function redactSecret(text, secrets) {
  let out = String(text || '')
  for (const s of secrets) {
    if (s && s.length >= 4) {
      out = out.split(s).join('[REDACTED]')
    }
  }
  return out.slice(0, 400)
}

function shouldRunScheduledBackup(settings, nowMs, force) {
  if (force) return true
  if (!settings || !settings.lastSyncAt) return true
  const lastMs = Date.parse(settings.lastSyncAt)
  if (!Number.isFinite(lastMs)) return true
  const freq =
    settings.frequency && Object.hasOwn(SCHEDULE_THRESHOLDS_MS, settings.frequency)
      ? settings.frequency
      : DEFAULT_FREQUENCY
  return nowMs - lastMs >= SCHEDULE_THRESHOLDS_MS[freq]
}

function decodeFirestoreValue(value) {
  if (!value || typeof value !== 'object') return undefined
  if ('nullValue' in value) return null
  if ('booleanValue' in value) return Boolean(value.booleanValue)
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return Number(value.doubleValue)
  if ('stringValue' in value) return String(value.stringValue)
  if ('timestampValue' in value) return String(value.timestampValue)
  if ('arrayValue' in value) {
    const vals = value.arrayValue?.values ?? []
    return vals.map(decodeFirestoreValue)
  }
  if ('mapValue' in value) {
    const fields = value.mapValue?.fields ?? {}
    const out = {}
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v)
    }
    return out
  }
  return undefined
}

function decodeFirestoreDoc(doc) {
  const name = String(doc?.name || '')
  const id = name.split('/').pop() || ''
  const fields = doc?.fields ?? {}
  const data = {}
  for (const [k, v] of Object.entries(fields)) {
    data[k] = decodeFirestoreValue(v)
  }
  return { id, data }
}

function encodeFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null }
  if (typeof val === 'boolean') return { booleanValue: val }
  if (typeof val === 'number') {
    return Number.isInteger(val)
      ? { integerValue: String(val) }
      : { doubleValue: val }
  }
  if (typeof val === 'string') return { stringValue: val }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeFirestoreValue) } }
  }
  if (typeof val === 'object') {
    const fields = {}
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v)
      }
    }
    return { mapValue: { fields } }
  }
  return { stringValue: String(val) }
}

async function getAccessToken(serviceAccount) {
  const nowSec = Math.floor(Date.now() / 1000)
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: serviceAccount.token_uri || 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    })
  )
  const signingInput = `${header}.${claimSet}`
  const signer = createSign('RSA-SHA256')
  signer.update(signingInput)
  signer.end()
  const signature = signer
    .sign(serviceAccount.private_key, 'base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')

  const tokenUrl =
    serviceAccount.token_uri || 'https://oauth2.googleapis.com/token'
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${signingInput}.${signature}`,
    }),
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`OAuth token exchange failed (HTTP ${res.status}): ${text}`)
  }
  const json = JSON.parse(text)
  if (!json.access_token) {
    throw new Error('OAuth token response missing access_token.')
  }
  return json.access_token
}

async function firestoreGetDoc(baseUrl, path, token) {
  const res = await fetch(`${baseUrl}/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (res.status === 404) return null
  if (!res.ok) {
    throw new Error(`Firestore GET ${path} failed (HTTP ${res.status})`)
  }
  return decodeFirestoreDoc(await res.json())
}

async function firestoreListCollection(baseUrl, collectionName, token) {
  const docs = []
  let pageToken = ''
  do {
    const params = new URLSearchParams({ pageSize: '300' })
    if (pageToken) params.set('pageToken', pageToken)
    const res = await fetch(`${baseUrl}/${collectionName}?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) {
      throw new Error(
        `Firestore LIST ${collectionName} failed (HTTP ${res.status})`
      )
    }
    const json = await res.json()
    for (const rawDoc of json.documents ?? []) {
      docs.push(decodeFirestoreDoc(rawDoc))
    }
    pageToken = json.nextPageToken || ''
  } while (pageToken)
  return docs
}

async function firestorePatchDoc(baseUrl, path, patchFields, token) {
  const fieldPaths = Object.keys(patchFields)
  const params = new URLSearchParams()
  for (const key of fieldPaths) {
    params.append('updateMask.fieldPaths', key)
  }
  const encodedFields = {}
  for (const [k, v] of Object.entries(patchFields)) {
    encodedFields[k] = encodeFirestoreValue(v)
  }
  const res = await fetch(`${baseUrl}/${path}?${params.toString()}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: encodedFields }),
  })
  if (!res.ok) {
    throw new Error(`Firestore PATCH ${path} failed (HTTP ${res.status})`)
  }
}

function readAppVersion() {
  try {
    const versionPath = resolve(process.cwd(), 'public/version.json')
    const parsed = JSON.parse(readFileSync(versionPath, 'utf-8'))
    return String(parsed.version || 'unknown')
  } catch {
    return 'unknown'
  }
}

function roundMoney(val) {
  return Math.round((Number(val) || 0) * 100) / 100
}

function normalizeExpenseCategory(cat) {
  const trimmed = String(cat || '').trim()
  if (trimmed === 'Health/Personal') return 'Health'
  return trimmed || 'Other'
}

const DEFAULT_EXPENSE_CATEGORIES = [
  'Groceries',
  'Dining Out',
  'Housing/Bills',
  'Transportation',
  'Shopping',
  'Health',
  'Pets',
  'Travel',
  'Entertainment',
  'Government',
  'Insurance',
  'Education',
  'Home Improvement',
  'Personal Care',
  'Services',
  'Other',
]

const DEFAULT_SAVINGS_CATEGORIES = [
  'Vacation',
  'House',
  'Cars',
  'Personal',
  'Guilt-free',
  'Pre-tax retirement',
  'After-tax retirement',
  'Savings',
]

const DEFAULT_EXCLUDED_FROM_LEFTOVER_CATEGORIES = ['Pre-tax retirement']

const DEFAULT_MEMBERS = [
  { name: 'Andrew', email: 'awong605@gmail.com' },
  { name: 'Diana', email: 'sokolovadi93@gmail.com' },
  { name: 'Family', email: 'family@hearth.local' },
]

function shortNameFrom(displayName, email) {
  const normalizedEmail = String(email || '').trim().toLowerCase()
  if (normalizedEmail === 'family@hearth.local') return 'Family'
  const trimmed = String(displayName || '').trim()
  if (trimmed) return trimmed.split(/\s+/)[0]
  return normalizedEmail.split('@')[0] || 'Member'
}

function resolveDashboardMeta(transactions, recurringRules, categoryLimits) {
  const expSet = new Set(DEFAULT_EXPENSE_CATEGORIES)
  for (const tx of transactions) {
    if (tx.type === 'expense' && tx.category) expSet.add(tx.category)
  }
  for (const cat of Object.keys(categoryLimits)) {
    if (cat) expSet.add(cat)
  }

  const savSet = new Set(DEFAULT_SAVINGS_CATEGORIES)
  for (const tx of transactions) {
    if (tx.type === 'savings' && tx.category) savSet.add(tx.category)
  }

  const membersByEmail = new Map()
  for (const base of DEFAULT_MEMBERS) {
    let bestTs = -Infinity
    let bestName = ''
    for (const tx of transactions) {
      if (tx.loggedByEmail !== base.email) continue
      const ts = tx.createdAt || 0
      if (ts > bestTs && tx.loggedByName) {
        bestTs = ts
        bestName = shortNameFrom(tx.loggedByName, base.email)
      }
    }
    for (const rule of recurringRules) {
      if (rule.createdByEmail !== base.email) continue
      const ts = rule.updatedAt ?? rule.createdAt ?? 0
      if (ts > bestTs && rule.createdByName) {
        bestTs = ts
        bestName = shortNameFrom(rule.createdByName, base.email)
      }
    }
    membersByEmail.set(base.email, {
      name: bestName || base.name,
      email: base.email,
    })
  }

  for (const tx of transactions) {
    if (tx.loggedByEmail && !membersByEmail.has(tx.loggedByEmail)) {
      membersByEmail.set(tx.loggedByEmail, {
        name: shortNameFrom(tx.loggedByName, tx.loggedByEmail),
        email: tx.loggedByEmail,
      })
    }
  }

  return {
    expenseCategories: Array.from(expSet),
    savingsCategories: Array.from(savSet),
    members: Array.from(membersByEmail.values()),
    excludedFromLeftoverCategories: [...DEFAULT_EXCLUDED_FROM_LEFTOVER_CATEGORIES],
  }
}

function buildPayload(txDocs, settingsDocs, appVersion, syncedAt) {
  const transactions = txDocs
    .map(({ id, data }) => {
      const type =
        data.type === 'income'
          ? 'income'
          : data.type === 'savings'
            ? 'savings'
            : 'expense'
      const recurringRuleId =
        typeof data.recurringRuleId === 'string' && data.recurringRuleId.trim()
          ? data.recurringRuleId.trim()
          : undefined
      const isRecurring = Boolean(data.isRecurring || recurringRuleId)
      const obj = {
        id,
        type,
        amount: roundMoney(data.amount),
        category:
          type === 'expense'
            ? normalizeExpenseCategory(data.category)
            : String(data.category || 'Other').trim(),
        note: String(data.note ?? '').trim(),
        date: String(data.date ?? '').trim(),
        loggedByName: String(data.loggedByName ?? '').trim() || 'Member',
        loggedByEmail: String(data.loggedByEmail ?? '').trim().toLowerCase(),
        createdAt: Math.round(Number(data.createdAt) || 0),
      }
      if (recurringRuleId) obj.recurringRuleId = recurringRuleId
      if (isRecurring) obj.isRecurring = true
      return obj
    })
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date)
      if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
      return a.id.localeCompare(b.id)
    })

  let categoryLimits = {}
  const recurringRules = []

  for (const { id, data } of settingsDocs) {
    if (id === 'budgets') {
      if (data.limits && typeof data.limits === 'object') {
        for (const [k, v] of Object.entries(data.limits)) {
          const val = Number(v)
          if (Number.isFinite(val) && val > 0) {
            const targetKey = normalizeExpenseCategory(k)
            if (categoryLimits[targetKey] === undefined || k === targetKey) {
              categoryLimits[targetKey] = roundMoney(val)
            }
          }
        }
      }
      continue
    }

    if (id.startsWith(RECURRING_RULE_DOC_PREFIX) || data.docType === 'recurringRule') {
      const ruleId =
        typeof data.id === 'string' && data.id.trim()
          ? data.id.trim()
          : id.slice(RECURRING_RULE_DOC_PREFIX.length)
      const type =
        data.type === 'income'
          ? 'income'
          : data.type === 'savings'
            ? 'savings'
            : 'expense'
      const freq =
        data.frequency === 'weekly' ||
        data.frequency === 'biweekly' ||
        data.frequency === 'monthly' ||
        data.frequency === 'yearly'
          ? data.frequency
          : 'monthly'
      const createdAt = Math.round(Number(data.createdAt) || 0)
      const updatedAt =
        typeof data.updatedAt === 'number' && Number.isFinite(data.updatedAt)
          ? Math.round(data.updatedAt)
          : createdAt

      recurringRules.push({
        id: ruleId,
        type,
        amount: roundMoney(data.amount),
        category:
          type === 'expense'
            ? normalizeExpenseCategory(data.category)
            : String(data.category || 'Other').trim(),
        note: String(data.note ?? '').trim(),
        frequency: freq,
        dayOfMonth:
          freq === 'monthly' && typeof data.dayOfMonth === 'number'
            ? data.dayOfMonth
            : null,
        startDate: String(data.startDate ?? '').trim(),
        endDate:
          typeof data.endDate === 'string' && data.endDate.trim()
            ? data.endDate.trim()
            : null,
        paused: Boolean(data.paused),
        lastGeneratedDate:
          typeof data.lastGeneratedDate === 'string' &&
          data.lastGeneratedDate.trim()
            ? data.lastGeneratedDate.trim()
            : null,
        createdByName: String(data.createdByName ?? '').trim() || 'Member',
        createdByEmail: String(data.createdByEmail ?? '').trim().toLowerCase(),
        createdAt,
        updatedAt,
      })
    }
  }

  recurringRules.sort((a, b) => {
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
    return a.id.localeCompare(b.id)
  })

  return {
    schemaVersion: 1,
    appVersion,
    syncedAt,
    transactions,
    recurringRules,
    categoryLimits,
    dashboardMeta: resolveDashboardMeta(
      transactions,
      recurringRules,
      categoryLimits
    ),
  }
}

async function main() {
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  const envWebhookUrl = (process.env.GOOGLE_APPS_SCRIPT_URL || '').trim()
  const webhookSecret = (process.env.BACKUP_WEBHOOK_SECRET || '').trim()
  const forceBackup = process.env.FORCE_BACKUP === 'true'

  if (!saRaw) {
    throw new Error('Missing FIREBASE_SERVICE_ACCOUNT_JSON environment variable.')
  }
  if (!webhookSecret) {
    throw new Error('Missing BACKUP_WEBHOOK_SECRET environment variable.')
  }

  const serviceAccount = JSON.parse(saRaw)
  const projectId = serviceAccount.project_id
  if (!projectId || !serviceAccount.client_email || !serviceAccount.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing required fields.')
  }

  const secretsToRedact = [webhookSecret, serviceAccount.private_key]
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`
  const token = await getAccessToken(serviceAccount)
  secretsToRedact.push(token)

  const backupDoc = await firestoreGetDoc(baseUrl, 'settings/backup', token)
  const backupSettings = backupDoc?.data ?? { frequency: DEFAULT_FREQUENCY }
  const frequency = backupSettings.frequency || DEFAULT_FREQUENCY

  if (!shouldRunScheduledBackup(backupSettings, Date.now(), forceBackup)) {
    console.log(
      `Backup not due yet (frequency=${frequency}, lastSyncAt=${backupSettings.lastSyncAt}). Exiting cleanly.`
    )
    return
  }

  const webhookUrl = envWebhookUrl || String(backupSettings.webhookUrl || '').trim()
  if (!webhookUrl) {
    throw new Error(
      'No Google Apps Script Web App URL configured (set GOOGLE_APPS_SCRIPT_URL secret or configure it in Hearth).'
    )
  }

  try {
    const [txDocs, settingsDocs] = await Promise.all([
      firestoreListCollection(baseUrl, 'transactions', token),
      firestoreListCollection(baseUrl, 'settings', token),
    ])

    const syncedAt = new Date().toISOString()
    const appVersion = readAppVersion()
    const payload = buildPayload(txDocs, settingsDocs, appVersion, syncedAt)

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify({
        action: 'sync',
        source: 'scheduled',
        secret: webhookSecret,
        payload,
      }),
    })

    const responseText = await response.text()
    let data = null
    try {
      data = JSON.parse(responseText)
    } catch {
      throw new Error(
        `Apps Script returned non-JSON response (HTTP ${response.status}).`
      )
    }

    if (!response.ok || !data || data.ok !== true) {
      const msg =
        data && typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : `Apps Script sync failed (HTTP ${response.status}).`
      throw new Error(msg)
    }

    const counts = {
      transactions:
        Number(data.counts?.transactions) || payload.transactions.length,
      recurringRules:
        Number(data.counts?.recurringRules) || payload.recurringRules.length,
      categoryLimits:
        Number(data.counts?.categoryLimits) ||
        Object.keys(payload.categoryLimits).length,
    }

    await firestorePatchDoc(
      baseUrl,
      'settings/backup',
      {
        lastSyncAt:
          typeof data.syncedAt === 'string' && data.syncedAt
            ? data.syncedAt
            : syncedAt,
        lastSyncSource: 'scheduled',
        lastSyncStatus: 'success',
        lastSyncError: null,
        lastSyncCounts: counts,
        ...(typeof data.sheetUrl === 'string' && data.sheetUrl.startsWith('https://')
          ? { sheetUrl: data.sheetUrl }
          : {}),
      },
      token
    )

    console.log(
      `Scheduled backup complete: ${counts.transactions} transactions, ${counts.recurringRules} recurring rules, ${counts.categoryLimits} category limits.`
    )
  } catch (err) {
    const safeError = redactSecret(
      err instanceof Error ? err.message : String(err),
      secretsToRedact
    )
    try {
      await firestorePatchDoc(
        baseUrl,
        'settings/backup',
        {
          lastSyncStatus: 'error',
          lastSyncError: safeError,
        },
        token
      )
    } catch {
      // Preserve original error output
    }
    throw new Error(safeError)
  }
}

main().catch((err) => {
  console.error('Scheduled backup failed:', err instanceof Error ? err.message : err)
  process.exit(1)
})
