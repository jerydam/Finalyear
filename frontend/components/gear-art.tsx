/** Line artwork built from the toothed gear on the LAUTECH crest. Decorative. */

const TEETH = 16

function gear(outer: number, inner: number): string {
  const step = (Math.PI * 2) / TEETH
  // Fractions of one tooth: rise, top, fall, valley.
  const stops: [number, number][] = [[0, inner], [0.12, outer], [0.45, outer], [0.57, inner]]
  let d = ''
  for (let tooth = 0; tooth < TEETH; tooth++) {
    for (const [at, r] of stops) {
      const a = (tooth + at) * step
      d += `${d ? 'L' : 'M'}${(200 + r * Math.cos(a)).toFixed(1)} ${(200 + r * Math.sin(a)).toFixed(1)}`
    }
  }
  return `${d}Z`
}

const OUTLINES = [0, 7, 14].map(inset => gear(196 - inset, 164 - inset))
const RAYS = Array.from({ length: 72 }, (_, i) => {
  const a = (i / 72) * Math.PI * 2
  const at = (r: number) => `${(200 + r * Math.cos(a)).toFixed(1)} ${(200 + r * Math.sin(a)).toFixed(1)}`
  return `M${at(104)}L${at(i % 2 ? 122 : 132)}`
}).join('')

export function GearArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 400" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden="true">
      {OUTLINES.map(d => <path key={d} d={d} strokeLinejoin="round" />)}
      {[138, 98, 92, 60].map(r => <circle key={r} cx={200} cy={200} r={r} />)}
      <path d={RAYS} />
    </svg>
  )
}
