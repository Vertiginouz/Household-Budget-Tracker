import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import {
  getMemberOptionIdSuffix,
  type HouseholdMember,
} from '../utils/members'

export interface MemberPickerProps {
  idPrefix: string
  label: string
  icon?: ReactNode
  members: HouseholdMember[]
  selectedEmail: string
  onSelect: (member: HouseholdMember) => void
  compact?: boolean
}

export function MemberPicker({
  idPrefix,
  label,
  icon,
  members,
  selectedEmail,
  onSelect,
  compact = false,
}: MemberPickerProps) {
  const normalizedSelected = selectedEmail.trim().toLowerCase()

  return (
    <div>
      <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        {icon}
        <span>{label}</span>
      </span>

      <div role="group" aria-label={label} className="grid grid-cols-2 gap-2">
        {members.map((member) => {
          const isSelected = normalizedSelected === member.email
          const isPrimary = member.tone === 'primary'

          return (
            <button
              key={member.email}
              type="button"
              id={`${idPrefix}-${getMemberOptionIdSuffix(member.email)}`}
              data-testid={`${idPrefix}-option`}
              data-member-email={member.email}
              data-member-tone={member.tone}
              aria-pressed={isSelected}
              onClick={() => onSelect(member)}
              className={`flex min-w-0 items-center gap-2 overflow-hidden rounded-xl border text-left transition-colors cursor-pointer ${
                compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
              } ${
                isSelected
                  ? isPrimary
                    ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/18 dark:ring-indigo-400/30'
                    : 'border-teal-500 bg-teal-500/10 ring-1 ring-teal-500/30 dark:border-teal-400 dark:bg-teal-500/18 dark:ring-teal-400/30'
                  : 'border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-slate-100/80 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-slate-600 dark:hover:bg-slate-800/70'
              }`}
            >
              <span
                className={`flex shrink-0 items-center justify-center rounded-full font-bold text-white ${
                  compact ? 'h-6 w-6 text-[0.6875rem]' : 'h-7 w-7 text-xs'
                } ${isPrimary ? 'bg-indigo-500' : 'bg-teal-500'}`}
              >
                {member.shortName.charAt(0).toUpperCase()}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`truncate text-xs font-semibold ${
                      isSelected
                        ? isPrimary
                          ? 'text-indigo-700 dark:text-indigo-200'
                          : 'text-teal-700 dark:text-teal-200'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {member.shortName}
                  </span>
                  {isSelected && (
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isPrimary
                          ? 'text-indigo-600 dark:text-indigo-300'
                          : 'text-teal-600 dark:text-teal-300'
                      }`}
                      strokeWidth={2.6}
                    />
                  )}
                </div>
                <p
                  className="truncate text-[0.625rem] text-slate-400 dark:text-slate-500"
                  title={member.email}
                >
                  {member.email}
                </p>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
