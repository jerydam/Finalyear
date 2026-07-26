import { redirect } from 'next/navigation'
import { Sidebar } from '@/components/navigation/sidebar'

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
    <div className="min-h-screen bg-background">
      <Sidebar role="admin" userName={userName} />

      {/* Main Content */}
      <main className="lg:pl-64">
        <div className="min-h-screen pt-16 lg:pt-0">
          <div className="p-4 sm:p-6 lg:p-8">
            {children}
          </div>
        </div>
      </main>
    </div>
  )
}
