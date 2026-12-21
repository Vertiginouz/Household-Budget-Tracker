import {
  BarChart3,
  Clock,
  PieChart,
  PiggyBank,
  PlusCircle,
  Repeat,
} from 'lucide-react'
import type { TabId } from '../types'

interface BottomNavProps {
  activeTab: TabId
  onTabChange: (tab: TabId) => void
}

const TABS: { id: TabId; label: string; icon: typeof PlusCircle }[] = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'log', label: 'Log', icon: PlusCircle },
  { id: 'spending', label: 'Spending', icon: PieChart },
  { id: 'savings', label: 'Savings', icon: PiggyBank },
  { id: 'recurring', label: 'Recurring', icon: Repeat },
  { id: 'history', label: 'History', icon: Clock },
]

export function BottomNav({ activeTab, onTabChange }: BottomNavProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/80 backdrop-blur-md transition-colors duration-200 md:hidden dark:border-slate-800/90 dark:bg-[#0F172A]/80 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-lg grid-cols-6 px-0.5 py-1.5">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id
          return (
            <button
              key={id}
              type="button"
              id={`nav-tab-${id}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onTabChange(id)}
              className={`group flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-1.5 transition-all duration-200 cursor-pointer ${
                active
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <span
                className={`flex h-7 w-9 items-center justify-center rounded-full transition-all duration-200 ${
                  active
                    ? 'bg-indigo-600/12 dark:bg-indigo-500/20'
                    : 'bg-transparent group-hover:bg-slate-200/50 dark:group-hover:bg-slate-800/60'
                }`}
              >
                <Icon
                  className="h-4 w-4 transition-transform duration-200"
                  strokeWidth={active ? 2.3 : 1.9}
                />
              </span>
              <span
                className={`max-w-full truncate text-[0.625rem] leading-none tracking-tight ${
                  active ? 'font-semibold' : 'font-medium'
                }`}
              >
                {label}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
