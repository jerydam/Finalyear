import { cn } from '@/lib/utils'

const TONES = {
  gold: 'bg-gold text-primary-foreground',
  plain: 'bg-secondary text-gold',
}

export function StatCard({ title, value, sub, icon: Icon, tone = 'plain' }: {
  title: string
  value: string | number
  sub?: string
  icon: React.ElementType
  tone?: keyof typeof TONES
}) {
  return (
    <div className="panel flex items-center gap-4 rounded-xl p-5">
      <span className={cn('flex size-12 shrink-0 items-center justify-center rounded-lg', TONES[tone])}>
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">{title}</p>
        <p className="display text-3xl font-extrabold leading-tight tabular-nums">{value}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
    </div>
  )
}
