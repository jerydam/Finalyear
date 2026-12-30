'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, BookOpen, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import { api, errorMessage, type ResultRecord, type SemesterResult, type StudentResultsResponse } from '@/lib/api'
import { GRADE_SCALE, classify, gpaTrend, isPass, nextClass, qualityPoints } from '@/lib/academics'
import { ClassLadder } from '@/components/academic/class-ladder'
import { ClassPlanner } from '@/components/academic/class-planner'
import { GpaChart } from '@/components/academic/gpa-chart'
import { GradeMark } from '@/components/academic/grade-mark'
import { GearArt } from '@/components/gear-art'
import { PageError, PageLoading } from '@/components/academic/page-state'

/** Plain-language observations, each computed from the published record. */
function insights(semesters: SemesterResult[], results: ResultRecord[]): { title: string; detail: string }[] {
  const notes: { title: string; detail: string }[] = []
  const latest = semesters[semesters.length - 1]
  const previous = semesters[semesters.length - 2]

  if (previous) {
    const change = latest.gpa - previous.gpa
    notes.push({
      title: Math.abs(change) < 0.005 ? 'Your GPA held steady' : `Your GPA ${change > 0 ? 'rose' : 'fell'} by ${Math.abs(change).toFixed(2)}`,
      detail: `${previous.gpa.toFixed(2)} to ${latest.gpa.toFixed(2)} since the previous semester.`,
    })
  }

  const best = results.reduce((a, b) => (b.score > a.score ? b : a))
  notes.push({ title: `${best.course_code} is your best score`, detail: `${best.course_title}, ${best.score.toFixed(0)} marks.` })

  const failed = results.filter(r => !isPass(r.letter_grade))
  notes.push(
    failed.length > 0
      ? {
          title: `${failed.length} course${failed.length > 1 ? 's' : ''} graded F`,
          detail: `${failed.map(r => r.course_code).join(', ')}. Confirm with your department whether to retake.`,
        }
      : { title: 'No failed courses', detail: `All ${results.length} courses earned grade points.` }
  )
  return notes
}

export default function StudentDashboard() {
  const [data, setData] = useState<StudentResultsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [userName, setUserName] = useState('')

  useEffect(() => {
    const fetchData = async () => {
      try {
        const { data: { session } } = await createClient().auth.getSession()
        setUserName(session?.user.user_metadata?.full_name || session?.user.email || 'Student')
        setData(await api.get<StudentResultsResponse>('/api/student/results'))
      } catch (err: unknown) {
        const message = errorMessage(err, 'Failed to load dashboard')
        setError(message)
        toast.error(message)
      }
    }
    fetchData()
  }, [])

  if (error) return <PageError title="Could not load your dashboard" detail={error} />
  if (!data) return <PageLoading label="Loading your dashboard…" />

  const results = data.semesters.flatMap(s => s.results)

  if (results.length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-extrabold">Hello, {userName}</h1>
        <div className="panel rounded-xl p-10 text-center">
          <BookOpen className="mx-auto mb-4 size-8 text-muted-foreground" />
          <p className="font-semibold">No published results yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Register your courses so grades can be matched to you once they are approved.
          </p>
          <Button asChild className="mt-5"><Link href="/student/register-courses">Register courses</Link></Button>
        </div>
      </div>
    )
  }

  // The API returns semesters oldest first.
  const latest = data.semesters[data.semesters.length - 1]
  const standing = classify(data.cgpa)
  const next = nextClass(data.cgpa)
  const maxCount = Math.max(...GRADE_SCALE.map(g => results.filter(r => r.letter_grade === g.grade).length))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold">Hello, {userName}</h1>
          <p className="mt-1 text-muted-foreground">Results published up to {latest.session}, {latest.semester} Semester.</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/student/transcript"><ShieldCheck /> Get verified transcript</Link>
        </Button>
      </div>

      <section className="relative isolate grid gap-8 overflow-hidden rounded-2xl border border-gold/50 bg-sidebar p-6 text-sidebar-foreground sm:p-10 lg:grid-cols-[auto_1fr] lg:items-center lg:gap-14">
        <GearArt className="pointer-events-none absolute -right-24 -top-32 -z-10 size-[30rem] text-sidebar-ring/10 lg:text-sidebar-ring/20" />
        <div>
          <p className="text-sm text-sidebar-foreground/80">Cumulative GPA</p>
          <p className="display text-7xl font-black leading-none tabular-nums">{data.cgpa.toFixed(2)}</p>
          <p className="mt-3 text-sm text-sidebar-foreground/80">{data.total_units} units across {results.length} courses</p>
        </div>
        <div>
          <p className="mb-5 text-lg">
            <strong>{standing.label}.</strong>{' '}
            <span className="text-sidebar-foreground/80">
              {next ? `${(next.min - data.cgpa).toFixed(2)} points below ${next.label}.` : 'The highest class of degree.'}
            </span>
          </p>
          <ClassLadder cgpa={data.cgpa} />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <section className="panel min-w-0 rounded-xl p-6">
          <h2 className="mb-4 text-lg font-bold">GPA by semester</h2>
          <GpaChart data={gpaTrend(data.semesters)} />
          <ul className="mt-6 grid gap-4 border-t pt-5 sm:grid-cols-3">
            {insights(data.semesters, results).map(note => (
              <li key={note.title}>
                <p className="text-sm font-semibold">{note.title}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{note.detail}</p>
              </li>
            ))}
          </ul>
        </section>
        <ClassPlanner points={qualityPoints(results)} units={data.total_units} cgpa={data.cgpa} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <section className="panel min-w-0 rounded-xl">
          <div className="flex items-center justify-between gap-4 px-6 py-5">
            <h2 className="text-lg font-bold">Latest semester</h2>
            <Link href="/student/results" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
              All results <ArrowRight className="size-4" />
            </Link>
          </div>
          <ul className="divide-y border-t">
            {latest.results.map(r => (
              <li key={r.result_id} className="flex items-center gap-4 px-6 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{r.course_code}</p>
                  <p className="truncate text-sm text-muted-foreground">{r.course_title}</p>
                </div>
                <span className="hidden text-sm text-muted-foreground sm:block">{r.unit_load} units</span>
                <span className="w-10 text-right font-semibold tabular-nums">{r.score.toFixed(0)}</span>
                <GradeMark grade={r.letter_grade} />
              </li>
            ))}
          </ul>
        </section>

        <section className="panel rounded-xl p-6">
          <h2 className="mb-5 text-lg font-bold">Grades so far</h2>
          <ul className="space-y-3">
            {GRADE_SCALE.map(({ grade }) => {
              const count = results.filter(r => r.letter_grade === grade).length
              return (
                <li key={grade} className="flex items-center gap-3 text-sm">
                  <span className="w-4 font-semibold">{grade}</span>
                  <div className="h-3 flex-1">
                    <div className="h-full rounded-r bg-chart-1" style={{ width: `${(count / maxCount) * 100}%` }} />
                  </div>
                  <span className="w-5 text-right tabular-nums">{count}</span>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </div>
  )
}
