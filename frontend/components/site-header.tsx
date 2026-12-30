import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/logo'

/** Header for public pages. Sits on the charcoal band. */
export function SiteHeader({ home = false }: { home?: boolean }) {
  return (
    <header className="relative z-10 border-b border-white/15">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="rounded text-white"><Logo /></Link>
        <nav className="flex items-center gap-2 sm:gap-3">
          {home ? (
            <Button asChild variant="ghost" className="hidden text-white hover:bg-white/10 hover:text-white sm:inline-flex">
              <Link href="/verify">Verify a transcript</Link>
            </Button>
          ) : (
            <Button asChild variant="ghost" className="hidden text-white hover:bg-white/10 hover:text-white sm:inline-flex">
              <Link href="/"><ArrowLeft /> Home</Link>
            </Button>
          )}
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
        </nav>
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t bg-background text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-4 py-10 sm:px-6 lg:px-8">
        <Logo />
        <p className="text-sm text-white/75">
          Final year project, Ladoke Akintola University of Technology, Ogbomoso
        </p>
      </div>
    </footer>
  )
}
