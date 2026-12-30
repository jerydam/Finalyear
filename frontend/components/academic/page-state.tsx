import { AlertCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function PageLoading({ label }: { label: string }) {
  return (
    <div role="status" className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
      <Loader2 className="size-8 animate-spin text-primary" />
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  )
}

export function PageError({ title, detail }: { title: string; detail: string }) {
  return (
    <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <AlertCircle className="size-8 text-destructive" />
      <p className="font-semibold">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{detail}</p>
      <Button variant="outline" onClick={() => window.location.reload()}>Try again</Button>
    </div>
  )
}
