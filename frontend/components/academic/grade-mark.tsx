import { cn } from '@/lib/utils'

const TONES: Record<string, string> = {
  A: 'bg-emerald-100 text-emerald-900',
  B: 'bg-sky-100 text-sky-900',
  C: 'bg-amber-100 text-amber-900',
  D: 'bg-orange-100 text-orange-900',
  E: 'bg-orange-200 text-orange-950',
  F: 'bg-rose-100 text-rose-900',
}

export function GradeMark({ grade, className }: { grade: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-md text-sm font-bold',
        TONES[grade] ?? 'bg-secondary text-muted-foreground',
        className
      )}
    >
      {grade}
    </span>
  )
}
