import { DEGREE_CLASSES, MAX_GPA, classify } from '@/lib/academics'
import { cn } from '@/lib/utils'

/** The 0 to 5 scale divided into degree classes, with the student's position on it. */
export function ClassLadder({ cgpa }: { cgpa: number }) {
  const current = classify(cgpa)
  const ascending = [...DEGREE_CLASSES].reverse()

  return (
    <div>
      <div className="relative pt-3">
        <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
          {ascending.map((c, i) => {
            const end = ascending[i + 1]?.min ?? MAX_GPA
            return (
              <div
                key={c.label}
                style={{ width: `${((end - c.min) / MAX_GPA) * 100}%` }}
                className={c === current ? 'bg-sidebar-ring' : 'bg-sidebar-primary'}
              />
            )
          })}
        </div>
        <div
          className="absolute top-0 h-9 w-1 -translate-x-1/2 rounded-full bg-white ring-2 ring-sidebar"
          style={{ left: `${(cgpa / MAX_GPA) * 100}%` }}
        />
      </div>
      <div className="mt-5 flex gap-0.5 text-xs">
        {ascending.map((c, i) => {
          const end = ascending[i + 1]?.min ?? MAX_GPA
          return (
            <div
              key={c.label}
              style={{ width: `${((end - c.min) / MAX_GPA) * 100}%` }}
              className={cn('leading-tight', c === current ? 'font-semibold text-white' : 'text-sidebar-foreground/70')}
            >
              <span className="block tabular-nums">{c.min.toFixed(1)}</span>
              <span className="hidden sm:block">{c.short}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
