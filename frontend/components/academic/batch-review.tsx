'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { GradeMark } from '@/components/academic/grade-mark'
import { StatusPill } from '@/components/status-pill'
import { CA_MAX, EXAM_MAX, formatMark, isPass } from '@/lib/academics'
import { api, errorMessage, type CourseRosterEntry, type PendingResultGroup } from '@/lib/api'

/** Every mark in one submitted batch, for an admin to check before deciding. */
export function BatchReview({ group }: { group: PendingResultGroup }) {
  const [students, setStudents] = useState<CourseRosterEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { course_id, session, semester } = group

  useEffect(() => {
    api.get<CourseRosterEntry[]>(`/api/lecturer/courses/${course_id}/students`, { params: { session, semester } })
      .then(setStudents)
      .catch((err: unknown) => setError(errorMessage(err, 'Could not load the marks')))
  }, [course_id, session, semester])

  if (error) return <p role="alert" className="border-t pt-5 text-sm">{error}</p>
  if (!students) {
    return (
      <p className="flex items-center gap-2 border-t pt-5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading marks…
      </p>
    )
  }

  const scores = students.flatMap(s => (s.score === null ? [] : [s.score]))
  const passed = students.filter(s => s.letter_grade !== null && isPass(s.letter_grade)).length
  const ungraded = students.length - scores.length

  return (
    <div className="border-t pt-5">
      <dl className="flex flex-wrap gap-x-10 gap-y-3 text-sm">
        {[
          ['Average', scores.length ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : '—'],
          ['Highest', scores.length ? Math.max(...scores) : '—'],
          ['Lowest', scores.length ? Math.min(...scores) : '—'],
          ['Passed', `${passed} of ${scores.length}`],
          ...(ungraded > 0 ? [['Registered, no mark', ungraded]] : []),
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="display text-lg font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 max-h-[32rem] overflow-auto rounded-lg border scrollbar-thin">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-secondary text-left">
            <tr>
              <th className="px-4 py-3 font-semibold">Matric no.</th>
              <th className="px-4 py-3 font-semibold">Student</th>
              <th className="px-4 py-3 text-right font-semibold">CA /{CA_MAX}</th>
              <th className="px-4 py-3 text-right font-semibold">Exam /{EXAM_MAX}</th>
              <th className="px-4 py-3 text-right font-semibold">Total</th>
              <th className="px-4 py-3 text-center font-semibold">Grade</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {students.map(s => (
              <tr key={s.student_id}>
                <td className="px-4 py-2.5 tabular-nums">{s.matric_no ?? '—'}</td>
                <td className="px-4 py-2.5">
                  <span className="mr-2">{s.full_name}</span>
                  {!s.is_registered && <StatusPill tone="wait">Not registered</StatusPill>}
                  {s.approval_status === 'PUBLISHED' && <StatusPill tone="good">Already published</StatusPill>}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{formatMark(s.ca_score)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{formatMark(s.exam_score)}</td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{formatMark(s.score)}</td>
                <td className="px-4 py-2.5 text-center">{s.letter_grade ? <GradeMark grade={s.letter_grade} /> : 'No mark'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
