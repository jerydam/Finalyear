'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import {
  Shield,
  LayoutDashboard,
  FileText,
  Download,
  LogOut,
  Menu,
  X,
  BookOpen,
  GraduationCap,
  Users,
  BookMarked,
  CheckSquare,
  ScrollText,
  FileSpreadsheet
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { GearArt } from '@/components/gear-art'
import { Logo } from '@/components/logo'

interface NavItem {
  href: string
  label: string
  icon: React.ElementType
}

interface SidebarProps {
  role: 'student' | 'lecturer' | 'admin'
  userName?: string
}

export const studentNavItems: NavItem[] = [
  { href: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/student/register-courses', label: 'Register Courses', icon: BookMarked },
  { href: '/student/results', label: 'Results', icon: FileText },
  { href: '/student/transcript', label: 'Transcript', icon: Download },
]

export const lecturerNavItems: NavItem[] = [
  { href: '/lecturer/dashboard', label: 'Dashboard', icon: LayoutDashboard },
]

export const adminNavItems: NavItem[] = [
  { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/import', label: 'Import Data', icon: FileSpreadsheet },
  { href: '/admin/users', label: 'Users', icon: Users },
  { href: '/admin/students', label: 'Students', icon: GraduationCap },
  { href: '/admin/courses', label: 'Courses', icon: BookMarked },
  { href: '/admin/approvals', label: 'Approvals', icon: CheckSquare },
  { href: '/admin/audit-log', label: 'Audit Log', icon: ScrollText },
]

export function Sidebar({ role, userName = 'User' }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)

  const navItems = role === 'student' ? studentNavItems : role === 'lecturer' ? lecturerNavItems : adminNavItems

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    toast.success('Logged out successfully')
    router.push('/login')
    router.refresh()
  }

  // A plain element, not a nested component: that would remount on every render.
  const navContent = (
    <>
      {/* Logo */}
      <div className="relative p-5 pb-6">
        <Link href="/" className="block w-fit rounded text-sidebar-foreground">
          <Logo />
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3">
        <ul className="space-y-1">
          {navItems.map((item) => {
            const isActive = pathname === item.href || (item.href === '/lecturer/dashboard' && pathname.startsWith('/lecturer/course'))
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition-colors',
                    isActive
                      ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-sm'
                      : 'text-sidebar-foreground/85 hover:text-sidebar-foreground hover:bg-sidebar-accent'
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  {item.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      <GearArt className="pointer-events-none absolute -bottom-28 -left-28 -z-10 size-80 text-sidebar-ring/20" />

      {/* User Info */}
      <div className="border-t border-sidebar-border px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-sidebar-accent flex items-center justify-center">
            {role === 'student' ? (
              <GraduationCap className="w-5 h-5 text-sidebar-ring" />
            ) : role === 'lecturer' ? (
              <BookOpen className="w-5 h-5 text-sidebar-ring" />
            ) : (
              <Shield className="w-5 h-5 text-sidebar-ring" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-sidebar-foreground truncate">{userName}</p>
            <p className="text-xs text-sidebar-foreground/70 capitalize">{role}</p>
          </div>
        </div>
      </div>

      {/* Logout */}
      <div className="px-3 pb-4">
        <button
          onClick={handleLogout}
          className="flex items-center gap-3 px-4 py-3 w-full rounded-lg text-sm font-medium text-sidebar-foreground/75 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
        >
          <LogOut className="w-5 h-5" />
          Sign Out
        </button>
      </div>
    </>
  )

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 overflow-hidden border-r border-sidebar-border bg-sidebar fixed inset-y-0 left-0 isolate z-40">
        {navContent}
      </aside>

      {/* Mobile Header */}
      <header className="app-header lg:hidden fixed top-0 left-0 right-0 h-16 bg-sidebar border-b border-sidebar-border z-40 flex items-center px-4">
        <button
          onClick={() => setIsMobileMenuOpen(true)}
          aria-label="Open menu"
          className="p-2 rounded-lg hover:bg-sidebar-accent transition-colors"
        >
          <Menu className="w-6 h-6 text-sidebar-foreground" />
        </button>
        <div className="flex items-center gap-2 ml-4">
          <Logo compact className="text-sidebar-foreground" />
        </div>
      </header>

      {/* Mobile Menu Overlay */}
      {isMobileMenuOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="lg:hidden fixed inset-0 bg-black/50 backdrop-blur-sm z-50"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Mobile Menu */}
      <motion.aside
        inert={!isMobileMenuOpen}
        initial={{ x: '-100%' }}
        animate={{ x: isMobileMenuOpen ? 0 : '-100%' }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        className="lg:hidden fixed inset-y-0 left-0 isolate w-72 overflow-hidden bg-sidebar z-50 flex flex-col"
      >
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-label="Close menu"
          className="absolute top-4 right-4 text-sidebar-foreground"
        >
          <X className="w-5 h-5" />
        </Button>
        {navContent}
      </motion.aside>
    </>
  )
}
