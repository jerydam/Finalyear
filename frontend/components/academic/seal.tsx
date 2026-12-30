import { useMemo } from 'react'
import { cn } from '@/lib/utils'

/**
 * A guilloché rosette (the engraved pattern on certificates and banknotes)
 * drawn entirely from a SHA-256 digest. The same code always draws the same
 * seal, and a different code draws a visibly different one, so two records can
 * be compared at a glance. The digest itself remains the actual proof.
 */

const SAMPLES = 240

function bytesOf(digest: string): number[] {
  return Array.from({ length: 32 }, (_, i) => parseInt(digest.slice(i * 2, i * 2 + 2), 16) || 0)
}

function rosette(digest: string): string[] {
  const b = bytesOf(digest)
  const bands = [
    { radius: 82, amp: 5 + (b[0] % 8), lobes: 12 + (b[1] % 17), wobble: 1 + (b[2] % 5), harmonic: 2 + (b[3] % 5) },
    { radius: 56, amp: 8 + (b[4] % 11), lobes: 6 + (b[5] % 11), wobble: 1 + (b[6] % 6), harmonic: 2 + (b[7] % 4) },
    { radius: 27, amp: 6 + (b[8] % 10), lobes: 3 + (b[9] % 7), wobble: 1 + (b[10] % 4), harmonic: 2 + (b[11] % 3) },
  ]

  return bands.flatMap((band, bandIndex) => {
    const start = (b[12 + bandIndex] / 255) * Math.PI * 2
    const copies = 5
    return Array.from({ length: copies }, (_, copy) => {
      const phase = start + (copy / copies) * Math.PI
      let d = ''
      for (let i = 0; i < SAMPLES; i++) {
        const t = (i / SAMPLES) * Math.PI * 2
        const r =
          band.radius +
          band.amp * Math.sin(band.lobes * t + phase) +
          band.wobble * Math.sin(band.harmonic * t + start)
        // Rounded so server and browser markup agree during hydration.
        d += `${i === 0 ? 'M' : 'L'}${(100 + r * Math.cos(t)).toFixed(1)} ${(100 + r * Math.sin(t)).toFixed(1)}`
      }
      return `${d}Z`
    })
  })
}

export function Seal({ digest, className }: { digest: string; className?: string }) {
  const paths = useMemo(() => rosette(digest), [digest])
  return (
    <svg viewBox="0 0 200 200" className={cn('size-40', className)} fill="none" aria-hidden="true">
      {paths.map((d, i) => (
        <path key={i} d={d} stroke="currentColor" strokeWidth={0.7} strokeLinejoin="round" />
      ))}
    </svg>
  )
}
