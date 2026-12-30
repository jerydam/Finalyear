'use client'

import { useState } from 'react'
import { DEGREE_CLASSES, MAX_GPA, classify, nextClass, projectedCgpa, requiredGpa } from '@/lib/academics'

/** Works out the GPA still needed for a class of degree, from the real record. */
export function ClassPlanner({ points, units, cgpa }: { points: number; units: number; cgpa: number }) {
  const [remaining, setRemaining] = useState(60)
  const [expected, setExpected] = useState(4)
  const [target, setTarget] = useState<number>((nextClass(cgpa) ?? DEGREE_CLASSES[0]).min)

  const goal = DEGREE_CLASSES.find(c => c.min === target) ?? DEGREE_CLASSES[0]
  const needed = requiredGpa(points, units, remaining, target)
  const projected = projectedCgpa(points, units, remaining, expected)

  // Round up: a GPA rounded down would fall just short of the target.
  const neededLabel = (Math.ceil(needed * 100 - 1e-6) / 100).toFixed(2)

  return (
    <section className="panel rounded-xl p-6">
      <h2 className="text-lg font-bold">Plan your class of degree</h2>
      <p className="mt-1 text-sm text-muted-foreground">Based on your {units} graded units so far.</p>

      <div className="mt-5 grid grid-cols-2 gap-4">
        <label className="text-sm font-medium">
          I want to finish with
          <select
            value={target}
            onChange={e => setTarget(Number(e.target.value))}
            className="mt-1.5 h-10 w-full rounded-md border border-input bg-card px-2 text-sm"
          >
            {DEGREE_CLASSES.slice(0, 4).map(c => (
              <option key={c.min} value={c.min}>{c.label}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Units left to take
          <input
            type="number"
            min={1}
            max={200}
            value={remaining}
            onChange={e => setRemaining(Math.min(200, Math.max(1, Math.round(Number(e.target.value)) || 1)))}
            className="mt-1.5 h-10 w-full rounded-md border border-input bg-card px-3 text-sm tabular-nums"
          />
        </label>
      </div>

      <p role="status" className="mt-4 rounded-lg bg-secondary p-4 text-sm leading-relaxed">
        {needed > MAX_GPA ? (
          <>
            <strong>{goal.label} is out of reach in {remaining} units.</strong>{' '}
            Even with an A in every course you would finish on {projectedCgpa(points, units, remaining, MAX_GPA).toFixed(2)}.
          </>
        ) : needed <= 0 ? (
          <><strong>{goal.label} is already secured</strong> over the next {remaining} units.</>
        ) : (
          <>
            You need an average GPA of{' '}
            <strong className="text-lg tabular-nums text-primary">{neededLabel}</strong> over the next{' '}
            {remaining} units for {goal.label}.
          </>
        )}
      </p>

      <label className="mt-5 block text-sm font-medium">
        <span className="flex justify-between">
          If I average <span className="tabular-nums">{expected.toFixed(1)}</span>
        </span>
        <input
          type="range"
          min={0}
          max={5}
          step={0.1}
          value={expected}
          onChange={e => setExpected(Number(e.target.value))}
          className="mt-2 w-full cursor-pointer"
        />
      </label>
      <p className="mt-1 text-sm">
        I finish on <strong className="tabular-nums">{projected.toFixed(2)}</strong>, {classify(projected).label}.
      </p>
    </section>
  )
}
