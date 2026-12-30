'use client'

import { useEffect, useState } from 'react'
import { BookOpen, ChevronDown, Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { api, errorMessage, type SemesterResult, type StudentResultsResponse } from '@/lib/api'
import { CA_MAX, EXAM_MAX, GRADE_SCALE, classify, formatMark, isPass } from '@/lib/academics'
import { GradeMark } from '@/components/academic/grade-mark'
import { PageError, PageLoading } from '@/components/academic/page-state'

function downloadCsv(semesters: SemesterResult[]) {
  const quote = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`
  const rows = [
    ['Session', 'Semester', 'Course code', 'Course title', 'Units', 'CA', 'Exam', 'Total', 'Grade', 'Grade points'],
    ...semesters.flatMap(s =>
      s.results.map(r => [s.session, s.semester, r.course_code, r.course_title, r.unit_load, r.ca_score ?? '', r.exam_score ?? '', r.score, r.letter_grade, r.grade_point])
    ),
  ]
  const url = URL.createObjectURL(new Blob([rows.map(r => r.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'my-results.csv'
  link.click()
  URL.revokeObjectURL(url)
}

function SemesterSection({ semester, defaultOpen }: { semester: SemesterResult; defaultOpen: boolean }) {
  return (
    <details open={defaultOpen} className="panel group rounded-xl">
      <summary className="flex cursor-pointer list-none items-center gap-4 rounded-xl px-5 py-4 hover:bg-surface-hover sm:px-6 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{semester.session}, {semester.semester} Semester</h2>
          <p className="text-sm text-muted-foreground">{semester.results.length} courses, {semester.total_units} units</p>
        </div>
        <p className="text-right">
          <span className="block text-xs text-muted-foreground">GPA</span>
          <span className="display text-2xl font-bold tabular-nums">{semester.gpa.toFixed(2)}</span>
        </p>
        <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="overflow-x-auto border-t scrollbar-thin">
        <table className="w-full text-sm">
          <thead className="bg-secondary/60 text-left">
            <tr>
              <th className="px-5 py-3 font-semibold sm:px-6">Course</th>
              <th className="px-3 py-3 text-right font-semibold">Units</th>
              <th className="px-3 py-3 text-right font-semibold">CA <span className="font-normal text-muted-foreground">/{CA_MAX}</span></th>
              <th className="px-3 py-3 text-right font-semibold">Exam <span className="font-normal text-muted-foreground">/{EXAM_MAX}</span></th>
              <th className="px-3 py-3 text-right font-semibold">Total</th>
              <th className="px-3 py-3 text-center font-semibold">Grade</th>
              <th className="px-3 py-3 text-right font-semibold">Points</th>
              <th className="px-5 py-3 font-semibold sm:px-6">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {semester.results.map(r => (
              <tr key={r.result_id}>
                <td className="px-5 py-3 sm:px-6">
                  <span className="block font-semibold">{r.course_code}</span>
                  <span className="text-muted-foreground">{r.course_title}</span>
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{r.unit_load}</td>
                <td className="px-3 py-3 text-right tabular-nums">{formatMark(r.ca_score)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{formatMark(r.exam_score)}</td>
                <td className="px-3 py-3 text-right font-semibold tabular-nums">{r.score.toFixed(1)}</td>
                <td className="px-3 py-3 text-center"><GradeMark grade={r.letter_grade} /></td>
                <td className="px-3 py-3 text-right tabular-nums">{r.grade_point * r.unit_load}</td>
                <td className="px-5 py-3 sm:px-6">
                  {isPass(r.letter_grade) ? 'Passed' : <strong className="text-destructive">Failed</strong>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

export default function StudentResults() {
  const [data, setData] = useState<StudentResultsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.get<StudentResultsResponse>('/api/student/results').then(setData).catch((err: unknown) => {
      const message = errorMessage(err, 'Failed to load results')
      setError(message)
      toast.error(message)
    })
  }, [])

  if (error) return <PageError title="Could not load your results" detail={error} />
  if (!data) return <PageLoading label="Loading your results…" />

  const results = data.semesters.flatMap(s => s.results)
  const failed = results.filter(r => !isPass(r.letter_grade))
  const newestFirst = [...data.semesters].reverse()

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold">My results</h1>
          <p className="mt-1 text-muted-foreground">Every approved and published grade, newest first.</p>
        </div>
        <Button onClick={() => downloadCsv(data.semesters)} disabled={results.length === 0}>
          <Download /> Download as CSV
        </Button>
      </div>

      {results.length === 0 ? (
        <div className="panel rounded-xl p-12 text-center">
          <BookOpen className="mx-auto mb-4 size-8 text-muted-foreground" />
          <p className="font-semibold">No results yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Results appear here once your lecturers submit them and an administrator approves them.
          </p>
        </div>
      ) : (
        <>
          <dl className="panel grid grid-cols-2 gap-y-5 rounded-xl p-6 lg:grid-cols-4">
            {[
              ['CGPA', data.cgpa.toFixed(2)],
              ['Class of degree', classify(data.cgpa).label],
              ['Units taken', data.total_units],
              ['Courses passed', `${results.length - failed.length} of ${results.length}`],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="display mt-1 text-xl font-bold sm:text-2xl">{value}</dd>
              </div>
            ))}
          </dl>

          {failed.length > 0 && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-6 py-4">
              <h2 className="font-bold text-destructive">Outstanding courses</h2>
              <ul className="mt-2 space-y-1 text-sm">
                {failed.map(r => (
                  <li key={r.result_id}><strong>{r.course_code}</strong> {r.course_title}, {r.unit_load} units, scored {r.score.toFixed(0)}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-4">
            {newestFirst.map((s, i) => (
              <SemesterSection key={`${s.session}-${s.semester}`} semester={s} defaultOpen={i === 0} />
            ))}
          </div>

          <section className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
            <h2 className="text-base font-bold">Grade scale</h2>
            {GRADE_SCALE.map(g => (
              <span key={g.grade} className="flex items-center gap-2">
                <GradeMark grade={g.grade} />
                <span>{g.range}<span className="block text-xs text-muted-foreground">{g.points} points</span></span>
              </span>
            ))}
          </section>
        </>
      )}
    </div>
  )
}
