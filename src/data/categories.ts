import {
  Award,
  Briefcase,
  Building2,
  Car,
  Film,
  GraduationCap,
  Hammer,
  HeartPulse,
  Home,
  Landmark,
  MoreHorizontal,
  PawPrint,
  PiggyBank,
  Plane,
  RotateCcw,
  Scissors,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  User,
  Utensils,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type {
  CategoryLimits,
  ExpenseCategory,
  IncomeSource,
  SavingsCategory,
} from '../types'
import { normalizeExpenseCategory } from '../utils/spending'

export interface CategoryMeta<T extends string = string> {
  id: T
  label: string
  icon: LucideIcon
  color: string // Hex color for charts & accents
  softBg: string // Tailwind class for icon badge bg
  textClass: string // Tailwind class for icon color
}

export const EXPENSE_CATEGORIES: CategoryMeta<ExpenseCategory>[] = [
  {
    id: 'Groceries',
    label: 'Groceries',
    icon: ShoppingCart,
    color: '#10B981',
    softBg: 'bg-emerald-500/12 dark:bg-emerald-500/15',
    textClass: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'Dining Out',
    label: 'Dining Out',
    icon: Utensils,
    color: '#F59E0B',
    softBg: 'bg-amber-500/12 dark:bg-amber-500/15',
    textClass: 'text-amber-600 dark:text-amber-400',
  },
  {
    id: 'Housing/Bills',
    label: 'Housing/Bills',
    icon: Home,
    color: '#3B82F6',
    softBg: 'bg-blue-500/12 dark:bg-blue-500/15',
    textClass: 'text-blue-600 dark:text-blue-400',
  },
  {
    id: 'Transportation',
    label: 'Transportation',
    icon: Car,
    color: '#06B6D4',
    softBg: 'bg-cyan-500/12 dark:bg-cyan-500/15',
    textClass: 'text-cyan-600 dark:text-cyan-400',
  },
  {
    id: 'Shopping',
    label: 'Shopping',
    icon: ShoppingBag,
    color: '#EC4899',
    softBg: 'bg-pink-500/12 dark:bg-pink-500/15',
    textClass: 'text-pink-600 dark:text-pink-400',
  },
  {
    id: 'Health',
    label: 'Health',
    icon: HeartPulse,
    color: '#14B8A6',
    softBg: 'bg-teal-500/12 dark:bg-teal-500/15',
    textClass: 'text-teal-600 dark:text-teal-400',
  },
  {
    id: 'Pets',
    label: 'Pets',
    icon: PawPrint,
    color: '#F97316',
    softBg: 'bg-orange-500/12 dark:bg-orange-500/15',
    textClass: 'text-orange-600 dark:text-orange-400',
  },
  {
    id: 'Travel',
    label: 'Travel',
    icon: Plane,
    color: '#8B5CF6',
    softBg: 'bg-violet-500/12 dark:bg-violet-500/15',
    textClass: 'text-violet-600 dark:text-violet-400',
  },
  {
    id: 'Entertainment',
    label: 'Entertainment',
    icon: Film,
    color: '#E11D48',
    softBg: 'bg-rose-500/12 dark:bg-rose-500/15',
    textClass: 'text-rose-600 dark:text-rose-400',
  },
  {
    id: 'Government',
    label: 'Government',
    icon: Building2,
    color: '#64748B',
    softBg: 'bg-slate-500/12 dark:bg-slate-400/15',
    textClass: 'text-slate-600 dark:text-slate-300',
  },
  {
    id: 'Insurance',
    label: 'Insurance',
    icon: ShieldCheck,
    color: '#0284C7',
    softBg: 'bg-sky-500/12 dark:bg-sky-500/15',
    textClass: 'text-sky-600 dark:text-sky-400',
  },
  {
    id: 'Education',
    label: 'Education',
    icon: GraduationCap,
    color: '#4F46E5',
    softBg: 'bg-indigo-500/12 dark:bg-indigo-500/15',
    textClass: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    id: 'Home Improvement',
    label: 'Home Improvement',
    icon: Hammer,
    color: '#D97706',
    softBg: 'bg-amber-500/12 dark:bg-amber-500/15',
    textClass: 'text-amber-600 dark:text-amber-400',
  },
  {
    id: 'Personal Care',
    label: 'Personal Care',
    icon: Scissors,
    color: '#C026D3',
    softBg: 'bg-fuchsia-500/12 dark:bg-fuchsia-500/15',
    textClass: 'text-fuchsia-600 dark:text-fuchsia-400',
  },
  {
    id: 'Services',
    label: 'Services',
    icon: Wrench,
    color: '#0D9488',
    softBg: 'bg-teal-500/12 dark:bg-teal-500/15',
    textClass: 'text-teal-600 dark:text-teal-400',
  },
  {
    id: 'Other',
    label: 'Other',
    icon: MoreHorizontal,
    color: '#94A3B8',
    softBg: 'bg-slate-500/12 dark:bg-slate-400/15',
    textClass: 'text-slate-600 dark:text-slate-300',
  },
]

export const INCOME_SOURCES: CategoryMeta<IncomeSource>[] = [
  {
    id: 'Paycheck',
    label: 'Paycheck',
    icon: Wallet,
    color: '#10B981',
    softBg: 'bg-emerald-500/12 dark:bg-emerald-500/15',
    textClass: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'Bonus',
    label: 'Bonus',
    icon: Award,
    color: '#0EA5E9',
    softBg: 'bg-sky-500/12 dark:bg-sky-500/15',
    textClass: 'text-sky-600 dark:text-sky-400',
  },
  {
    id: 'Side Hustle',
    label: 'Side Hustle',
    icon: Briefcase,
    color: '#14B8A6',
    softBg: 'bg-teal-500/12 dark:bg-teal-500/15',
    textClass: 'text-teal-600 dark:text-teal-400',
  },
  {
    id: 'Refund/Other',
    label: 'Refund/Other',
    icon: RotateCcw,
    color: '#6366F1',
    softBg: 'bg-indigo-500/12 dark:bg-indigo-500/15',
    textClass: 'text-indigo-600 dark:text-indigo-400',
  },
]

export const SAVINGS_CATEGORIES: CategoryMeta<SavingsCategory>[] = [
  {
    id: 'Vacation',
    label: 'Vacation',
    icon: Plane,
    color: '#0EA5E9',
    softBg: 'bg-sky-500/12 dark:bg-sky-500/15',
    textClass: 'text-sky-600 dark:text-sky-400',
  },
  {
    id: 'House',
    label: 'House',
    icon: Home,
    color: '#6366F1',
    softBg: 'bg-indigo-500/12 dark:bg-indigo-500/15',
    textClass: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    id: 'Cars',
    label: 'Cars',
    icon: Car,
    color: '#10B981',
    softBg: 'bg-emerald-500/12 dark:bg-emerald-500/15',
    textClass: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'Personal',
    label: 'Personal',
    icon: User,
    color: '#8B5CF6',
    softBg: 'bg-violet-500/12 dark:bg-violet-500/15',
    textClass: 'text-violet-600 dark:text-violet-400',
  },
  {
    id: 'Guilt-free',
    label: 'Guilt-free',
    icon: Sparkles,
    color: '#D946EF',
    softBg: 'bg-fuchsia-500/12 dark:bg-fuchsia-500/15',
    textClass: 'text-fuchsia-600 dark:text-fuchsia-400',
  },
  {
    id: 'Pre-tax retirement',
    label: 'Pre-tax retirement',
    icon: Landmark,
    color: '#F59E0B',
    softBg: 'bg-amber-500/12 dark:bg-amber-500/15',
    textClass: 'text-amber-600 dark:text-amber-400',
  },
  {
    id: 'After-tax retirement',
    label: 'After-tax retirement',
    icon: TrendingUp,
    color: '#14B8A6',
    softBg: 'bg-teal-500/12 dark:bg-teal-500/15',
    textClass: 'text-teal-600 dark:text-teal-400',
  },
]

export const SAVINGS_META: CategoryMeta<'Savings'> = {
  id: 'Savings',
  label: 'Savings',
  icon: PiggyBank,
  color: '#8B5CF6',
  softBg: 'bg-violet-500/12 dark:bg-violet-500/15',
  textClass: 'text-violet-600 dark:text-violet-400',
}

export const LEFTOVER_EXCLUDED_SAVINGS_CATEGORIES: ReadonlySet<string> =
  new Set(['Pre-tax retirement'])

export function isExcludedFromLeftover(category: string): boolean {
  return LEFTOVER_EXCLUDED_SAVINGS_CATEGORIES.has(category)
}

export const DEFAULT_CATEGORY_LIMITS: CategoryLimits = {
  'Housing/Bills': 2400,
  Groceries: 600,
  'Dining Out': 250,
  Transportation: 200,
  Shopping: 200,
  Health: 150,
}

export function getCategoryMeta(category: string): CategoryMeta {
  if (category === SAVINGS_META.id) return SAVINGS_META
  const nonExpense =
    INCOME_SOURCES.find((c) => c.id === category) ||
    SAVINGS_CATEGORIES.find((c) => c.id === category)
  if (nonExpense) return nonExpense
  const normalizedExpense = normalizeExpenseCategory(category)
  return (
    EXPENSE_CATEGORIES.find((c) => c.id === normalizedExpense) ??
    EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1]
  )
}
