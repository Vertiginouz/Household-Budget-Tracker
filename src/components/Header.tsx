import {
  BarChart3,
  Check,
  Clock,
  FileSpreadsheet,
  LogOut,
  Monitor,
  Moon,
  PieChart,
  PiggyBank,
  PlusCircle,
  Repeat,
  Sun,
  Wallet,
  WifiOff,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getShortName } from '../lib/firebase'
import type { HouseholdUser, TabId, ThemeMode, UiScale } from '../types'
import { getUiScaleMeta, UI_SCALE_OPTIONS } from '../utils/uiScale'
import { formatVersion } from '../utils/version'

interface HeaderProps {
  theme: ThemeMode
  onThemeChange: (mode: ThemeMode) => void
  uiScale: UiScale
  onUiScaleChange: (scale: UiScale) => void
  activeTab: TabId
  onTabChange: (tab: TabId) => void
  user: HouseholdUser
  isOnline: boolean
  appVersion: string
  hasUpdate: boolean
  backupConnected?: boolean
  onOpenBackup: () => void
  onOpenWhatsNew: () => void
  onSignOut: () => void
}

const THEME_OPTIONS: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'system', label: 'Auto', icon: Monitor },
]

const NAV_TABS: { id: TabId; label: string; icon: typeof PlusCircle }[] = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'log', label: 'Log', icon: PlusCircle },
  { id: 'spending', label: 'Spending', icon: PieChart },
  { id: 'savings', label: 'Savings', icon: PiggyBank },
  { id: 'recurring', label: 'Recurring', icon: Repeat },
  { id: 'history', label: 'History', icon: Clock },
]

export function Header({
  theme,
  onThemeChange,
  uiScale,
  onUiScaleChange,
  activeTab,
  onTabChange,
  user,
  isOnline,
  appVersion,
  hasUpdate,
  backupConnected = false,
  onOpenBackup,
  onOpenWhatsNew,
  onSignOut,
}: HeaderProps) {
  const shortName = getShortName(user.displayName, user.email)
  const currentScaleMeta = getUiScaleMeta(uiScale)
  const [scaleMenuOpen, setScaleMenuOpen] = useState(false)
  const scaleMenuContainerRef = useRef<HTMLDivElement | null>(null)
  const scaleTriggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!scaleMenuOpen) return

    const handlePointerDown = (e: PointerEvent) => {
      if (
        scaleMenuContainerRef.current &&
        !scaleMenuContainerRef.current.contains(e.target as Node)
      ) {
        setScaleMenuOpen(false)
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setScaleMenuOpen(false)
        scaleTriggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [scaleMenuOpen])

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F8FAFC]/85 backdrop-blur-md transition-colors duration-200 dark:border-slate-800/80 dark:bg-[#090D16]/85">
      <div className="relative mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-1.5 gap-y-2 px-3 py-2.5 sm:gap-x-2 sm:px-6 sm:py-3 xl:flex-nowrap lg:px-8">
        {/* Brand */}
        <div className="flex min-w-0 shrink items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            id="header-brand-home-btn"
            aria-label="Go to Overview"
            title="Go to Overview"
            onClick={() => onTabChange('overview')}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 transition-transform hover:scale-[1.03] active:scale-[0.98] sm:h-9 sm:w-9 dark:bg-indigo-500 cursor-pointer"
          >
            <Wallet className="h-4 w-4 sm:h-4.5 sm:w-4.5" strokeWidth={2.2} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1 sm:gap-1.5">
              <h1 className="text-[0.9375rem] font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
                <button
                  type="button"
                  onClick={() => onTabChange('overview')}
                  className="cursor-pointer transition-opacity hover:opacity-80"
                >
                  Hearth
                </button>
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
                className="relative inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200/90 bg-slate-100/90 px-1.5 py-0.5 text-[0.625rem] font-semibold text-slate-500 transition-colors hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-400 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300 cursor-pointer"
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
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[0.625rem] font-semibold text-amber-600 dark:text-amber-400"
                >
                  <WifiOff className="h-2.5 w-2.5" />
                  Offline
                </span>
              )}
            </div>
            <p className="truncate text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400 leading-tight">
              {shortName}
            </p>
          </div>
        </div>

        {/* Inline Top Navigation for Foldable / Tablet / Desktop (md+) */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-0.5 rounded-full border border-slate-200 bg-slate-100/90 p-1 md:order-3 md:flex md:w-full md:justify-center xl:order-2 xl:w-auto xl:gap-1 dark:border-slate-700/80 dark:bg-slate-800/90"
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
                className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-semibold transition-all duration-200 lg:gap-1.5 lg:px-3 xl:px-3 cursor-pointer ${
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

        {/* Right Controls: Backup + Display Size + Theme Switcher + Sign Out */}
        <div
          ref={scaleMenuContainerRef}
          className="flex shrink-0 items-center gap-1 sm:gap-2 md:order-2 xl:order-3"
        >
          <button
            type="button"
            id="header-backup-btn"
            aria-label="Google Sheets backup"
            title={
              backupConnected
                ? 'Google Sheets backup (connected)'
                : 'Google Sheets backup'
            }
            onClick={onOpenBackup}
            className={`relative flex h-7 w-7 items-center justify-center rounded-full border transition-colors before:absolute before:-inset-x-0.5 before:-inset-y-1.5 before:content-[''] sm:h-8 sm:w-8 sm:before:hidden cursor-pointer ${
              backupConnected
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 hover:border-emerald-500/60 hover:bg-emerald-500/15 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-slate-200 bg-slate-100/90 text-slate-600 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-300 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={2} />
            {backupConnected && (
              <span
                aria-hidden="true"
                className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500 ring-1 ring-white dark:bg-emerald-400 dark:ring-slate-900"
              />
            )}
          </button>

          <button
            ref={scaleTriggerRef}
            type="button"
            id="header-display-size-btn"
            aria-label="Display size"
            aria-expanded={scaleMenuOpen}
            aria-controls="display-size-popover"
            title={`Display size: ${currentScaleMeta.label} (${currentScaleMeta.percentLabel})`}
            onClick={() => setScaleMenuOpen((prev) => !prev)}
            className={`flex h-7 w-7 items-center justify-center rounded-full border text-[0.6875rem] font-bold tracking-tight transition-colors sm:h-8 sm:w-auto sm:gap-1 sm:px-2.5 cursor-pointer ${
              uiScale !== 'default'
                ? 'border-indigo-500/40 bg-indigo-500/12 text-indigo-600 dark:border-indigo-400/40 dark:bg-indigo-500/20 dark:text-indigo-300'
                : 'border-slate-200 bg-slate-100/90 text-slate-600 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-300 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300'
            }`}
          >
            <span>Aa</span>
            {uiScale !== 'default' && (
              <span className="hidden text-[0.625rem] font-semibold sm:inline">
                {currentScaleMeta.percentLabel}
              </span>
            )}
          </button>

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
                  className={`flex items-center gap-1 rounded-full px-1 py-1 text-[0.6875rem] font-medium transition-all duration-200 sm:px-2 sm:py-1.5 2xl:px-2.5 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-50'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                  <span className="hidden 2xl:inline">{label}</span>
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
            className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-100/90 text-slate-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 sm:h-8 sm:w-8 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-400 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-400 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>

          {scaleMenuOpen && (
            <div
              id="display-size-popover"
              role="dialog"
              aria-label="Display size settings"
              className="absolute right-3 top-full z-50 mt-1.5 w-[min(17.5rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl sm:right-6 lg:right-8 dark:border-slate-700 dark:bg-[#1E293B]"
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-50">
                    Display Size
                  </p>
                  <p className="text-[0.625rem] text-slate-400 dark:text-slate-500">
                    Saved on this device for your account only
                  </p>
                </div>
                <span
                  id="display-size-current-pct"
                  className="shrink-0 rounded-full bg-indigo-500/12 px-2 py-0.5 text-[0.625rem] font-semibold text-indigo-600 tabular-nums dark:bg-indigo-500/20 dark:text-indigo-300"
                >
                  {currentScaleMeta.percentLabel}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="Display size"
                className="space-y-1.5"
              >
                {UI_SCALE_OPTIONS.map((opt) => {
                  const active = uiScale === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      id={`ui-scale-btn-${opt.id}`}
                      role="radio"
                      aria-checked={active}
                      onClick={() => onUiScaleChange(opt.id)}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/18 dark:ring-indigo-400/30'
                          : 'border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-slate-100/80 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-slate-600 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-xs font-semibold ${
                              active
                                ? 'text-indigo-700 dark:text-indigo-200'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {opt.label}
                          </span>
                          <span className="text-[0.625rem] font-medium text-slate-400 tabular-nums dark:text-slate-500">
                            {opt.percentLabel}
                          </span>
                        </div>
                        <p className="truncate text-[0.625rem] text-slate-500 dark:text-slate-400">
                          {opt.description}
                        </p>
                      </div>
                      {active && (
                        <Check
                          className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-300"
                          strokeWidth={2.6}
                        />
                      )}
                    </button>
                  )
                })}
              </div>

              <div className="mt-2.5 flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/90 px-3 py-2 text-xs dark:border-slate-700/70 dark:bg-slate-900/45">
                <span className="text-[0.6875rem] font-medium text-slate-500 dark:text-slate-400">
                  Preview
                </span>
                <span className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  $1,250.00 · Groceries
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
