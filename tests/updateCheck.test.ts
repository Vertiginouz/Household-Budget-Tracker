import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BACKGROUND_POLL_INTERVAL_MS,
  getUpdateCheckCooldown,
  INTERACTION_CHECK_COOLDOWN_MS,
  LIFECYCLE_CHECK_COOLDOWN_MS,
  shouldPollInBackground,
  shouldRunUpdateCheck,
  type UpdateCheckReason,
} from '../src/utils/updateCheck.ts'

test('update check timing constants and cooldowns match expected schedule', () => {
  assert.equal(BACKGROUND_POLL_INTERVAL_MS, 120_000)
  assert.equal(INTERACTION_CHECK_COOLDOWN_MS, 20_000)
  assert.equal(LIFECYCLE_CHECK_COOLDOWN_MS, 5_000)

  assert.equal(getUpdateCheckCooldown('initial'), 0)
  assert.equal(getUpdateCheckCooldown('manual'), 0)
  assert.equal(getUpdateCheckCooldown('lifecycle'), 5_000)
  assert.equal(getUpdateCheckCooldown('navigation'), 20_000)
  assert.equal(getUpdateCheckCooldown('poll'), 20_000)
})

test('shouldRunUpdateCheck blocks checks when offline, already checking, or polling while hidden', () => {
  const reasons: UpdateCheckReason[] = [
    'initial',
    'manual',
    'lifecycle',
    'navigation',
    'poll',
  ]

  for (const reason of reasons) {
    assert.equal(
      shouldRunUpdateCheck({
        reason,
        now: 500_000,
        lastCheckAt: 0,
        isOnline: false,
        isVisible: true,
        isChecking: false,
      }),
      false,
      `expected ${reason} to be blocked while offline`
    )

    assert.equal(
      shouldRunUpdateCheck({
        reason,
        now: 500_000,
        lastCheckAt: 0,
        isOnline: true,
        isVisible: true,
        isChecking: true,
      }),
      false,
      `expected ${reason} to be blocked while a check is already in flight`
    )
  }

  assert.equal(
    shouldRunUpdateCheck({
      reason: 'poll',
      now: 500_000,
      lastCheckAt: 0,
      isOnline: true,
      isVisible: false,
      isChecking: false,
    }),
    false
  )
})

test('shouldRunUpdateCheck allows initial, manual, and first-ever checks immediately', () => {
  assert.equal(
    shouldRunUpdateCheck({
      reason: 'initial',
      now: 1_000,
      lastCheckAt: 950,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    true
  )

  assert.equal(
    shouldRunUpdateCheck({
      reason: 'manual',
      now: 1_000,
      lastCheckAt: 999,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    true
  )

  assert.equal(
    shouldRunUpdateCheck({
      reason: 'navigation',
      now: 10_000,
      lastCheckAt: 0,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    true
  )
})

test('shouldRunUpdateCheck enforces 20s navigation/poll cooldown and 5s lifecycle cooldown', () => {
  const baseTime = 1_000_000

  // Navigation check blocked at 19_999ms, allowed at 20_000ms
  assert.equal(
    shouldRunUpdateCheck({
      reason: 'navigation',
      now: baseTime + 19_999,
      lastCheckAt: baseTime,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    false
  )
  assert.equal(
    shouldRunUpdateCheck({
      reason: 'navigation',
      now: baseTime + 20_000,
      lastCheckAt: baseTime,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    true
  )

  // Lifecycle check deduplicates back-to-back visibilitychange + focus within 10ms, allows at 5_000ms
  assert.equal(
    shouldRunUpdateCheck({
      reason: 'lifecycle',
      now: baseTime + 10,
      lastCheckAt: baseTime,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    false
  )
  assert.equal(
    shouldRunUpdateCheck({
      reason: 'lifecycle',
      now: baseTime + 4_999,
      lastCheckAt: baseTime,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    false
  )
  assert.equal(
    shouldRunUpdateCheck({
      reason: 'lifecycle',
      now: baseTime + 5_000,
      lastCheckAt: baseTime,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    true
  )

  // Poll tick right after a recent tab click is skipped, normal 2-minute tick passes
  assert.equal(
    shouldRunUpdateCheck({
      reason: 'poll',
      now: baseTime + 10_000,
      lastCheckAt: baseTime,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    false
  )
  assert.equal(
    shouldRunUpdateCheck({
      reason: 'poll',
      now: baseTime + BACKGROUND_POLL_INTERVAL_MS,
      lastCheckAt: baseTime,
      isOnline: true,
      isVisible: true,
      isChecking: false,
    }),
    true
  )
})

test('shouldPollInBackground returns true only when both visible and online', () => {
  assert.equal(shouldPollInBackground({ isVisible: true, isOnline: true }), true)
  assert.equal(
    shouldPollInBackground({ isVisible: false, isOnline: true }),
    false
  )
  assert.equal(
    shouldPollInBackground({ isVisible: true, isOnline: false }),
    false
  )
  assert.equal(
    shouldPollInBackground({ isVisible: false, isOnline: false }),
    false
  )
})
