'use client'

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { gpaTrend } from '@/lib/academics'

type Point = ReturnType<typeof gpaTrend>[number]

export function GpaChart({ data }: { data: Point[] }) {
  return (
    <>
      <div className="h-64 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, left: -20, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} padding={{ left: 16, right: 16 }} />
            <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} />
            <Tooltip
              cursor={{ stroke: 'var(--input)' }}
              labelFormatter={(_, payload) => `${payload?.[0]?.payload.term ?? ''} semester`}
              formatter={(value: number) => value.toFixed(2)}
              itemStyle={{ color: 'var(--foreground)' }}
              contentStyle={{ borderRadius: 8, backgroundColor: 'var(--popover)', borderColor: 'var(--border)', fontSize: 13 }}
            />
            <Legend verticalAlign="top" align="left" height={32} iconType="plainline" wrapperStyle={{ paddingLeft: 24 }} formatter={v => <span className="text-sm text-foreground">{v}</span>} />
            <Line name="Semester GPA" dataKey="gpa" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--chart-1)', stroke: 'var(--card)', strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
            <Line name="CGPA" dataKey="cgpa" stroke="var(--chart-2)" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 4, fill: 'var(--chart-2)', stroke: 'var(--card)', strokeWidth: 2, strokeDasharray: '0' }} activeDot={{ r: 6 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>GPA by semester</caption>
        <thead><tr><th>Semester</th><th>GPA</th><th>CGPA</th></tr></thead>
        <tbody>
          {data.map(d => (
            <tr key={d.term}><td>{d.term}</td><td>{d.gpa.toFixed(2)}</td><td>{d.cgpa.toFixed(2)}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
