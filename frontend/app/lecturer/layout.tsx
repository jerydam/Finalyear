import { redirect } from 'next/navigation'
import { AppShell } from '@/components/navigation/app-shell'

// No demo/preview fallback — see app/admin/layout.tsx for why.
async function getUser() {
  try {
    const { createClient } = await import('@/lib/supabase/server')
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    return user
  } catch {
    return null
  }
}

export default async function LecturerLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getUser()

  if (!user) {
    redirect('/login')
  }

  if (user.app_metadata?.role !== 'lecturer') {
    redirect('/login')
  }

  const userName = user.user_metadata?.full_name || user.email || 'Lecturer'

  return (
    <AppShell role="lecturer" userName={userName}>
      {children}
    </AppShell>
  )
}
