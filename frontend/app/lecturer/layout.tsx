import { redirect } from 'next/navigation'
import { Sidebar } from '@/components/navigation/sidebar'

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
    <div className="min-h-screen bg-background">
      <Sidebar role="lecturer" userName={userName} />
      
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
