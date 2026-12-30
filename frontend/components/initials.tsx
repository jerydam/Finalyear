import { cn } from '@/lib/utils'

export function Initials({ name, className }: { name: string; className?: string }) {
  const words = name.replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, '').split(/\s+/).filter(Boolean)
  const letters = [words[0], words.length > 1 ? words[words.length - 1] : undefined].map(w => w?.[0] ?? '').join('')
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold uppercase text-accent-foreground',
        className
      )}
    >
      {letters}
    </span>
  )
}
