'use client'

import { usePathname } from 'next/navigation'
import { Sidebar, adminNavItems, lecturerNavItems, studentNavItems } from '@/components/navigation/sidebar'
import { Initials } from '@/components/initials'

type Role = 'student' | 'lecturer' | 'admin'

const NAV = { student: studentNavItems, lecturer: lecturerNavItems, admin: adminNavItems }
const PORTAL = { student: 'Student portal', lecturer: 'Lecturer portal', admin: 'Administration' }

export function AppShell({ role, userName, children }: { role: Role; userName: string; children: React.ReactNode }) {
  const pathname = usePathname()
  const page = NAV[role].find(item => item.href === pathname)?.label ?? 'Course grading'

  return (
    <div className="min-h-screen bg-background">
      <Sidebar role={role} userName={userName} />
      <div className="pt-16 lg:pl-64 lg:pt-0">
        <header className="app-header sticky top-0 z-30 hidden h-16 items-center justify-between border-b bg-card px-8 lg:flex">
          <p className="text-sm text-muted-foreground">
            {PORTAL[role]} <span className="mx-2 text-input">/</span>
            <span className="font-semibold text-foreground">{page}</span>
          </p>
          <div className="flex items-center gap-3">
            <span className="text-right leading-tight">
              <span className="block text-sm font-semibold">{userName}</span>
              <span className="block text-xs capitalize text-muted-foreground">{role}</span>
            </span>
            <Initials name={userName} />
          </div>
        </header>
        <main className="p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  )
}
