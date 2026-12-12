export const BACKGROUND_POLL_INTERVAL_MS = 2 * 60 * 1000
export const INTERACTION_CHECK_COOLDOWN_MS = 20 * 1000
export const LIFECYCLE_CHECK_COOLDOWN_MS = 5 * 1000

export type UpdateCheckReason =
  | 'initial'
  | 'manual'
  | 'lifecycle'
  | 'navigation'
  | 'poll'

export interface UpdateCheckGuardParams {
  reason: UpdateCheckReason
  now: number
  lastCheckAt: number
  isOnline: boolean
  isVisible: boolean
  isChecking: boolean
}

export function getUpdateCheckCooldown(reason: UpdateCheckReason): number {
  switch (reason) {
    case 'initial':
    case 'manual':
      return 0
    case 'lifecycle':
      return LIFECYCLE_CHECK_COOLDOWN_MS
    case 'navigation':
    case 'poll':
      return INTERACTION_CHECK_COOLDOWN_MS
  }
}

export function shouldRunUpdateCheck(params: UpdateCheckGuardParams): boolean {
  if (!params.isOnline || params.isChecking) {
    return false
  }
  if (params.reason === 'poll' && !params.isVisible) {
    return false
  }
  if (params.reason === 'initial' || params.reason === 'manual') {
    return true
  }
  if (params.lastCheckAt <= 0) {
    return true
  }
  return params.now - params.lastCheckAt >= getUpdateCheckCooldown(params.reason)
}

export function shouldPollInBackground(params: {
  isVisible: boolean
  isOnline: boolean
}): boolean {
  return params.isVisible && params.isOnline
}
