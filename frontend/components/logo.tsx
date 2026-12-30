import { ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('flex items-center gap-3', className)}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <ShieldCheck className="size-5.5" strokeWidth={2.25} aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="display block text-lg font-extrabold">ResultChain</span>
        {!compact && <span className="block text-xs opacity-80">Student Result Management</span>}
      </span>
    </span>
  )
}
