import { Monitor, Moon, Sun, Wallet } from 'lucide-react'
import type { ThemeMode } from '../types'

interface HeaderProps {
  theme: ThemeMode
  onThemeChange: (mode: ThemeMode) => void
}

const THEME_OPTIONS: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'system', label: 'Auto', icon: Monitor },
]

export function Header({ theme, onThemeChange }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F8FAFC]/85 backdrop-blur-md transition-colors duration-200 dark:border-slate-800/80 dark:bg-[#090D16]/85">
      <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 dark:bg-indigo-500">
            <Wallet className="h-4.5 w-4.5" strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
              Hearth
            </h1>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
              Household Budget
            </p>
          </div>
        </div>

        {/* Theme Switcher Pill (Dark / Light / Auto) */}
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
                className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-all duration-200 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-50'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                <span className="hidden xs:inline sm:inline">{label}</span>
              </button>
            )
          })}
        </div>
      </div>
    </header>
  )
}
