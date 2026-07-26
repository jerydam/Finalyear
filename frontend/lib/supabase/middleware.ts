import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Routes reachable without a session. Everything else requires one.
const PUBLIC_ROUTES = ['/', '/login', '/verify', '/auth/callback', '/auth/error']

function isPublic(pathname: string): boolean {
  return (
    PUBLIC_ROUTES.some(route => pathname === route) ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/verify/')
  )
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  // Misconfiguration must fail closed. Previously this returned "allow" for
  // every route, so a deploy with missing env vars silently unlocked the whole
  // app — the one situation where auth is least able to defend itself.
  if (!supabaseUrl || !supabaseAnonKey) {
    if (isPublic(request.nextUrl.pathname)) {
      return supabaseResponse
    }
    const url = request.nextUrl.clone()
    url.pathname = '/auth/error'
    url.search = '?reason=configuration'
    return NextResponse.redirect(url)
  }

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const pathname = request.nextUrl.pathname
  const isPublicRoute = isPublic(pathname)

  let user = null
  try {
    const { data } = await supabase.auth.getUser()
    user = data.user
  } catch {
    // Auth lookup failed (network, Supabase outage). Treat as unauthenticated:
    // public routes still render, protected ones fall through to the redirect
    // below rather than being served without a verified session.
  }

  // If no user and trying to access protected routes
  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  // Role-based routing for authenticated users.
  // Role lives in app_metadata (server-authoritative, set by the admin API
  // on account creation) — not user_metadata.
  if (user) {
    const role = user.app_metadata?.role as string | undefined
    const homeForRole = role === 'admin' ? '/admin/dashboard' : role === 'lecturer' ? '/lecturer/dashboard' : '/student/dashboard'

    // Redirect authenticated users away from login page
    if (pathname === '/login') {
      const url = request.nextUrl.clone()
      url.pathname = homeForRole
      return NextResponse.redirect(url)
    }

    // Check role-based access
    if (pathname.startsWith('/student') && role !== 'student') {
      const url = request.nextUrl.clone()
      url.pathname = role ? homeForRole : '/login'
      return NextResponse.redirect(url)
    }

    if (pathname.startsWith('/lecturer') && role !== 'lecturer') {
      const url = request.nextUrl.clone()
      url.pathname = role ? homeForRole : '/login'
      return NextResponse.redirect(url)
    }

    if (pathname.startsWith('/admin') && role !== 'admin') {
      const url = request.nextUrl.clone()
      url.pathname = role ? homeForRole : '/login'
      return NextResponse.redirect(url)
    }
  }

  return supabaseResponse
}
