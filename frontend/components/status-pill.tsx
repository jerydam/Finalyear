import { cn } from '@/lib/utils'

const TONES = {
  good: 'bg-gold/15 text-gold before:bg-gold',
  wait: 'border border-input text-foreground before:border before:border-foreground',
  bad: 'bg-foreground text-primary-foreground before:bg-primary-foreground',
  plain: 'bg-secondary text-foreground before:bg-muted-foreground',
}

export function StatusPill({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold before:size-1.5 before:rounded-full', TONES[tone])}>
      {children}
    </span>
  )
}
