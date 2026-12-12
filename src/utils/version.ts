import changelogRaw from '../../CHANGELOG.md?raw'

export interface VersionManifest {
  version: string
  releasedAt?: string
  changelog: string
}

export interface ChangelogEntry {
  version: string
  date: string
  items: string[]
}

export const CURRENT_VERSION = import.meta.env.VITE_APP_VERSION || '1.8.1'
export const CURRENT_CHANGELOG = import.meta.env.VITE_APP_CHANGELOG || ''
export const CURRENT_RELEASED_AT = import.meta.env.VITE_APP_RELEASED_AT || ''

export function normalizeVersion(version: string): string {
  return version.trim().replace(/^v/i, '')
}

export function formatVersion(version: string): string {
  const normalized = normalizeVersion(version)
  return normalized ? `v${normalized}` : ''
}

export function compareVersions(a: string, b: string): number {
  const partsA = normalizeVersion(a)
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10)
      return Number.isNaN(n) ? 0 : n
    })
  const partsB = normalizeVersion(b)
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10)
      return Number.isNaN(n) ? 0 : n
    })

  const maxLen = Math.max(partsA.length, partsB.length)
  for (let i = 0; i < maxLen; i += 1) {
    const valA = partsA[i] ?? 0
    const valB = partsB[i] ?? 0
    if (valA > valB) return 1
    if (valA < valB) return -1
  }
  return 0
}

export function parseChangelog(markdown: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = []
  let current: ChangelogEntry | null = null

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim()
    const headingMatch = line.match(
      /^##\s+\[?v?([0-9]+(?:\.[0-9]+)*)\]?(?:\s*[-–—]\s*(.+))?$/i
    )
    if (headingMatch) {
      if (current) {
        entries.push(current)
      }
      current = {
        version: normalizeVersion(headingMatch[1]),
        date: (headingMatch[2] ?? '').trim(),
        items: [],
      }
      continue
    }

    if (!current || !line) continue

    const bulletMatch = line.match(/^[-*]\s+(.+)$/)
    if (bulletMatch) {
      current.items.push(bulletMatch[1].trim())
    } else {
      current.items.push(line)
    }
  }

  if (current) {
    entries.push(current)
  }

  return entries
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = parseChangelog(changelogRaw)
