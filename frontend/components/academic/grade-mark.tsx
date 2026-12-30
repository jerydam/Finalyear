import { cn } from '@/lib/utils'

/** Gold fades as the grade drops. F is solid white so it cannot be missed. */
const TONES: Record<string, string> = {
  A: 'bg-gold text-primary-foreground',
  B: 'bg-gold/45 text-foreground',
  C: 'bg-gold/20 text-foreground',
  D: 'bg-secondary text-foreground',
  E: 'border border-input text-foreground',
  F: 'bg-foreground text-primary-foreground',
}

export function gradeTone(grade: string): string {
  return TONES[grade] ?? 'bg-secondary text-muted-foreground'
}

export function GradeMark({ grade, className }: { grade: string; className?: string }) {
  return (
    <span className={cn('inline-flex size-8 items-center justify-center rounded-md text-sm font-bold', gradeTone(grade), className)}>
      {grade}
    </span>
  )
}
