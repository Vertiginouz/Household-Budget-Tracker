import {
  Award,
  Briefcase,
  Car,
  HeartPulse,
  Home,
  MoreHorizontal,
  PawPrint,
  PiggyBank,
  RotateCcw,
  ShoppingBag,
  ShoppingCart,
  Utensils,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type {
  CategoryLimits,
  ExpenseCategory,
  IncomeSource,
  SavingsCategory,
} from '../types'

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
    id: 'Health/Personal',
    label: 'Health/Personal',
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

export const SAVINGS_META: CategoryMeta<SavingsCategory> = {
  id: 'Savings',
  label: 'Savings',
  icon: PiggyBank,
  color: '#8B5CF6',
  softBg: 'bg-violet-500/12 dark:bg-violet-500/15',
  textClass: 'text-violet-600 dark:text-violet-400',
}

export const DEFAULT_CATEGORY_LIMITS: CategoryLimits = {
  'Housing/Bills': 2400,
  Groceries: 600,
  'Dining Out': 250,
  Transportation: 200,
  Shopping: 200,
  'Health/Personal': 150,
}

export function getCategoryMeta(category: string): CategoryMeta {
  if (category === SAVINGS_META.id) return SAVINGS_META
  const found =
    EXPENSE_CATEGORIES.find((c) => c.id === category) ||
    INCOME_SOURCES.find((c) => c.id === category)
  return found ?? EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1]
}
