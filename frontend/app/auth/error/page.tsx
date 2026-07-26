import Link from 'next/link'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>
}) {
  const { reason } = await searchParams
  const isConfigError = reason === 'configuration'

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="glass rounded-2xl p-8 max-w-md w-full text-center">
        <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-6">
          <AlertCircle className="w-8 h-8 text-destructive" />
        </div>

        <h1 className="text-2xl font-semibold text-foreground mb-2">
          {isConfigError ? 'Service Unavailable' : 'Authentication Error'}
        </h1>

        <p className="text-muted-foreground mb-8">
          {isConfigError
            ? 'This deployment is missing its authentication configuration, so protected pages are unavailable. Please contact your ICT department.'
            : 'There was a problem signing you in. This could be due to an expired link or an invalid session.'}
        </p>

        <div className="flex flex-col gap-3">
          <Button asChild className="w-full bg-primary hover:bg-primary/90">
            <Link href="/login">
              Try Again
            </Link>
          </Button>
          
          <Button asChild variant="ghost" className="w-full">
            <Link href="/">
              Return Home
            </Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
