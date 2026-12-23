/**
 * Hearth Ledger — Google Apps Script Web App for Live Google Sheet Backup,
 * Hearth-Style Interactive Dashboard, and One-Click Restore.
 *
 * Script Properties required:
 *   BACKUP_WEBHOOK_SECRET  (required) Shared secret matching Hearth Backup modal & GitHub secret
 *
 * Optional Script Properties:
 *   SHEET_NAME             (default: 'Hearth Ledger')
 *   BACKUP_FOLDER_NAME     (default: 'Hearth Backups')
 *   HEARTH_SHEET_ID        (auto-populated after the first sync)
 *
 * Deploy as Web App:
 *   Execute as: Me
 *   Who has access: Anyone
 */

var DEFAULT_SHEET_NAME = 'Hearth Ledger'
var DEFAULT_BACKUP_FOLDER_NAME = 'Hearth Backups'
var MAX_SYNC_LOG_ROWS = 200
var BACKUP_SCHEMA_VERSION = 1

var TAB_DASHBOARD = 'Dashboard'
var TAB_TRANSACTIONS = 'Transactions'
var TAB_RECURRING_RULES = 'Recurring Rules'
var TAB_CATEGORY_LIMITS = 'Category Limits'
var TAB_SYNC_LOG = 'Sync Log'

var DEFAULT_EXPENSE_CATEGORIES = [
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

var DEFAULT_SAVINGS_CATEGORIES = [
  'Vacation',
  'House',
  'Cars',
  'Personal',
  'Guilt-free',
  'Pre-tax retirement',
  'After-tax retirement',
  'Savings',
]

var DEFAULT_EXCLUDED_CATEGORIES = ['Pre-tax retirement']

var DEFAULT_DASHBOARD_MEMBERS = [
  { name: 'Andrew', email: 'awong605@gmail.com' },
  { name: 'Diana', email: 'sokolovadi93@gmail.com' },
  { name: 'Family', email: 'family@hearth.local' },
]

var TRANSACTIONS_HEADERS = [
  'ID',
  'Date',
  'Month',
  'Type',
  'Category',
  'Amount',
  'Note',
  'Logged By',
  'Logged By Email',
  'Recurring',
  'Recurring Rule ID',
  'Created At',
]

var RECURRING_HEADERS = [
  'ID',
  'Type',
  'Category',
  'Amount',
  'Frequency',
  'Day of Month',
  'Start Date',
  'End Date',
  'Paused',
  'Last Generated Date',
  'Note',
  'Created By',
  'Created By Email',
  'Created At',
  'Updated At',
]

var LIMITS_HEADERS = ['Category', 'Monthly Target']

var SYNC_LOG_HEADERS = [
  'Synced At',
  'Source',
  'App Version',
  'Transactions',
  'Recurring Rules',
  'Category Limits',
]

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  )
}

function constantTimeEquals_(a, b) {
  var strA = String(a || '')
  var strB = String(b || '')
  if (strA.length === 0 || strA.length !== strB.length) {
    return false
  }
  var diff = 0
  for (var i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i)
  }
  return diff === 0
}

function escapeSheetText_(value) {
  if (value === null || value === undefined) return ''
  var s = String(value)
  if (s.length > 0 && /^[=+\-@\t\r]/.test(s)) {
    return "'" + s
  }
  return s
}

function formatDateCellValue_(val, tz) {
  if (val === null || val === undefined || val === '') return ''
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd')
  }
  var str = String(val).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10)
  }
  return str
}

function toBoolean_(val) {
  if (typeof val === 'boolean') return val
  if (typeof val === 'number') return val !== 0
  var normalized = String(val || '')
    .trim()
    .toLowerCase()
  return normalized === 'true' || normalized === 'yes' || normalized === '1'
}

function getConfig_() {
  var props = PropertiesService.getScriptProperties()
  return {
    props: props,
    secret: (props.getProperty('BACKUP_WEBHOOK_SECRET') || '').trim(),
    sheetName: (props.getProperty('SHEET_NAME') || DEFAULT_SHEET_NAME).trim(),
    folderName: (
      props.getProperty('BACKUP_FOLDER_NAME') || DEFAULT_BACKUP_FOLDER_NAME
    ).trim(),
    sheetId: (props.getProperty('HEARTH_SHEET_ID') || '').trim(),
  }
}

function getOrCreateFolder_(folderName) {
  if (!folderName) return null
  var folders = DriveApp.getFoldersByName(folderName)
  if (folders.hasNext()) {
    return folders.next()
  }
  return DriveApp.createFolder(folderName)
}

function getOrCreateSpreadsheet_(config, createIfMissing) {
  if (config.sheetId) {
    try {
      return SpreadsheetApp.openById(config.sheetId)
    } catch (e) {
      // Cached sheet ID was removed or inaccessible; fall back to search
    }
  }

  var files = DriveApp.getFilesByName(config.sheetName)
  while (files.hasNext()) {
    var file = files.next()
    if (
      file.getMimeType() === MimeType.GOOGLE_SHEETS &&
      !file.isTrashed()
    ) {
      config.props.setProperty('HEARTH_SHEET_ID', file.getId())
      return SpreadsheetApp.openById(file.getId())
    }
  }

  if (!createIfMissing) {
    return null
  }

  var ss = SpreadsheetApp.create(config.sheetName)
  var fileObj = DriveApp.getFileById(ss.getId())
  var folder = getOrCreateFolder_(config.folderName)
  if (folder) {
    fileObj.moveTo(folder)
  }
  config.props.setProperty('HEARTH_SHEET_ID', ss.getId())
  return ss
}

function getOrCreateSheet_(ss, name) {
  var sheet = ss.getSheetByName(name)
  if (!sheet) {
    sheet = ss.insertSheet(name)
  }
  return sheet
}

function applyWarningOnlyProtection_(sheet, description) {
  var existing = sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET)
  for (var i = 0; i < existing.length; i++) {
    try {
      existing[i].remove()
    } catch (e) {
      // Ignore if unable to remove protection created by another owner
    }
  }
  var protection = sheet.protect().setDescription(description)
  protection.setWarningOnly(true)
}

function styleHeaderRow_(sheet, numCols) {
  var headerRange = sheet.getRange(1, 1, 1, numCols)
  headerRange
    .setFontWeight('bold')
    .setBackground('#0F172A')
    .setFontColor('#F8FAFC')
    .setHorizontalAlignment('left')
  sheet.setFrozenRows(1)
}

function writeTransactionsTab_(ss, transactions) {
  var sheet = getOrCreateSheet_(ss, TAB_TRANSACTIONS)
  sheet.clearContents()
  sheet.clearFormats()

  var numCols = TRANSACTIONS_HEADERS.length
  sheet.getRange(1, 1, 1, numCols).setValues([TRANSACTIONS_HEADERS])
  styleHeaderRow_(sheet, numCols)

  var rows = []
  for (var i = 0; i < transactions.length; i++) {
    var tx = transactions[i]
    var dateStr = String(tx.date || '').trim()
    rows.push([
      escapeSheetText_(tx.id),
      dateStr,
      dateStr.slice(0, 7),
      String(tx.type || 'expense'),
      escapeSheetText_(tx.category || 'Other'),
      Number(tx.amount) || 0,
      escapeSheetText_(tx.note || ''),
      escapeSheetText_(tx.loggedByName || 'Member'),
      String(tx.loggedByEmail || '').trim().toLowerCase(),
      Boolean(tx.isRecurring || tx.recurringRuleId),
      escapeSheetText_(tx.recurringRuleId || ''),
      Number(tx.createdAt) || 0,
    ])
  }

  if (rows.length > 0) {
    // Force plain-text format on ID/Date/Month/text columns BEFORE setValues
    var textCols = [1, 2, 3, 4, 5, 7, 8, 9, 11]
    for (var t = 0; t < textCols.length; t++) {
      sheet.getRange(2, textCols[t], rows.length, 1).setNumberFormat('@')
    }
    sheet.getRange(2, 6, rows.length, 1).setNumberFormat('$#,##0.00')
    sheet.getRange(2, 12, rows.length, 1).setNumberFormat('0')
    sheet.getRange(2, 1, rows.length, numCols).setValues(rows)
  }

  sheet.setColumnWidths(1, 1, 150)
  sheet.setColumnWidths(2, 2, 95)
  sheet.setColumnWidths(4, 1, 80)
  sheet.setColumnWidths(5, 1, 150)
  sheet.setColumnWidths(6, 1, 105)
  sheet.setColumnWidths(7, 1, 220)
  sheet.setColumnWidths(8, 2, 150)
  sheet.setColumnWidths(10, 1, 80)
  sheet.setColumnWidths(11, 1, 140)
  sheet.setColumnWidths(12, 1, 125)

  applyWarningOnlyProtection_(
    sheet,
    'Raw Hearth backup tab — edit via Hearth app or use File → Version history before restoring.'
  )
}

function writeRecurringRulesTab_(ss, rules) {
  var sheet = getOrCreateSheet_(ss, TAB_RECURRING_RULES)
  sheet.clearContents()
  sheet.clearFormats()

  var numCols = RECURRING_HEADERS.length
  sheet.getRange(1, 1, 1, numCols).setValues([RECURRING_HEADERS])
  styleHeaderRow_(sheet, numCols)

  var rows = []
  for (var i = 0; i < rules.length; i++) {
    var rule = rules[i]
    rows.push([
      escapeSheetText_(rule.id),
      String(rule.type || 'expense'),
      escapeSheetText_(rule.category || 'Other'),
      Number(rule.amount) || 0,
      String(rule.frequency || 'monthly'),
      rule.frequency === 'monthly' && typeof rule.dayOfMonth === 'number'
        ? rule.dayOfMonth
        : '',
      String(rule.startDate || '').trim(),
      rule.endDate ? String(rule.endDate).trim() : '',
      Boolean(rule.paused),
      rule.lastGeneratedDate ? String(rule.lastGeneratedDate).trim() : '',
      escapeSheetText_(rule.note || ''),
      escapeSheetText_(rule.createdByName || 'Member'),
      String(rule.createdByEmail || '').trim().toLowerCase(),
      Number(rule.createdAt) || 0,
      typeof rule.updatedAt === 'number'
        ? rule.updatedAt
        : Number(rule.createdAt) || 0,
    ])
  }

  if (rows.length > 0) {
    var textCols = [1, 2, 3, 5, 7, 8, 10, 11, 12, 13]
    for (var t = 0; t < textCols.length; t++) {
      sheet.getRange(2, textCols[t], rows.length, 1).setNumberFormat('@')
    }
    sheet.getRange(2, 4, rows.length, 1).setNumberFormat('$#,##0.00')
    sheet.getRange(2, 6, rows.length, 1).setNumberFormat('0')
    sheet.getRange(2, 14, rows.length, 2).setNumberFormat('0')
    sheet.getRange(2, 1, rows.length, numCols).setValues(rows)
  }

  sheet.setColumnWidths(1, 1, 130)
  sheet.setColumnWidths(3, 1, 150)
  sheet.setColumnWidths(4, 1, 105)
  sheet.setColumnWidths(7, 4, 110)
  sheet.setColumnWidths(11, 1, 200)
  sheet.setColumnWidths(12, 2, 150)
  sheet.setColumnWidths(14, 2, 125)

  applyWarningOnlyProtection_(
    sheet,
    'Raw Hearth backup tab — edit via Hearth app or use File → Version history before restoring.'
  )
}

function writeCategoryLimitsTab_(ss, limits) {
  var sheet = getOrCreateSheet_(ss, TAB_CATEGORY_LIMITS)
  sheet.clearContents()
  sheet.clearFormats()

  sheet.getRange(1, 1, 1, 2).setValues([LIMITS_HEADERS])
  styleHeaderRow_(sheet, 2)

  var rows = []
  var keys = Object.keys(limits || {})
  keys.sort()
  for (var i = 0; i < keys.length; i++) {
    var val = Number(limits[keys[i]])
    if (isFinite(val) && val > 0) {
      rows.push([escapeSheetText_(keys[i]), val])
    }
  }

  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, 1).setNumberFormat('@')
    sheet.getRange(2, 2, rows.length, 1).setNumberFormat('$#,##0.00')
    sheet.getRange(2, 1, rows.length, 2).setValues(rows)
  }

  sheet.setColumnWidths(1, 1, 180)
  sheet.setColumnWidths(2, 1, 130)

  applyWarningOnlyProtection_(
    sheet,
    'Raw Hearth backup tab — edit via Hearth app or use File → Version history before restoring.'
  )
}

function appendSyncLog_(ss, syncedAt, source, appVersion, counts) {
  var sheet = getOrCreateSheet_(ss, TAB_SYNC_LOG)
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, SYNC_LOG_HEADERS.length).setValues([SYNC_LOG_HEADERS])
    styleHeaderRow_(sheet, SYNC_LOG_HEADERS.length)
  }

  sheet.appendRow([
    syncedAt,
    source || 'manual',
    appVersion || 'unknown',
    counts.transactions,
    counts.recurringRules,
    counts.categoryLimits,
  ])

  var lastRow = sheet.getLastRow()
  var dataRows = lastRow - 1
  if (dataRows > MAX_SYNC_LOG_ROWS) {
    sheet.deleteRows(2, dataRows - MAX_SYNC_LOG_ROWS)
  }

  sheet.setColumnWidths(1, 1, 185)
  sheet.setColumnWidths(2, 2, 100)
  sheet.setColumnWidths(4, 3, 120)
}

function getDistinctMonths_(transactions, tz) {
  var monthMap = {}
  for (var i = 0; i < transactions.length; i++) {
    var d = String(transactions[i].date || '').trim()
    if (/^\d{4}-\d{2}/.test(d)) {
      monthMap[d.slice(0, 7)] = true
    }
  }
  var months = Object.keys(monthMap)
  if (months.length === 0) {
    months.push(Utilities.formatDate(new Date(), tz, 'yyyy-MM'))
  }
  months.sort()
  return months
}

function dedupeCleanStrings_(rawList, fallbackList) {
  var source =
    Array.isArray(rawList) && rawList.length > 0 ? rawList : fallbackList
  var seen = {}
  var out = []
  for (var i = 0; i < source.length; i++) {
    var trimmed = String(source[i] || '').trim()
    if (!trimmed || seen[trimmed]) continue
    seen[trimmed] = true
    out.push(trimmed)
  }
  return out.length > 0 ? out : fallbackList.slice()
}

function shortMemberLabel_(displayName, email) {
  var normalizedEmail = String(email || '').trim().toLowerCase()
  if (normalizedEmail === 'family@hearth.local') return 'Family'
  var trimmed = String(displayName || '').trim()
  if (trimmed) return trimmed.split(/\s+/)[0]
  return normalizedEmail.split('@')[0] || 'Member'
}

function resolveDashboardMeta_(payload, transactions, categoryLimits) {
  var rawMeta =
    payload && payload.dashboardMeta && typeof payload.dashboardMeta === 'object'
      ? payload.dashboardMeta
      : {}

  var expenseCategories = dedupeCleanStrings_(
    rawMeta.expenseCategories,
    DEFAULT_EXPENSE_CATEGORIES
  )
  var expSeen = {}
  for (var e = 0; e < expenseCategories.length; e++) {
    expSeen[expenseCategories[e]] = true
  }
  for (var i = 0; i < transactions.length; i++) {
    var tx = transactions[i]
    if (tx.type === 'expense') {
      var expCat = String(tx.category || '').trim()
      if (expCat && !expSeen[expCat]) {
        expSeen[expCat] = true
        expenseCategories.push(expCat)
      }
    }
  }
  var limitKeys = Object.keys(categoryLimits || {})
  for (var lk = 0; lk < limitKeys.length; lk++) {
    var limCat = String(limitKeys[lk] || '').trim()
    if (limCat && !expSeen[limCat]) {
      expSeen[limCat] = true
      expenseCategories.push(limCat)
    }
  }

  var savingsCategories = dedupeCleanStrings_(
    rawMeta.savingsCategories,
    DEFAULT_SAVINGS_CATEGORIES
  )
  var savSeen = {}
  for (var sv = 0; sv < savingsCategories.length; sv++) {
    savSeen[savingsCategories[sv]] = true
  }
  for (var j = 0; j < transactions.length; j++) {
    var stx = transactions[j]
    if (stx.type === 'savings') {
      var savCat = String(stx.category || '').trim()
      if (savCat && !savSeen[savCat]) {
        savSeen[savCat] = true
        savingsCategories.push(savCat)
      }
    }
  }

  var excludedCategories = dedupeCleanStrings_(
    rawMeta.excludedFromLeftoverCategories,
    DEFAULT_EXCLUDED_CATEGORIES
  )
  var excludedMap = {}
  for (var ex = 0; ex < excludedCategories.length; ex++) {
    excludedMap[excludedCategories[ex]] = true
  }

  var members = []
  var memberSeen = {}
  var sourceMembers =
    Array.isArray(rawMeta.members) && rawMeta.members.length > 0
      ? rawMeta.members
      : DEFAULT_DASHBOARD_MEMBERS
  for (var m = 0; m < sourceMembers.length; m++) {
    var entry = sourceMembers[m]
    if (!entry || typeof entry !== 'object') continue
    var mEmail = String(entry.email || '').trim().toLowerCase()
    var mName = String(entry.name || '').trim() || shortMemberLabel_('', mEmail)
    if (!mEmail || memberSeen[mEmail]) continue
    memberSeen[mEmail] = true
    members.push({ name: mName, email: mEmail })
  }
  if (members.length === 0) {
    for (var dm = 0; dm < DEFAULT_DASHBOARD_MEMBERS.length; dm++) {
      var dEntry = DEFAULT_DASHBOARD_MEMBERS[dm]
      memberSeen[dEntry.email] = true
      members.push({ name: dEntry.name, email: dEntry.email })
    }
  }
  for (var k = 0; k < transactions.length; k++) {
    var txEmail = String(transactions[k].loggedByEmail || '')
      .trim()
      .toLowerCase()
    if (txEmail && !memberSeen[txEmail]) {
      memberSeen[txEmail] = true
      members.push({
        name: shortMemberLabel_(transactions[k].loggedByName, txEmail),
        email: txEmail,
      })
    }
  }

  return {
    expenseCategories: expenseCategories,
    savingsCategories: savingsCategories,
    excludedCategories: excludedCategories,
    excludedMap: excludedMap,
    members: members,
  }
}

function escapeFormulaString_(value) {
  return String(value || '').replace(/"/g, '""')
}

function buildExclusionCriteria_(excludedCategories) {
  var criteria = ''
  for (var i = 0; i < excludedCategories.length; i++) {
    criteria +=
      ',\'Transactions\'!$E$2:$E,"<>' +
      escapeFormulaString_(excludedCategories[i]) +
      '"'
  }
  return criteria
}

function buildPreTaxSumFormula_(monthCellRef, excludedCategories) {
  if (!excludedCategories || excludedCategories.length === 0) {
    return '=0'
  }
  var parts = []
  for (var i = 0; i < excludedCategories.length; i++) {
    parts.push(
      'SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,' +
        monthCellRef +
        ',\'Transactions\'!$D$2:$D,"savings",\'Transactions\'!$E$2:$E,"' +
        escapeFormulaString_(excludedCategories[i]) +
        '")'
    )
  }
  return '=' + parts.join('+')
}

function buildDashboardTab_(ss, transactions, meta, syncedAt, tz) {
  var sheet = getOrCreateSheet_(ss, TAB_DASHBOARD)
  var previousSelectedMonth = String(
    sheet.getRange('B3').getDisplayValue() || ''
  ).trim()

  // Remove old charts and conditional format rules so rebuild stays clean
  var existingCharts = sheet.getCharts()
  for (var c = 0; c < existingCharts.length; c++) {
    sheet.removeChart(existingCharts[c])
  }
  sheet.clearConditionalFormatRules()
  sheet.clearContents()
  sheet.clearFormats()
  sheet.getRange('B3').clearDataValidations()

  var months = getDistinctMonths_(transactions, tz)
  var latestMonth = months[months.length - 1]
  var selectedMonth =
    months.indexOf(previousSelectedMonth) !== -1
      ? previousSelectedMonth
      : latestMonth

  var exclusionCriteria = buildExclusionCriteria_(meta.excludedCategories)
  var preTaxSummaryFormula = buildPreTaxSumFormula_(
    '$B$3',
    meta.excludedCategories
  )

  // Title banner
  sheet.getRange('A1:G1').merge()
  sheet
    .getRange('A1')
    .setValue('Hearth Ledger — Household Dashboard')
    .setFontSize(15)
    .setFontWeight('bold')
    .setFontColor('#F8FAFC')
    .setBackground('#0F172A')
    .setVerticalAlignment('middle')
  sheet.setRowHeight(1, 38)

  sheet.getRange('A2:G2').merge()
  sheet
    .getRange('A2')
    .setValue(
      'Live synced from Hearth · Last updated ' +
        syncedAt +
        ' · Select a month in B3'
    )
    .setFontSize(9)
    .setFontColor('#475569')
    .setBackground('#F1F5F9')
    .setVerticalAlignment('middle')
  sheet.setRowHeight(2, 22)

  // Month Selector
  sheet
    .getRange('A3')
    .setValue('Selected Month')
    .setFontWeight('bold')
    .setFontColor('#1E293B')
    .setBackground('#EEF2FF')
  sheet
    .getRange('B3')
    .setNumberFormat('@')
    .setValue(selectedMonth)
    .setFontWeight('bold')
    .setFontColor('#3730A3')
    .setBackground('#E0E7FF')
    .setHorizontalAlignment('center')
  sheet.setRowHeight(3, 28)

  // Section 1: 4-Bucket KPI Summary (A5:D10)
  sheet
    .getRange('A5:D5')
    .setValues([['Bucket', 'Amount', '% of Income', 'Notes']])
    .setFontWeight('bold')
    .setBackground('#1E293B')
    .setFontColor('#F8FAFC')
  sheet.getRange('A6:D10').setValues([
    [
      'Total Income',
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,$B$3,\'Transactions\'!$D$2:$D,"income")',
      '=IF(B6>0,1,0)',
      'All income sources',
    ],
    [
      'Total Expenses',
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,$B$3,\'Transactions\'!$D$2:$D,"expense")',
      '=IFERROR(B7/$B$6,0)',
      'All expense categories',
    ],
    [
      'After-Tax Savings',
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,$B$3,\'Transactions\'!$D$2:$D,"savings"' +
        exclusionCriteria +
        ')',
      '=IFERROR(B8/$B$6,0)',
      'Excludes ' + (meta.excludedCategories.join(', ') || 'none'),
    ],
    [
      'Leftover',
      '=B6-B7-B8',
      '=IFERROR(B9/$B$6,0)',
      'Income − Expenses − After-Tax',
    ],
    [
      'Pre-Tax Retirement',
      preTaxSummaryFormula,
      '=IFERROR(B10/$B$6,0)',
      'Excluded from Leftover',
    ],
  ])
  sheet.getRange('B6:B10').setNumberFormat('$#,##0.00')
  sheet.getRange('C6:C10').setNumberFormat('0.0%')
  sheet.getRange('A9:D9').setFontWeight('bold').setBackground('#EEF2FF')
  sheet.getRange('A10:D10').setFontColor('#92400E').setBackground('#FFFBEB')

  // Section 2: Household Split (dynamic member count)
  var splitHeaderRow = 12
  var splitStartRow = splitHeaderRow + 1
  var splitEndRow = splitStartRow + meta.members.length - 1
  var splitTotalRow = splitEndRow + 1

  sheet
    .getRange(splitHeaderRow, 1, 1, 7)
    .setValues([
      ['Member', 'Income', 'Inc %', 'Expenses', 'Exp %', 'Savings', 'Sav %'],
    ])
    .setFontWeight('bold')
    .setBackground('#1E293B')
    .setFontColor('#F8FAFC')

  var splitValues = []
  for (var s = 0; s < meta.members.length; s++) {
    var rowNum = splitStartRow + s
    var email = escapeFormulaString_(meta.members[s].email)
    splitValues.push([
      escapeSheetText_(meta.members[s].name),
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,$B$3,\'Transactions\'!$D$2:$D,"income",\'Transactions\'!$I$2:$I,"' +
        email +
        '")',
      '=IFERROR(B' + rowNum + '/$B$' + splitTotalRow + ',0)',
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,$B$3,\'Transactions\'!$D$2:$D,"expense",\'Transactions\'!$I$2:$I,"' +
        email +
        '")',
      '=IFERROR(D' + rowNum + '/$D$' + splitTotalRow + ',0)',
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,$B$3,\'Transactions\'!$D$2:$D,"savings",\'Transactions\'!$I$2:$I,"' +
        email +
        '")',
      '=IFERROR(F' + rowNum + '/$F$' + splitTotalRow + ',0)',
    ])
  }
  splitValues.push([
    'Total',
    '=SUM(B' + splitStartRow + ':B' + splitEndRow + ')',
    '=IFERROR(B' + splitTotalRow + '/B' + splitTotalRow + ',0)',
    '=SUM(D' + splitStartRow + ':D' + splitEndRow + ')',
    '=IFERROR(D' + splitTotalRow + '/D' + splitTotalRow + ',0)',
    '=SUM(F' + splitStartRow + ':F' + splitEndRow + ')',
    '=IFERROR(F' + splitTotalRow + '/F' + splitTotalRow + ',0)',
  ])
  sheet.getRange(splitStartRow, 1, splitValues.length, 7).setValues(splitValues)
  sheet.getRange(splitStartRow, 2, splitValues.length, 1).setNumberFormat('$#,##0.00')
  sheet.getRange(splitStartRow, 4, splitValues.length, 1).setNumberFormat('$#,##0.00')
  sheet.getRange(splitStartRow, 6, splitValues.length, 1).setNumberFormat('$#,##0.00')
  sheet.getRange(splitStartRow, 3, splitValues.length, 1).setNumberFormat('0.0%')
  sheet.getRange(splitStartRow, 5, splitValues.length, 1).setNumberFormat('0.0%')
  sheet.getRange(splitStartRow, 7, splitValues.length, 1).setNumberFormat('0.0%')
  sheet
    .getRange(splitTotalRow, 1, 1, 7)
    .setFontWeight('bold')
    .setBackground('#F1F5F9')

  // Section 3: Expense Category Breakdown (dynamic category list)
  var expHeaderRow = splitTotalRow + 2
  var expStartRow = expHeaderRow + 1
  var expEndRow = expStartRow + meta.expenseCategories.length - 1
  var expTotalRow = expEndRow + 1

  sheet
    .getRange(expHeaderRow, 1, 1, 5)
    .setValues([
      [
        'Expense Category',
        'Spent',
        '% of Spend',
        'Target Limit',
        'Remaining / Over',
      ],
    ])
    .setFontWeight('bold')
    .setBackground('#1E293B')
    .setFontColor('#F8FAFC')

  var expRows = []
  for (var e = 0; e < meta.expenseCategories.length; e++) {
    var er = expStartRow + e
    expRows.push([
      escapeSheetText_(meta.expenseCategories[e]),
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,$B$3,\'Transactions\'!$D$2:$D,"expense",\'Transactions\'!$E$2:$E,A' +
        er +
        ')',
      '=IFERROR(B' + er + '/$B$' + expTotalRow + ',0)',
      '=IFERROR(VLOOKUP(A' + er + ',\'Category Limits\'!$A$2:$B,2,FALSE),"")',
      '=IF(ISNUMBER(D' + er + '),D' + er + '-B' + er + ',"")',
    ])
  }
  sheet.getRange(expStartRow, 1, expRows.length, 5).setValues(expRows)
  sheet
    .getRange(expTotalRow, 1, 1, 5)
    .setValues([
      [
        'Total Expenses',
        '=SUM(B' + expStartRow + ':B' + expEndRow + ')',
        '=IFERROR(SUM(C' + expStartRow + ':C' + expEndRow + '),0)',
        '=SUM(D' + expStartRow + ':D' + expEndRow + ')',
        '=IF(D' + expTotalRow + '>0,D' + expTotalRow + '-B' + expTotalRow + ',"")',
      ],
    ])
    .setFontWeight('bold')
    .setBackground('#F1F5F9')
  sheet.getRange(expStartRow, 2, expRows.length + 1, 1).setNumberFormat('$#,##0.00')
  sheet.getRange(expStartRow, 4, expRows.length + 1, 2).setNumberFormat('$#,##0.00')
  sheet.getRange(expStartRow, 3, expRows.length + 1, 1).setNumberFormat('0.0%')

  // Conditional formatting for Remaining / Over
  var remRange = sheet.getRange(expStartRow, 5, expRows.length + 1, 1)
  var rules = [
    SpreadsheetApp.newConditionalFormatRule()
      .whenNumberGreaterThanOrEqualTo(0)
      .setFontColor('#047857')
      .setBackground('#ECFDF5')
      .setRanges([remRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenNumberLessThan(0)
      .setFontColor('#BE123C')
      .setBackground('#FFF1F2')
      .setRanges([remRange])
      .build(),
  ]
  sheet.setConditionalFormatRules(rules)

  // Section 4: Savings Category Breakdown (dynamic category list)
  var savHeaderRow = expTotalRow + 2
  var savStartRow = savHeaderRow + 1
  var savEndRow = savStartRow + meta.savingsCategories.length - 1
  var savTotalRow = savEndRow + 1

  sheet
    .getRange(savHeaderRow, 1, 1, 4)
    .setValues([['Savings Category', 'Saved', '% of Savings', 'Tax Type']])
    .setFontWeight('bold')
    .setBackground('#1E293B')
    .setFontColor('#F8FAFC')

  var savRows = []
  for (var v = 0; v < meta.savingsCategories.length; v++) {
    var sr = savStartRow + v
    var savCatName = meta.savingsCategories[v]
    savRows.push([
      escapeSheetText_(savCatName),
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,$B$3,\'Transactions\'!$D$2:$D,"savings",\'Transactions\'!$E$2:$E,A' +
        sr +
        ')',
      '=IFERROR(B' + sr + '/$B$' + savTotalRow + ',0)',
      meta.excludedMap[savCatName] ? 'Pre-tax' : 'After-tax',
    ])
  }
  sheet.getRange(savStartRow, 1, savRows.length, 4).setValues(savRows)
  sheet
    .getRange(savTotalRow, 1, 1, 4)
    .setValues([
      [
        'Total Savings',
        '=SUM(B' + savStartRow + ':B' + savEndRow + ')',
        '=IFERROR(SUM(C' + savStartRow + ':C' + savEndRow + '),0)',
        'All savings',
      ],
    ])
    .setFontWeight('bold')
    .setBackground('#F1F5F9')
  sheet.getRange(savStartRow, 2, savRows.length + 1, 1).setNumberFormat('$#,##0.00')
  sheet.getRange(savStartRow, 3, savRows.length + 1, 1).setNumberFormat('0.0%')

  // Section 5: Month-by-Month Trend Table (dynamic start row)
  var trendHeaderRow = savTotalRow + 2
  var trendStartRow = trendHeaderRow + 1
  sheet
    .getRange(trendHeaderRow, 1, 1, 6)
    .setValues([
      [
        'Month',
        'Income',
        'Expenses',
        'After-Tax Savings',
        'Pre-Tax Retirement',
        'Leftover',
      ],
    ])
    .setFontWeight('bold')
    .setBackground('#1E293B')
    .setFontColor('#F8FAFC')

  var trendRows = []
  for (var mo = 0; mo < months.length; mo++) {
    var mr = trendStartRow + mo
    trendRows.push([
      months[mo],
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,A' +
        mr +
        ',\'Transactions\'!$D$2:$D,"income")',
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,A' +
        mr +
        ',\'Transactions\'!$D$2:$D,"expense")',
      '=SUMIFS(\'Transactions\'!$F$2:$F,\'Transactions\'!$C$2:$C,A' +
        mr +
        ',\'Transactions\'!$D$2:$D,"savings"' +
        exclusionCriteria +
        ')',
      buildPreTaxSumFormula_('A' + mr, meta.excludedCategories),
      '=B' + mr + '-C' + mr + '-D' + mr,
    ])
  }
  sheet.getRange(trendStartRow, 1, months.length, 1).setNumberFormat('@')
  sheet.getRange(trendStartRow, 1, months.length, 6).setValues(trendRows)
  sheet.getRange(trendStartRow, 2, months.length, 5).setNumberFormat('$#,##0.00')

  // Populate B3 Month Selector dropdown from distinct months in Trend table
  var monthListRange = sheet.getRange(trendStartRow, 1, months.length, 1)
  var dropdownRule = SpreadsheetApp.newDataValidation()
    .requireValueInRange(monthListRange, true)
    .setAllowInvalid(false)
    .build()
  sheet.getRange('B3').setDataValidation(dropdownRule)

  // Column widths for crisp Dashboard layout
  sheet.setColumnWidth(1, 170)
  sheet.setColumnWidth(2, 120)
  sheet.setColumnWidth(3, 95)
  sheet.setColumnWidth(4, 155)
  sheet.setColumnWidth(5, 130)
  sheet.setColumnWidth(6, 115)
  sheet.setColumnWidth(7, 85)
  sheet.setColumnWidth(8, 28)

  // 3 Native Embedded Charts (dynamic non-overlapping anchors in column I)
  var chart1Row = 5
  var chart2Row = Math.max(22, expHeaderRow)
  var chart3Row = Math.max(39, Math.max(chart2Row + 17, savHeaderRow))

  var bucketsChart = sheet
    .newChart()
    .setChartType(Charts.ChartType.COLUMN)
    .addRange(sheet.getRange('A6:B9'))
    .setOption('title', 'Monthly Buckets')
    .setOption('legend', { position: 'none' })
    .setOption('colors', ['#4F46E5'])
    .setOption('width', 500)
    .setOption('height', 300)
    .setPosition(chart1Row, 9, 0, 0)
    .build()
  sheet.insertChart(bucketsChart)

  var spendingChart = sheet
    .newChart()
    .setChartType(Charts.ChartType.PIE)
    .addRange(
      sheet.getRange(expHeaderRow, 1, meta.expenseCategories.length + 1, 2)
    )
    .setNumHeaders(1)
    .setOption('title', 'Spending Breakdown')
    .setOption('pieHole', 0.55)
    .setOption('width', 500)
    .setOption('height', 300)
    .setPosition(chart2Row, 9, 0, 0)
    .build()
  sheet.insertChart(spendingChart)

  var savingsChart = sheet
    .newChart()
    .setChartType(Charts.ChartType.PIE)
    .addRange(
      sheet.getRange(savHeaderRow, 1, meta.savingsCategories.length + 1, 2)
    )
    .setNumHeaders(1)
    .setOption('title', 'Savings Breakdown')
    .setOption('pieHole', 0.55)
    .setOption('width', 500)
    .setOption('height', 300)
    .setPosition(chart3Row, 9, 0, 0)
    .build()
  sheet.insertChart(savingsChart)

  // Keep Dashboard unprotected and as the first tab
  ss.setActiveSheet(sheet)
  ss.moveActiveSheet(1)
}

function handleSync_(config, body) {
  var payload = body && body.payload
  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: 'Missing backup payload.' }
  }

  var transactions = Array.isArray(payload.transactions)
    ? payload.transactions
    : []
  var recurringRules = Array.isArray(payload.recurringRules)
    ? payload.recurringRules
    : []
  var categoryLimits =
    payload.categoryLimits && typeof payload.categoryLimits === 'object'
      ? payload.categoryLimits
      : {}
  var syncedAt =
    typeof payload.syncedAt === 'string' && payload.syncedAt
      ? payload.syncedAt
      : new Date().toISOString()
  var appVersion = String(payload.appVersion || 'unknown')
  var source = body.source === 'scheduled' ? 'scheduled' : 'manual'

  var ss = getOrCreateSpreadsheet_(config, true)
  var tz = ss.getSpreadsheetTimeZone() || 'America/Los_Angeles'

  writeTransactionsTab_(ss, transactions)
  writeRecurringRulesTab_(ss, recurringRules)
  writeCategoryLimitsTab_(ss, categoryLimits)

  var counts = {
    transactions: transactions.length,
    recurringRules: recurringRules.length,
    categoryLimits: Object.keys(categoryLimits).length,
  }
  appendSyncLog_(ss, syncedAt, source, appVersion, counts)

  var dashboardMeta = resolveDashboardMeta_(
    payload,
    transactions,
    categoryLimits
  )
  buildDashboardTab_(ss, transactions, dashboardMeta, syncedAt, tz)

  // Remove default empty Sheet1 if created automatically on first run
  var defaultSheet = ss.getSheetByName('Sheet1')
  if (defaultSheet && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet)
  }

  return {
    ok: true,
    sheetUrl: ss.getUrl(),
    syncedAt: syncedAt,
    counts: counts,
  }
}

function handleRestore_(config) {
  var ss = getOrCreateSpreadsheet_(config, false)
  if (!ss) {
    return {
      ok: false,
      error:
        'No Hearth Ledger Google Sheet found yet. Run Sync to Sheets first.',
    }
  }
  var tz = ss.getSpreadsheetTimeZone() || 'America/Los_Angeles'

  // Read Transactions
  var transactions = []
  var txSheet = ss.getSheetByName(TAB_TRANSACTIONS)
  if (txSheet && txSheet.getLastRow() > 1) {
    var txValues = txSheet
      .getRange(2, 1, txSheet.getLastRow() - 1, TRANSACTIONS_HEADERS.length)
      .getValues()
    for (var i = 0; i < txValues.length; i++) {
      var r = txValues[i]
      var txId = String(r[0] || '').trim()
      if (!txId) continue
      var recurringRuleId = String(r[10] || '').trim()
      var isRecurring = toBoolean_(r[9]) || Boolean(recurringRuleId)
      var txObj = {
        id: txId,
        date: formatDateCellValue_(r[1], tz),
        type: String(r[3] || '').trim(),
        category: String(r[4] || '').trim(),
        amount: Number(r[5]),
        note: String(r[6] == null ? '' : r[6]),
        loggedByName: String(r[7] == null ? '' : r[7]),
        loggedByEmail: String(r[8] || '').trim().toLowerCase(),
        createdAt: Number(r[11]),
      }
      if (recurringRuleId) {
        txObj.recurringRuleId = recurringRuleId
      }
      if (isRecurring) {
        txObj.isRecurring = true
      }
      transactions.push(txObj)
    }
  }

  // Read Recurring Rules
  var recurringRules = []
  var ruleSheet = ss.getSheetByName(TAB_RECURRING_RULES)
  if (ruleSheet && ruleSheet.getLastRow() > 1) {
    var ruleValues = ruleSheet
      .getRange(2, 1, ruleSheet.getLastRow() - 1, RECURRING_HEADERS.length)
      .getValues()
    for (var j = 0; j < ruleValues.length; j++) {
      var rr = ruleValues[j]
      var ruleId = String(rr[0] || '').trim()
      if (!ruleId) continue
      var dayRaw = rr[5]
      var dayOfMonth =
        dayRaw === '' || dayRaw === null || dayRaw === undefined
          ? null
          : Number(dayRaw)
      var endDate = formatDateCellValue_(rr[7], tz)
      var lastGenDate = formatDateCellValue_(rr[9], tz)
      var createdAt = Number(rr[13])
      var updatedAtRaw = rr[14]
      var updatedAt =
        updatedAtRaw === '' || updatedAtRaw === null || updatedAtRaw === undefined
          ? createdAt
          : Number(updatedAtRaw)

      recurringRules.push({
        id: ruleId,
        type: String(rr[1] || '').trim(),
        category: String(rr[2] || '').trim(),
        amount: Number(rr[3]),
        frequency: String(rr[4] || '').trim(),
        dayOfMonth: dayOfMonth,
        startDate: formatDateCellValue_(rr[6], tz),
        endDate: endDate || null,
        paused: toBoolean_(rr[8]),
        lastGeneratedDate: lastGenDate || null,
        note: String(rr[10] == null ? '' : rr[10]),
        createdByName: String(rr[11] == null ? '' : rr[11]),
        createdByEmail: String(rr[12] || '').trim().toLowerCase(),
        createdAt: createdAt,
        updatedAt: updatedAt,
      })
    }
  }

  // Read Category Limits
  var categoryLimits = {}
  var limSheet = ss.getSheetByName(TAB_CATEGORY_LIMITS)
  if (limSheet && limSheet.getLastRow() > 1) {
    var limValues = limSheet
      .getRange(2, 1, limSheet.getLastRow() - 1, LIMITS_HEADERS.length)
      .getValues()
    for (var k = 0; k < limValues.length; k++) {
      var cat = String(limValues[k][0] || '').trim()
      if (!cat) continue
      categoryLimits[cat] = Number(limValues[k][1])
    }
  }

  // Determine latest synced metadata from Sync Log
  var syncedAt = new Date().toISOString()
  var appVersion = 'unknown'
  var logSheet = ss.getSheetByName(TAB_SYNC_LOG)
  if (logSheet && logSheet.getLastRow() > 1) {
    var lastLog = logSheet
      .getRange(logSheet.getLastRow(), 1, 1, 3)
      .getValues()[0]
    if (lastLog[0]) {
      syncedAt =
        Object.prototype.toString.call(lastLog[0]) === '[object Date]'
          ? lastLog[0].toISOString()
          : String(lastLog[0]).trim()
    }
    if (lastLog[2]) {
      appVersion = String(lastLog[2]).trim()
    }
  }

  return {
    ok: true,
    sheetUrl: ss.getUrl(),
    payload: {
      schemaVersion: BACKUP_SCHEMA_VERSION,
      appVersion: appVersion,
      syncedAt: syncedAt,
      transactions: transactions,
      recurringRules: recurringRules,
      categoryLimits: categoryLimits,
    },
  }
}

function doPost(e) {
  try {
    var config = getConfig_()
    if (!config.secret) {
      return jsonResponse_({
        ok: false,
        error:
          'Server is missing BACKUP_WEBHOOK_SECRET in Apps Script Properties.',
      })
    }

    var rawBody = e && e.postData && e.postData.contents
    if (!rawBody) {
      return jsonResponse_({ ok: false, error: 'Empty request body.' })
    }

    var body = JSON.parse(rawBody)
    if (!constantTimeEquals_(body.secret, config.secret)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized' })
    }

    var lock = LockService.getScriptLock()
    lock.waitLock(30000)
    try {
      if (body.action === 'sync') {
        return jsonResponse_(handleSync_(config, body))
      }
      if (body.action === 'restore') {
        return jsonResponse_(handleRestore_(config))
      }
      return jsonResponse_({
        ok: false,
        error: 'Unknown action: ' + String(body.action),
      })
    } finally {
      lock.releaseLock()
    }
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? String(err.message) : 'Unexpected server error',
    })
  }
}
