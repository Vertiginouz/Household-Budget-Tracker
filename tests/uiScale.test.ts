import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_UI_SCALE,
  getUiScaleMeta,
  getUiScaleStorageKey,
  isUiScale,
  normalizeScaleEmail,
  normalizeUiScale,
  readStoredUiScale,
  type StorageLike,
  UI_SCALE_LAST_STORAGE_KEY,
  UI_SCALE_OPTIONS,
  writeStoredUiScale,
} from '../src/utils/uiScale.ts'

function createMemoryStorage(
  initial: Record<string, string> = {}
): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>(Object.entries(initial))
  return {
    store,
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
  }
}

test('isUiScale and normalizeUiScale validate presets and fall back safely', () => {
  assert.equal(isUiScale('default'), true)
  assert.equal(isUiScale('comfortable'), true)
  assert.equal(isUiScale('large'), true)
  assert.equal(isUiScale('xlarge'), false)
  assert.equal(isUiScale(null), false)
  assert.equal(isUiScale(undefined), false)
  assert.equal(isUiScale(125), false)

  assert.equal(normalizeUiScale('default'), 'default')
  assert.equal(normalizeUiScale('comfortable'), 'comfortable')
  assert.equal(normalizeUiScale('large'), 'large')
  assert.equal(normalizeUiScale('invalid'), DEFAULT_UI_SCALE)
  assert.equal(normalizeUiScale(''), DEFAULT_UI_SCALE)
  assert.equal(normalizeUiScale(null), DEFAULT_UI_SCALE)
})

test('normalizeScaleEmail and getUiScaleStorageKey normalize emails consistently', () => {
  assert.equal(normalizeScaleEmail('  AWong605@Gmail.com '), 'awong605@gmail.com')
  assert.equal(normalizeScaleEmail('   '), null)
  assert.equal(normalizeScaleEmail(null), null)
  assert.equal(normalizeScaleEmail(undefined), null)

  assert.equal(
    getUiScaleStorageKey('  AWong605@Gmail.com '),
    'hearth-ui-scale:awong605@gmail.com'
  )
  assert.equal(
    getUiScaleStorageKey('sokolovadi93@gmail.com'),
    'hearth-ui-scale:sokolovadi93@gmail.com'
  )
  assert.equal(getUiScaleStorageKey(''), null)
  assert.equal(getUiScaleStorageKey(null), null)
})

test('readStoredUiScale and writeStoredUiScale isolate settings per account without cross-contamination', () => {
  const storage = createMemoryStorage()

  // Unset defaults to 'default'
  assert.equal(readStoredUiScale(storage, 'awong605@gmail.com'), 'default')
  assert.equal(readStoredUiScale(storage, 'sokolovadi93@gmail.com'), 'default')
  assert.equal(readStoredUiScale(storage, null), 'default')

  // Saving for member 1 updates member 1 + last-active, leaving member 2 at default
  writeStoredUiScale(storage, 'AWONG605@GMAIL.COM', 'large')
  assert.equal(readStoredUiScale(storage, 'awong605@gmail.com'), 'large')
  assert.equal(readStoredUiScale(storage, null), 'large')
  assert.equal(
    readStoredUiScale(storage, 'sokolovadi93@gmail.com'),
    'default'
  )

  // Saving for member 2 does NOT overwrite member 1
  writeStoredUiScale(storage, 'sokolovadi93@gmail.com', 'comfortable')
  assert.equal(
    readStoredUiScale(storage, 'sokolovadi93@gmail.com'),
    'comfortable'
  )
  assert.equal(readStoredUiScale(storage, 'awong605@gmail.com'), 'large')
  assert.equal(storage.getItem(UI_SCALE_LAST_STORAGE_KEY), 'comfortable')

  // Corrupted value falls back cleanly
  storage.setItem('hearth-ui-scale:awong605@gmail.com', 'huge')
  assert.equal(readStoredUiScale(storage, 'awong605@gmail.com'), 'default')
})

test('readStoredUiScale and writeStoredUiScale handle missing or throwing storage gracefully', () => {
  assert.equal(readStoredUiScale(null, 'awong605@gmail.com'), 'default')
  assert.equal(readStoredUiScale(undefined, null), 'default')

  const throwingStorage: StorageLike = {
    getItem() {
      throw new Error('SecurityError')
    },
    setItem() {
      throw new Error('QuotaExceededError')
    },
  }

  assert.equal(
    readStoredUiScale(throwingStorage, 'awong605@gmail.com'),
    'default'
  )
  assert.doesNotThrow(() => {
    writeStoredUiScale(throwingStorage, 'awong605@gmail.com', 'large')
  })
})

test('UI_SCALE_OPTIONS and getUiScaleMeta expose consistent metadata', () => {
  assert.deepEqual(
    UI_SCALE_OPTIONS.map((o) => [o.id, o.percentLabel, o.percent]),
    [
      ['default', '100%', 100],
      ['comfortable', '112.5%', 112.5],
      ['large', '125%', 125],
    ]
  )
  assert.equal(getUiScaleMeta('comfortable').percentLabel, '112.5%')
  assert.equal(getUiScaleMeta('large').label, 'Large')
})
