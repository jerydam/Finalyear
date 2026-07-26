'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Download, Shield, FileCheck, Loader2, Copy, CheckCircle2, AlertCircle, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import {
  api,
  errorMessage,
  type StudentResultsResponse,
  type TranscriptAnchor,
} from '@/lib/api'

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getGradeStyle(grade: string): string {
  switch (grade) {
    case 'A': return 'bg-emerald-500/10 text-emerald-400'
    case 'B': return 'bg-blue-500/10 text-blue-400'
    case 'C': return 'bg-amber-500/10 text-amber-400'
    case 'D': return 'bg-orange-500/10 text-orange-400'
    default: return 'bg-rose-500/10 text-rose-400'
  }
}

function getClassification(gpa: number): string {
  if (gpa >= 4.5) return 'First Class Honours'
  if (gpa >= 3.5) return 'Second Class Upper Division'
  if (gpa >= 2.4) return 'Second Class Lower Division'
  if (gpa >= 1.5) return 'Third Class Honours'
  return 'Pass'
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function TranscriptPage() {
  const [data, setData] = useState<StudentResultsResponse | null>(null)
  const [userMeta, setUserMeta] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [anchor, setAnchor] = useState<TranscriptAnchor | null>(null)
  const [isIssuing, setIsIssuing] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const fetchData = async () => {
      try {
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()

        // Save user metadata for display
        const meta = session?.user.user_metadata ?? {}
        setUserMeta({
          full_name: meta.full_name || session?.user.email || 'Student',
          matric_number: meta.matric_number || meta.matric_no || '—',
          program: meta.program || 'B.Sc. Computer Science',
          faculty: meta.faculty || '—',
          email: session?.user.email || '—',
        })

        setData(await api.get<StudentResultsResponse>('/api/student/results'))
      } catch (err: unknown) {
        const message = errorMessage(err, 'Failed to load transcript')
        setError(message)
        toast.error(message)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [])

  // Renders via the browser's print dialog, which offers "Save as PDF" on
  // every major platform. Real output from the real record — no server-side
  // PDF pipeline needed, and print styles in globals.css strip the chrome.
  const handleDownload = () => {
    if (!data) return
    window.print()
  }

  const handleIssueCode = async () => {
    setIsIssuing(true)
    try {
      const issued = await api.post<TranscriptAnchor>('/api/student/transcript/anchor')
      setAnchor(issued)
      toast.success(
        issued.already_issued
          ? 'Your results are unchanged — this is your existing code.'
          : 'Verification code issued.'
      )
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Could not issue verification code'))
    } finally {
      setIsIssuing(false)
    }
  }

  const copyDigest = () => {
    if (!anchor) return
    navigator.clipboard.writeText(anchor.digest)
    setCopied(true)
    toast.success('Verification code copied')
    setTimeout(() => setCopied(false), 2000)
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground text-sm">Generating transcript…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/10 flex items-center justify-center">
          <AlertCircle className="w-8 h-8 text-rose-500" />
        </div>
        <p className="text-foreground font-semibold">Could not load transcript</p>
        <p className="text-muted-foreground text-sm">{error}</p>
      </div>
    )
  }

  const semesters = data?.semesters ?? []
  const allResults = semesters.flatMap(s => s.results)
  const classification = data ? getClassification(data.cgpa) : '—'
  const totalCourses = allResults.length

  return (
    <div className="space-y-8 max-w-4xl">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-2">Official Document</p>
          <h1 className="text-3xl font-bold text-foreground">Academic Transcript</h1>
          <p className="text-muted-foreground mt-1 text-sm">Your complete academic record</p>
        </div>
        <Button
          onClick={handleDownload}
          disabled={!data}
          className="gradient-primary text-white border-0 glow-primary w-fit print:hidden"
        >
          <Download className="w-4 h-4 mr-2" />
          Download PDF
        </Button>
      </div>

      {/* ── Verification Card ── */}
      {data && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-2xl p-5 border border-emerald-500/10"
        >
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1.5">
                <h3 className="font-semibold text-foreground text-sm">Verification Code</h3>
                {anchor && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
              </div>
              <p className="text-xs text-muted-foreground mb-3">
                Issue a code that lets an employer confirm these results at{' '}
                <span className="font-mono text-foreground">/verify</span> without needing an
                account. It&apos;s a fingerprint of your approved results — if any grade changed,
                the code would no longer match.
              </p>

              {anchor ? (
                <>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 bg-secondary rounded-lg text-xs font-mono text-muted-foreground truncate">
                      {anchor.digest}
                    </code>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={copyDigest}
                      className="shrink-0 print:hidden"
                    >
                      {copied
                        ? <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        : <Copy className="w-4 h-4" />}
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-2">
                    Issued {new Date(anchor.issued_at).toLocaleString()} · covers{' '}
                    {anchor.record_count} course{anchor.record_count !== 1 ? 's' : ''} · CGPA{' '}
                    {anchor.cgpa.toFixed(2)}.{' '}
                    {anchor.chain_tx_hash
                      ? `Also anchored on ${anchor.chain_network ?? 'the blockchain'}, so it can be verified independently of this institution.`
                      : 'Stored in the institution’s tamper-evident record.'}
                  </p>
                  {anchor.chain_tx_hash && (
                    <p className="font-mono text-[11px] text-muted-foreground/70 mt-1 break-all">
                      tx {anchor.chain_tx_hash}
                    </p>
                  )}
                </>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleIssueCode}
                  disabled={isIssuing}
                  className="print:hidden"
                >
                  {isIssuing
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Issuing…</>
                    : <><Shield className="w-4 h-4 mr-2" />Issue verification code</>}
                </Button>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* ── Student Info ── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="glass rounded-2xl p-6"
      >
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
            <FileCheck className="w-5 h-5 text-primary" />
          </div>
          <h2 className="font-semibold text-foreground">Student Information</h2>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            { label: 'Full Name', value: userMeta.full_name },
            { label: 'Matriculation Number', value: userMeta.matric_number, mono: true },
            { label: 'Program', value: userMeta.program },
            { label: 'Faculty', value: userMeta.faculty },
            { label: 'Email', value: userMeta.email, mono: true },
            { label: 'Total Courses', value: `${totalCourses} courses` },
          ].map(item => (
            <div key={item.label}>
              <p className="text-xs text-muted-foreground mb-1 uppercase tracking-wider">{item.label}</p>
              <p className={`font-medium text-foreground text-sm ${item.mono ? 'font-mono' : ''}`}>
                {item.value || '—'}
              </p>
            </div>
          ))}
        </div>
      </motion.div>

      {/* ── Academic Summary ── */}
      {data && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="glass rounded-2xl p-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-primary" />
            </div>
            <h2 className="font-semibold text-foreground">Academic Summary</h2>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl bg-gradient-to-br from-primary/15 to-primary/5 border border-primary/20">
              <p className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Cumulative GPA</p>
              <p className="text-5xl font-bold text-gradient-primary">{data.cgpa.toFixed(2)}</p>
              <p className="text-xs text-muted-foreground mt-1">Out of 5.00</p>
            </div>
            <div className="p-5 rounded-2xl bg-secondary/50">
              <p className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Total Credit Units</p>
              <p className="text-5xl font-bold text-foreground">{data.total_units}</p>
              <p className="text-xs text-muted-foreground mt-1">Credit hours earned</p>
            </div>
            <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
              <p className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Classification</p>
              <p className="text-xl font-bold text-emerald-400 leading-tight">{classification}</p>
              <p className="text-xs text-muted-foreground mt-1">Honours degree</p>
            </div>
          </div>
        </motion.div>
      )}

      {/* ── Full Academic Records ── */}
      {semesters.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="glass rounded-2xl overflow-hidden"
        >
          <div className="px-6 py-4 bg-secondary/30 border-b border-border/50">
            <h2 className="font-semibold text-foreground">Academic Records</h2>
            <p className="text-xs text-muted-foreground mt-0.5">All verified course results, by semester</p>
          </div>

          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full">
              <thead>
                <tr className="bg-secondary/20">
                  <th className="text-left py-3.5 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Course Code</th>
                  <th className="text-left py-3.5 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Course Title</th>
                  <th className="text-center py-3.5 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Units</th>
                  <th className="text-center py-3.5 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Score</th>
                  <th className="text-center py-3.5 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Grade</th>
                  <th className="text-center py-3.5 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Points</th>
                </tr>
              </thead>
              {semesters.map(s => (
                <tbody key={`${s.session}-${s.semester}`}>
                  <tr className="bg-secondary/10">
                    <td colSpan={6} className="py-2.5 px-6 text-xs font-semibold text-primary uppercase tracking-wider">
                      {s.session} · {s.semester} Semester
                    </td>
                  </tr>
                  {s.results.map((result, i) => (
                    <motion.tr
                      key={result.result_id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.03 }}
                      className="border-t border-border/30 hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-4 px-6">
                        <span className="font-mono text-sm font-semibold text-foreground">{result.course_code}</span>
                      </td>
                      <td className="py-4 px-4 text-sm text-muted-foreground">{result.course_title}</td>
                      <td className="py-4 px-4 text-center text-sm text-foreground">{result.unit_load}</td>
                      <td className="py-4 px-4 text-center">
                        <span className="font-mono text-sm font-semibold text-foreground">{result.score.toFixed(1)}</span>
                      </td>
                      <td className="py-4 px-4 text-center">
                        <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-sm font-bold ${getGradeStyle(result.letter_grade)}`}>
                          {result.letter_grade}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-center text-sm font-medium text-foreground">
                        {result.grade_point.toFixed(1)}
                      </td>
                    </motion.tr>
                  ))}
                  <tr className="border-t border-border/50 bg-secondary/20">
                    <td colSpan={2} className="py-3 px-6 text-xs font-semibold text-foreground">Semester Total</td>
                    <td className="py-3 px-4 text-center text-xs font-semibold text-foreground">{s.total_units}</td>
                    <td className="py-3 px-4 text-center text-xs text-muted-foreground">—</td>
                    <td className="py-3 px-4 text-center text-xs text-muted-foreground">—</td>
                    <td className="py-3 px-6 text-center text-xs font-bold text-primary">{s.gpa.toFixed(2)}</td>
                  </tr>
                </tbody>
              ))}
              <tfoot>
                <tr className="border-t border-border/50 bg-secondary/30">
                  <td colSpan={2} className="py-4 px-6 text-sm font-semibold text-foreground">Cumulative Total</td>
                  <td className="py-4 px-4 text-center text-sm font-semibold text-foreground">{data?.total_units}</td>
                  <td className="py-4 px-4 text-center text-sm text-muted-foreground">—</td>
                  <td className="py-4 px-4 text-center text-sm text-muted-foreground">—</td>
                  <td className="py-4 px-6 text-center text-sm font-bold text-primary">{data?.cgpa.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </motion.div>
      )}

      {/* ── Empty State ── */}
      {data && semesters.length === 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="glass rounded-2xl p-12 text-center"
        >
          <div className="w-14 h-14 rounded-2xl bg-secondary mx-auto flex items-center justify-center mb-4">
            <FileCheck className="w-7 h-7 text-muted-foreground" />
          </div>
          <h3 className="font-semibold text-foreground mb-2">No records available</h3>
          <p className="text-muted-foreground text-sm max-w-sm mx-auto">
            Your transcript will be available once results have been submitted and verified.
          </p>
        </motion.div>
      )}
    </div>
  )
}