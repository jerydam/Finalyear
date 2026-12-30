import { redirect } from 'next/navigation'
import { AppShell } from '@/components/navigation/app-shell'

// No demo/preview fallback: this layout previously synthesised an admin user
// whenever Supabase env vars were absent, which handed out the admin console
// to anyone hitting a misconfigured deployment. Missing config or no session
// now both mean "not signed in".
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

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getUser()

  if (!user) {
    redirect('/login')
  }

  // Defence in depth — middleware already gates by role, but a layout that
  // renders the admin shell shouldn't depend on that being the only check.
  if (user.app_metadata?.role !== 'admin') {
    redirect('/login')
  }

  const userName = user.user_metadata?.full_name || user.email || 'Admin'

  return (
    <AppShell role="admin" userName={userName}>
      {children}
    </AppShell>
  )
}
