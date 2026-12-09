import {
  BarChart3,
  Clock,
  LogOut,
  Monitor,
  Moon,
  PieChart,
  PlusCircle,
  Repeat,
  Sun,
  Wallet,
  WifiOff,
} from 'lucide-react'
import { getShortName } from '../lib/firebase'
import type { HouseholdUser, TabId, ThemeMode } from '../types'
import { formatVersion } from '../utils/version'

interface HeaderProps {
  theme: ThemeMode
  onThemeChange: (mode: ThemeMode) => void
  activeTab: TabId
  onTabChange: (tab: TabId) => void
  user: HouseholdUser
  isOnline: boolean
  appVersion: string
  hasUpdate: boolean
  onOpenWhatsNew: () => void
  onSignOut: () => void
}

const THEME_OPTIONS: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'system', label: 'Auto', icon: Monitor },
]

const NAV_TABS: { id: TabId; label: string; icon: typeof PlusCircle }[] = [
  { id: 'log', label: 'Log', icon: PlusCircle },
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'spending', label: 'Spending', icon: PieChart },
  { id: 'recurring', label: 'Recurring', icon: Repeat },
  { id: 'history', label: 'History', icon: Clock },
]

export function Header({
  theme,
  onThemeChange,
  activeTab,
  onTabChange,
  user,
  isOnline,
  appVersion,
  hasUpdate,
  onOpenWhatsNew,
  onSignOut,
}: HeaderProps) {
  const shortName = getShortName(user.displayName, user.email)

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F8FAFC]/85 backdrop-blur-md transition-colors duration-200 dark:border-slate-800/80 dark:bg-[#090D16]/85">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6 lg:px-8">
        {/* Brand */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 dark:bg-indigo-500">
            <Wallet className="h-4.5 w-4.5" strokeWidth={2.2} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
                Hearth
              </h1>
              <button
                type="button"
                id="header-version-badge"
                onClick={onOpenWhatsNew}
                title={
                  hasUpdate
                    ? `Version ${formatVersion(appVersion)} — Update available! Tap for details`
                    : `Version ${formatVersion(appVersion)} — Tap to view What's New`
                }
                className="relative inline-flex items-center gap-1 rounded-full border border-slate-200/90 bg-slate-100/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 transition-colors hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-400 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300 cursor-pointer"
              >
                <span>{formatVersion(appVersion)}</span>
                {hasUpdate && (
                  <span
                    aria-label="Update available"
                    className="h-1.5 w-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400"
                  />
                )}
              </button>
              {!isOnline && (
                <span
                  title="Offline mode — new entries will sync automatically when you're back online"
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400"
                >
                  <WifiOff className="h-2.5 w-2.5" />
                  Offline
                </span>
              )}
            </div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
              {shortName}
            </p>
          </div>
        </div>

        {/* Inline Top Navigation for Foldable / Tablet / Desktop (md+) */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-0.5 rounded-full border border-slate-200 bg-slate-100/90 p-1 md:flex lg:gap-1 dark:border-slate-700/80 dark:bg-slate-800/90"
        >
          {NAV_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id
            return (
              <button
                key={id}
                type="button"
                id={`header-tab-${id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onTabChange(id)}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition-all duration-200 lg:gap-1.5 lg:px-3.5 cursor-pointer ${
                  active
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={active ? 2.3 : 2} />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>

        {/* Right Controls: Theme Switcher + Sign Out */}
        <div className="flex shrink-0 items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Color theme"
            className="flex items-center rounded-full border border-slate-200 bg-slate-100/90 p-0.5 dark:border-slate-700/80 dark:bg-slate-800/90"
          >
            {THEME_OPTIONS.map(({ id, label, icon: Icon }) => {
              const active = theme === id
              return (
                <button
                  key={id}
                  type="button"
                  id={`theme-btn-${id}`}
                  role="radio"
                  aria-checked={active}
                  aria-label={`${label} theme`}
                  title={`${label} mode`}
                  onClick={() => onThemeChange(id)}
                  className={`flex items-center gap-1 rounded-full px-2 py-1.5 text-[11px] font-medium transition-all duration-200 sm:px-2.5 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-50'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                  <span className="hidden lg:inline">{label}</span>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            id="header-signout-btn"
            onClick={onSignOut}
            title={`Sign out (${user.email})`}
            aria-label="Sign out"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-100/90 text-slate-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-400 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  )
}
