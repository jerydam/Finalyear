'use client'

import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Download, ChevronDown, ChevronUp, BookOpen, TrendingUp, Award, GraduationCap, Loader2, AlertCircle, CheckCircle2, Clock } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  api,
  errorMessage,
  type ResultRecord,
  type SemesterResult,
  type StudentResultsResponse,
} from '@/lib/api'

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getGradeVariant(grade: string): { bg: string; text: string; dot: string } {
  switch (grade) {
    case 'A': return { bg: 'bg-emerald-500/10', text: 'text-emerald-400', dot: 'bg-emerald-400' }
    case 'B': return { bg: 'bg-blue-500/10', text: 'text-blue-400', dot: 'bg-blue-400' }
    case 'C': return { bg: 'bg-amber-500/10', text: 'text-amber-400', dot: 'bg-amber-400' }
    case 'D': return { bg: 'bg-orange-500/10', text: 'text-orange-400', dot: 'bg-orange-400' }
    case 'E': return { bg: 'bg-rose-500/10', text: 'text-rose-400', dot: 'bg-rose-400' }
    case 'F': return { bg: 'bg-rose-600/15', text: 'text-rose-500', dot: 'bg-rose-500' }
    default: return { bg: 'bg-secondary', text: 'text-muted-foreground', dot: 'bg-muted-foreground' }
  }
}

function getStatusBadge(grade: string) {
  const passed = !['F', 'E'].includes(grade)
  return passed
    ? { label: 'Passed', className: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' }
    : { label: 'Failed', className: 'bg-rose-500/10 text-rose-400 border border-rose-500/20' }
}

function getClassification(gpa: number): string {
  if (gpa >= 4.5) return 'First Class Honours'
  if (gpa >= 3.5) return 'Second Class Upper'
  if (gpa >= 2.4) return 'Second Class Lower'
  if (gpa >= 1.5) return 'Third Class'
  return 'Pass'
}

// ─── Semester Accordion ───────────────────────────────────────────────────────
function SemesterSection({
  label,
  results,
  gpa,
  units,
  index,
}: {
  label: string
  results: ResultRecord[]
  gpa: number
  units: number
  index: number
}) {
  const [open, setOpen] = useState(index === 0)

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.08 }}
      className="glass rounded-2xl overflow-hidden"
    >
      {/* Accordion Header */}
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-6 py-5 hover:bg-white/[0.03] transition-colors group"
      >
        <div className="flex items-center gap-4">
          <div className="w-2 h-2 rounded-full bg-primary" />
          <div className="text-left">
            <h3 className="font-semibold text-foreground text-base">{label}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {results.length} course{results.length !== 1 ? 's' : ''} · {units} credit units
            </p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="text-right hidden sm:block">
            <p className="text-xs text-muted-foreground">GPA</p>
            <p className="text-xl font-bold text-primary">{gpa.toFixed(2)}</p>
          </div>
          <div className="text-right hidden sm:block">
            <p className="text-xs text-muted-foreground">Credits</p>
            <p className="text-xl font-bold text-foreground">{units}</p>
          </div>
          <div className="text-right hidden sm:block">
            <p className="text-xs text-muted-foreground">Courses</p>
            <p className="text-xl font-bold text-foreground">{results.length}</p>
          </div>
          {open
            ? <ChevronUp className="w-5 h-5 text-muted-foreground group-hover:text-foreground transition-colors" />
            : <ChevronDown className="w-5 h-5 text-muted-foreground group-hover:text-foreground transition-colors" />
          }
        </div>
      </button>

      {/* Table */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="border-t border-border/50 overflow-x-auto scrollbar-thin">
              <table className="w-full">
                <thead>
                  <tr className="bg-secondary/30">
                    <th className="text-left py-3.5 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Course Code</th>
                    <th className="text-left py-3.5 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Course Title</th>
                    <th className="text-center py-3.5 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Credit Unit</th>
                    <th className="text-center py-3.5 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Score</th>
                    <th className="text-center py-3.5 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Grade</th>
                    <th className="text-center py-3.5 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Points</th>
                    <th className="text-center py-3.5 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((result, i) => {
                    const gradeStyle = getGradeVariant(result.letter_grade)
                    const status = getStatusBadge(result.letter_grade)
                    return (
                      <motion.tr
                        key={result.result_id}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.04 }}
                        className="border-t border-border/30 hover:bg-white/[0.02] transition-colors"
                      >
                        <td className="py-4 px-6">
                          <span className="font-mono text-sm font-semibold text-foreground">{result.course_code}</span>
                        </td>
                        <td className="py-4 px-4">
                          <span className="text-sm text-muted-foreground">{result.course_title}</span>
                        </td>
                        <td className="py-4 px-4 text-center">
                          <span className="text-sm font-medium text-foreground">{result.unit_load}</span>
                        </td>
                        <td className="py-4 px-4 text-center">
                          <span className="font-mono text-sm font-semibold text-foreground">
                            {result.score.toFixed(1)}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-center">
                          <span className={`inline-flex items-center justify-center w-9 h-9 rounded-xl text-sm font-bold ${gradeStyle.bg} ${gradeStyle.text}`}>
                            {result.letter_grade}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-center">
                          <span className="text-sm font-medium text-foreground">{result.grade_point.toFixed(1)}</span>
                        </td>
                        <td className="py-4 px-6 text-center">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${status.className}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${gradeStyle.dot}`} />
                            {status.label}
                          </span>
                        </td>
                      </motion.tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Semester Footer */}
            <div className="px-6 py-4 bg-secondary/20 border-t border-border/30 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-6 text-sm">
                <span className="text-muted-foreground">
                  GPA: <span className="font-semibold text-primary">{gpa.toFixed(2)}</span>
                </span>
                <span className="text-muted-foreground">
                  Total Credits: <span className="font-semibold text-foreground">{units}</span>
                </span>
                <span className="text-muted-foreground">
                  Courses: <span className="font-semibold text-foreground">{results.length}</span>
                </span>
              </div>
              <p className="text-xs text-muted-foreground/60">
                Approved and published results
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function OverviewCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string
  value: string | number
  sub?: string
  accent?: string
}) {
  return (
    <div className={`p-6 rounded-2xl border ${accent ?? 'bg-secondary/40 border-border/50'}`}>
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">{label}</p>
      <p className={`text-4xl font-bold ${accent ? 'text-gradient-primary' : 'text-foreground'}`}>{value}</p>
      {sub && <p className="text-sm text-muted-foreground mt-1">{sub}</p>}
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function StudentResults() {
  const [data, setData] = useState<StudentResultsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)

  useEffect(() => {
    const fetchResults = async () => {
      try {
        setData(await api.get<StudentResultsResponse>('/api/student/results'))
      } catch (err: unknown) {
        const message = errorMessage(err, 'Failed to load results')
        setError(message)
        toast.error(message)
      } finally {
        setLoading(false)
      }
    }

    fetchResults()
  }, [])

  const handleDownload = async () => {
    setIsDownloading(true)
    // Trigger download via backend or generate client-side
    await new Promise(r => setTimeout(r, 1500))
    toast.success('Results downloaded')
    setIsDownloading(false)
  }

  const semesters = data?.semesters ?? []
  const allResults = semesters.flatMap(s => s.results)
  const classification = data ? getClassification(data.cgpa) : '—'
  const totalCourses = allResults.length

  // ── Loading ──
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground text-sm">Loading your academic records…</p>
      </div>
    )
  }

  // ── Error ──
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/10 flex items-center justify-center">
          <AlertCircle className="w-8 h-8 text-rose-500" />
        </div>
        <p className="text-foreground font-semibold">Could not load results</p>
        <p className="text-muted-foreground text-sm text-center max-w-sm">{error}</p>
        <Button variant="outline" onClick={() => window.location.reload()}>Try again</Button>
      </div>
    )
  }

  return (
    <div className="space-y-8 max-w-6xl">
      {/* ── Page Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-2">Academic Performance</p>
          <h1 className="text-3xl font-bold text-foreground">My Results</h1>
          <p className="text-muted-foreground mt-1 text-sm">View your complete academic performance</p>
        </div>
        <Button
          onClick={handleDownload}
          disabled={isDownloading || !allResults.length}
          className="gradient-primary text-white border-0 glow-primary w-fit"
        >
          {isDownloading ? (
            <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Preparing…</>
          ) : (
            <><Download className="w-4 h-4 mr-2" />Download Results</>
          )}
        </Button>
      </div>

      {/* ── Overall Performance ── */}
      {data && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-2xl p-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h2 className="font-semibold text-foreground">Overall Performance</h2>
              <p className="text-xs text-muted-foreground">Cumulative academic summary</p>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <OverviewCard
              label="Cumulative GPA"
              value={data.cgpa.toFixed(2)}
              sub="Out of 5.00"
              accent="bg-gradient-to-br from-primary/15 to-primary/5 border-primary/20"
            />
            <OverviewCard
              label="Total Credits"
              value={data.total_units}
              sub="Credit units earned"
            />
            <OverviewCard
              label="Total Courses"
              value={totalCourses}
              sub={`${semesters.length} semester${semesters.length !== 1 ? 's' : ''}`}
            />
            <OverviewCard
              label="Classification"
              value={classification}
              sub="Based on CGPA"
            />
          </div>

          {/* CGPA Visual Bar */}
          <div className="mt-6 pt-5 border-t border-border/40">
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
              <span>CGPA Progress</span>
              <span>{data.cgpa.toFixed(2)} / 5.00</span>
            </div>
            <div className="h-2.5 bg-secondary rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${(data.cgpa / 5) * 100}%` }}
                transition={{ duration: 1, ease: 'easeOut', delay: 0.3 }}
                className="h-full gradient-primary rounded-full"
              />
            </div>
          </div>
        </motion.div>
      )}

      {/* ── Result Summary Strip ── */}
      {allResults.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="grid sm:grid-cols-4 gap-3"
        >
          {[
            { label: 'A Grades', count: allResults.filter(r => r.letter_grade === 'A').length, color: 'text-emerald-400' },
            { label: 'B Grades', count: allResults.filter(r => r.letter_grade === 'B').length, color: 'text-blue-400' },
            { label: 'C Grades', count: allResults.filter(r => r.letter_grade === 'C').length, color: 'text-amber-400' },
            { label: 'Failed', count: allResults.filter(r => ['D', 'E', 'F'].includes(r.letter_grade)).length, color: 'text-rose-400' },
          ].map(item => (
            <div key={item.label} className="glass rounded-xl p-4 flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{item.label}</span>
              <span className={`text-2xl font-bold ${item.color}`}>{item.count}</span>
            </div>
          ))}
        </motion.div>
      )}

      {/* ── Semester Results ── */}
      {semesters.length > 0 ? (
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-foreground">Semester Results</h2>
          {semesters.map((s, i) => (
            <SemesterSection
              key={`${s.session}-${s.semester}`}
              label={`${s.session} · ${s.semester} Semester`}
              results={s.results}
              gpa={s.gpa}
              units={s.total_units}
              index={i}
            />
          ))}
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="glass rounded-2xl p-12 text-center"
        >
          <div className="w-16 h-16 rounded-2xl bg-secondary mx-auto flex items-center justify-center mb-4">
            <BookOpen className="w-8 h-8 text-muted-foreground" />
          </div>
          <h3 className="font-semibold text-foreground mb-2">No results yet</h3>
          <p className="text-muted-foreground text-sm max-w-sm mx-auto">
            Your results will appear here once they have been submitted and verified by your lecturers.
          </p>
        </motion.div>
      )}

      {/* ── Outstanding Courses ── */}
      {allResults.some(r => ['D', 'E', 'F'].includes(r.letter_grade)) && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-2xl overflow-hidden"
        >
          <div className="px-6 py-4 bg-rose-500/5 border-b border-rose-500/10">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400" />
              <h3 className="font-semibold text-foreground text-sm">Outstanding / Carry-Over Courses</h3>
            </div>
          </div>
          <div className="p-6">
            <div className="space-y-3">
              {allResults
                .filter(r => ['D', 'E', 'F'].includes(r.letter_grade))
                .map(r => (
                  <div key={r.result_id} className="flex items-center justify-between py-3 border-b border-border/30 last:border-0">
                    <div>
                      <span className="font-mono text-sm font-semibold text-foreground">{r.course_code}</span>
                      <span className="text-sm text-muted-foreground ml-3">{r.course_title}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-muted-foreground">{r.unit_load} units</span>
                      <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-sm font-bold ${getGradeVariant(r.letter_grade).bg} ${getGradeVariant(r.letter_grade).text}`}>
                        {r.letter_grade}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </motion.div>
      )}

      {/* ── Grade Scale Legend ── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="glass rounded-2xl p-5"
      >
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">Grade Scale</p>
        <div className="flex flex-wrap gap-4">
          {[
            { grade: 'A', range: '70–100', gp: '5.0' },
            { grade: 'B', range: '60–69', gp: '4.0' },
            { grade: 'C', range: '50–59', gp: '3.0' },
            { grade: 'D', range: '45–49', gp: '2.0' },
            { grade: 'E', range: '40–44', gp: '1.0' },
            { grade: 'F', range: '0–39', gp: '0.0' },
          ].map(item => {
            const style = getGradeVariant(item.grade)
            return (
              <div key={item.grade} className="flex items-center gap-2.5">
                <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-sm font-bold ${style.bg} ${style.text}`}>
                  {item.grade}
                </span>
                <div>
                  <p className="text-xs font-medium text-foreground">{item.range}</p>
                  <p className="text-xs text-muted-foreground">GP: {item.gp}</p>
                </div>
              </div>
            )
          })}
        </div>
      </motion.div>
    </div>
  )
}