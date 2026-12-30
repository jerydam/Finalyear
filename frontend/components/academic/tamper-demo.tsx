'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react'
import { Seal } from '@/components/academic/seal'
import { GradeMark } from '@/components/academic/grade-mark'
import { cn } from '@/lib/utils'

const ISSUED = [
  { code: 'CSC301', title: 'Database Management Systems', units: 3, score: 82 },
  { code: 'CSC303', title: 'Operating Systems', units: 3, score: 69 },
  { code: 'CSC305', title: 'Software Engineering', units: 3, score: 76 },
  { code: 'CSC307', title: 'Computer Networks', units: 2, score: 58 },
]

/** SHA-256 of JSON.stringify(ISSUED). Update it if the sample rows change. */
const ISSUED_DIGEST = '0726c7ac5b2b85e547b9a9f426d88795d896131d57282b12a2f67dbb24637f24'

function letter(score: number): string {
  if (score >= 70) return 'A'
  if (score >= 60) return 'B'
  if (score >= 50) return 'C'
  if (score >= 45) return 'D'
  if (score >= 40) return 'E'
  return 'F'
}

/** A sample result slip whose hash is recomputed in the browser on every edit. */
export function TamperDemo() {
  const [rows, setRows] = useState(ISSUED)
  const [digest, setDigest] = useState(ISSUED_DIGEST)

  useEffect(() => {
    let stale = false
    // crypto.subtle only exists on HTTPS and localhost.
    if (!globalThis.crypto?.subtle) return
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(rows))).then(buffer => {
      if (stale) return
      setDigest(Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join(''))
    })
    return () => {
      stale = true
    }
  }, [rows])

  const intact = digest === ISSUED_DIGEST

  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-2xl">
      <div className="flex items-center justify-between gap-4 border-b px-5 py-3.5 sm:px-6">
        <div>
          <p className="text-sm font-semibold">Sample result slip</p>
          <p className="text-xs text-muted-foreground">Move a score to see how an altered result is detected</p>
        </div>
        <button
          type="button"
          onClick={() => setRows(ISSUED)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded text-sm font-medium text-primary hover:underline',
            intact && 'invisible'
          )}
        >
          <RotateCcw className="size-3.5" /> Restore marks
        </button>
      </div>

      <ul className="divide-y px-5 sm:px-6">
        {rows.map((row, i) => (
          <li key={row.code} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[1fr_9rem_auto]">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{row.code}</p>
              <p className="truncate text-xs text-muted-foreground">{row.title}</p>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={row.score}
              aria-label={`${row.code} score`}
              onChange={e =>
                setRows(prev => prev.map((r, j) => (j === i ? { ...r, score: Number(e.target.value) } : r)))
              }
              className="order-3 col-span-2 h-6 w-full cursor-pointer sm:order-none sm:col-span-1"
            />
            <div className="flex items-center gap-3">
              <span className="w-7 text-right text-sm font-semibold tabular-nums">{row.score}</span>
              <GradeMark grade={letter(row.score)} />
            </div>
          </li>
        ))}
      </ul>

      <div
        className={cn(
          'flex items-center gap-5 rounded-b-xl border-t p-5 transition-colors sm:px-6',
          intact ? 'bg-success/5 text-success' : 'bg-destructive/5 text-destructive'
        )}
      >
        <Seal digest={digest} className="size-28 shrink-0 sm:size-36" />
        <div className="min-w-0">
          <p role="status" className="flex items-center gap-2 font-semibold">
            {intact ? <CheckCircle2 className="size-5 shrink-0" /> : <XCircle className="size-5 shrink-0" />}
            {intact ? 'Matches the issued code' : 'Altered: code no longer matches'}
          </p>
          <p className="mt-2 break-all font-mono text-[11px] leading-relaxed text-foreground/75">{digest}</p>
        </div>
      </div>
    </div>
  )
}
