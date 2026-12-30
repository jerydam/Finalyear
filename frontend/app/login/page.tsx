'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Mail, Lock, Eye, EyeOff, Loader2, ArrowLeft } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { GearArt } from '@/components/gear-art'
import { Logo } from '@/components/logo'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!email || !password) {
      toast.error('Please fill in all fields')
      return
    }

    setIsLoading(true)
    
    try {
      const supabase = createClient()
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) {
        toast.error(error.message)
        return
      }

      if (data.user) {
        // Role lives in app_metadata (server-authoritative, set by the admin
        // API on account creation) — not user_metadata.
        const role = data.user.app_metadata?.role as string | undefined
        const redirectPath =
          role === 'admin' ? '/admin/dashboard' : role === 'lecturer' ? '/lecturer/dashboard' : '/student/dashboard'
        toast.success('Welcome back!')
        router.push(redirectPath)
        router.refresh()
      }
    } catch {
      toast.error('An unexpected error occurred')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative isolate hidden flex-col justify-between overflow-hidden border-r bg-sidebar p-12 text-white lg:flex">
        <GearArt className="pointer-events-none absolute -bottom-72 -right-72 -z-10 size-[46rem] text-sidebar-ring/25" />
        <Link href="/" className="w-fit rounded"><Logo /></Link>
        <div className="max-w-lg">
          <p className="display text-5xl font-black leading-[1.05] text-balance">Every result, approved and accounted for</p>
          <p className="mt-6 text-lg leading-relaxed text-white/85">
            Students view approved results and issue verifiable transcripts. Lecturers submit scores.
            Administrators approve and publish them.
          </p>
        </div>
        <p className="text-sm text-white/75">Ladoke Akintola University of Technology, Ogbomoso</p>
      </div>

      <div className="flex items-center justify-center bg-card p-6 sm:p-12">
        <div className="w-full max-w-md">
          <Link href="/" className="mb-10 block w-fit rounded lg:hidden"><Logo /></Link>
          <Link href="/" className="mb-8 flex items-center gap-2 text-sm w-fit text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" />
            Back to home
          </Link>

          <div>
            <div className="mb-8">
              <h1 className="mb-2 text-4xl font-extrabold">Sign in</h1>
              <p className="text-muted-foreground">Use the email and password issued to you.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-foreground">
                  Email Address
                </Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@institution.edu"
                    className="pl-11 h-12 bg-card text-foreground placeholder:text-muted-foreground focus-visible:ring-primary"
                    disabled={isLoading}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password" className="text-foreground">
                  Password
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="pl-11 pr-11 h-12 bg-card text-foreground placeholder:text-muted-foreground focus-visible:ring-primary"
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <Button 
                type="submit" 
                className="w-full h-12 bg-primary text-primary-foreground font-medium"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  'Sign in'
                )}
              </Button>
            </form>

            <p className="mt-6 text-sm text-muted-foreground">
              Can&apos;t sign in? Ask your department&apos;s ICT office to reset your password.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
