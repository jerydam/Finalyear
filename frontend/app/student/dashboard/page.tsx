'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { TrendingUp, BookOpen, Award, Target, Loader2, AlertCircle, ArrowRight, CheckCircle2, Clock } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { api, errorMessage, type StudentResultsResponse } from '@/lib/api'
import Link from 'next/link'

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getGradeColor(grade: string): string {
  switch (grade) {
    case 'A': return 'bg-emerald-500/10 text-emerald-400'
    case 'B': return 'bg-blue-500/10 text-blue-400'
    case 'C': return 'bg-amber-500/10 text-amber-400'
    case 'D': return 'bg-orange-500/10 text-orange-400'
    default: return 'bg-rose-500/10 text-rose-400'
  }
}

function getClassification(gpa: number): { label: string; color: string } {
  if (gpa >= 4.5) return { label: 'First Class', color: 'text-emerald-400' }
  if (gpa >= 3.5) return { label: '2nd Class Upper', color: 'text-blue-400' }
  if (gpa >= 2.4) return { label: '2nd Class Lower', color: 'text-amber-400' }
  if (gpa >= 1.5) return { label: 'Third Class', color: 'text-orange-400' }
  return { label: 'Pass', color: 'text-muted-foreground' }
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({
  title,
  value,
  sub,
  icon: Icon,
  accent,
}: {
  title: string
  value: string | number
  sub?: string
  icon: React.ElementType
  accent: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass rounded-2xl p-6"
    >
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center mb-4 ${accent}`}>
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-sm text-muted-foreground mb-1">{title}</p>
      <p className="text-3xl font-bold text-foreground">{value}</p>
      {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
    </motion.div>
  )
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────
export default function StudentDashboard() {
  const [data, setData] = useState<StudentResultsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [userName, setUserName] = useState<string>('')

  useEffect(() => {
    const fetchData = async () => {
      try {
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()
        setUserName(session?.user.user_metadata?.full_name || session?.user.email || 'Student')

        setData(await api.get<StudentResultsResponse>('/api/student/results'))
      } catch (err: unknown) {
        const message = errorMessage(err, 'Failed to load dashboard')
        setError(message)
        toast.error(message)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [])

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground text-sm">Loading your dashboard…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/10 flex items-center justify-center">
          <AlertCircle className="w-8 h-8 text-rose-500" />
        </div>
        <p className="text-foreground font-semibold">Failed to load dashboard</p>
        <p className="text-muted-foreground text-sm">{error}</p>
      </div>
    )
  }

  const allResults = data?.semesters.flatMap(s => s.results) ?? []
  const classification = data ? getClassification(data.cgpa) : { label: '—', color: 'text-muted-foreground' }
  const recentResults = allResults.slice(0, 5)
  const passedCount = allResults.filter(r => !['D', 'E', 'F'].includes(r.letter_grade)).length

  return (
    <div className="space-y-8 max-w-5xl">
      {/* ── Header ── */}
      <div>
        <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-1">Welcome back</p>
        <h1 className="text-3xl font-bold text-foreground">{userName.split(' ')[0]}'s Dashboard</h1>
        <p className="text-muted-foreground mt-1 text-sm">Your academic overview at a glance</p>
      </div>

      {/* ── Stats Grid ── */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Cumulative GPA"
          value={data?.cgpa.toFixed(2) ?? '—'}
          sub="Out of 5.00"
          icon={TrendingUp}
          accent="bg-primary/10 text-primary"
        />
        <StatCard
          title="Total Units"
          value={data?.total_units ?? '—'}
          sub="Credit hours earned"
          icon={BookOpen}
          accent="bg-blue-500/10 text-blue-400"
        />
        <StatCard
          title="Courses Passed"
          value={passedCount}
          sub={`of ${allResults.length} total`}
          icon={CheckCircle2}
          accent="bg-emerald-500/10 text-emerald-400"
        />
        <StatCard
          title="Classification"
          value={classification.label}
          sub="Based on CGPA"
          icon={Award}
          accent="bg-amber-500/10 text-amber-400"
        />
      </div>

      {/* ── Recent Results ── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="glass rounded-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-border/50">
          <div>
            <h2 className="font-semibold text-foreground">Recent Results</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Your latest course grades</p>
          </div>
          <Link
            href="/student/results"
            className="flex items-center gap-1.5 text-sm text-primary hover:underline"
          >
            View all
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {recentResults.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-secondary/30">
                  <th className="text-left py-3 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Course</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Title</th>
                  <th className="text-center py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Units</th>
                  <th className="text-center py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Score</th>
                  <th className="text-center py-3 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Grade</th>
                </tr>
              </thead>
              <tbody>
                {recentResults.map((result, i) => (
                  <motion.tr
                    key={result.result_id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.3 + i * 0.06 }}
                    className="border-t border-border/30 hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-4 px-6">
                      <span className="font-mono text-sm font-semibold text-foreground">{result.course_code}</span>
                    </td>
                    <td className="py-4 px-4 text-sm text-muted-foreground max-w-xs truncate">{result.course_title}</td>
                    <td className="py-4 px-4 text-center text-sm text-foreground">{result.unit_load}</td>
                    <td className="py-4 px-4 text-center">
                      <span className="font-mono text-sm font-semibold text-foreground">{result.score.toFixed(1)}</span>
                    </td>
                    <td className="py-4 px-6 text-center">
                      <span className={`inline-flex items-center justify-center w-9 h-9 rounded-xl text-sm font-bold ${getGradeColor(result.letter_grade)}`}>
                        {result.letter_grade}
                      </span>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center">
            <Clock className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground text-sm">No results available yet</p>
          </div>
        )}
      </motion.div>

      {/* ── CGPA Progress ── */}
      {data && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="glass rounded-2xl p-6"
        >
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-semibold text-foreground">Grade Distribution</h2>
            <span className={`text-sm font-semibold ${classification.color}`}>{classification.label}</span>
          </div>

          <div className="space-y-3">
            {['A', 'B', 'C', 'D', 'E', 'F'].map(grade => {
              const count = allResults.filter(r => r.letter_grade === grade).length
              const pct = allResults.length > 0 ? (count / allResults.length) * 100 : 0
              const style = getGradeColor(grade)
              return (
                <div key={grade} className="flex items-center gap-3">
                  <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-bold shrink-0 ${style}`}>{grade}</span>
                  <div className="flex-1 h-2 bg-secondary rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.7, delay: 0.4 }}
                      className="h-full gradient-primary rounded-full"
                    />
                  </div>
                  <span className="text-xs text-muted-foreground w-8 text-right">{count}</span>
                </div>
              )
            })}
          </div>
        </motion.div>
      )}
    </div>
  )
}