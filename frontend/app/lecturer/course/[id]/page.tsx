'use client'

import { useState, useEffect, useCallback } from 'react'
import { use } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { ArrowLeft, Save, Loader2, AlertCircle, CheckCircle2, Users, Search, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  api,
  errorMessage,
  type BatchUploadResponse,
  type CourseRecord,
  type CourseRosterEntry,
  type GradeEntryResponse,
} from '@/lib/api'
import { cn } from '@/lib/utils'

// ─── Helpers ──────────────────────────────────────────────────────────────────
function computeLetterGrade(score: number | null): string {
  if (score === null) return '—'
  if (score >= 70) return 'A'
  if (score >= 60) return 'B'
  if (score >= 50) return 'C'
  if (score >= 45) return 'D'
  if (score >= 40) return 'E'
  return 'F'
}

function getGradeStyle(grade: string): string {
  switch (grade) {
    case 'A': return 'bg-emerald-500/10 text-emerald-400'
    case 'B': return 'bg-blue-500/10 text-blue-400'
    case 'C': return 'bg-amber-500/10 text-amber-400'
    case 'D': return 'bg-orange-500/10 text-orange-400'
    case 'E': return 'bg-rose-400/10 text-rose-400'
    case 'F': return 'bg-rose-600/10 text-rose-500'
    default: return 'bg-secondary text-muted-foreground'
  }
}

// ─── Main Component ───────────────────────────────────────────────────────────
interface PageProps {
  params: Promise<{ id: string }>
}

export default function GradingTerminal({ params }: PageProps) {
  const resolvedParams = use(params)
  const courseId = resolvedParams.id

  const [course, setCourse] = useState<CourseRecord | null>(null)
  const [students, setStudents] = useState<CourseRosterEntry[]>([])
  const [scores, setScores] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [isLoadingRoster, setIsLoadingRoster] = useState(false)
  const [rosterLoaded, setRosterLoaded] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [focusedRow, setFocusedRow] = useState<string | null>(null)
  const [isUploadingFile, setIsUploadingFile] = useState(false)

  // Session/semester scope the whole page: a course is graded per term, so the
  // roster, every save, and the bulk upload all key off the same selection.
  const [termSession, setTermSession] = useState('')
  const [termSemester, setTermSemester] = useState<'First' | 'Second'>('First')

  const hasChanges = Object.entries(scores).some(([studentId, value]) => {
    const original = students.find(s => s.student_id === studentId)?.score
    return value !== '' && parseInt(value) !== original
  })

  // ── Course metadata (term-independent) ──
  useEffect(() => {
    const fetchCourse = async () => {
      try {
        const allCourses = await api.get<CourseRecord[]>('/api/lecturer/courses')
        setCourse(allCourses.find(c => c.course_id === courseId) ?? null)
      } catch (err: unknown) {
        toast.error(errorMessage(err, 'Failed to load course data'))
      } finally {
        setLoading(false)
      }
    }

    fetchCourse()
  }, [courseId])

  // ── Roster for the selected term ──
  const loadRoster = useCallback(async () => {
    if (!termSession.trim()) {
      toast.error('Enter a session (e.g. 2023/2024) first')
      return
    }

    setIsLoadingRoster(true)
    try {
      const roster = await api.get<CourseRosterEntry[]>(
        `/api/lecturer/courses/${courseId}/students`,
        { params: { session: termSession.trim(), semester: termSemester } }
      )
      setStudents(roster)
      setScores(
        Object.fromEntries(roster.map(s => [s.student_id, s.score === null ? '' : String(s.score)]))
      )
      setRosterLoaded(true)
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to load roster'))
    } finally {
      setIsLoadingRoster(false)
    }
  }, [courseId, termSession, termSemester])

  const handleScoreChange = (studentId: string, value: string) => {
    if (value !== '' && !/^\d+$/.test(value)) return
    const num = parseInt(value)
    if (!isNaN(num) && (num < 0 || num > 100)) return
    setScores(prev => ({ ...prev, [studentId]: value }))
  }

  const saveOne = async (studentId: string) => {
    const scoreStr = scores[studentId]
    if (!scoreStr) throw new Error('No score entered')

    const score = parseInt(scoreStr)
    if (isNaN(score) || score < 0 || score > 100) throw new Error('Score must be 0–100')

    await api.put<GradeEntryResponse>('/api/lecturer/results/entry', {
      student_id: studentId,
      course_id: courseId,
      session: termSession.trim(),
      semester: termSemester,
      score,
    })
  }

  const handleSave = async (studentId: string) => {
    setIsSaving(true)
    try {
      await saveOne(studentId)
      toast.success('Grade saved')
      await loadRoster()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to save'))
    } finally {
      setIsSaving(false)
    }
  }

  const handleBulkSave = async () => {
    const changed = students
      .filter(s => {
        const value = scores[s.student_id]
        return value !== undefined && value !== '' && parseInt(value) !== s.score
      })
      .map(s => s.student_id)

    if (changed.length === 0) {
      toast.info('No changes to save')
      return
    }

    setIsSaving(true)
    try {
      const outcomes = await Promise.allSettled(changed.map(id => saveOne(id)))
      const rejected = outcomes.filter(o => o.status === 'rejected')
      const saved = outcomes.length - rejected.length

      if (saved > 0) toast.success(`${saved} grade${saved !== 1 ? 's' : ''} saved`)
      if (rejected.length > 0) {
        // Surface the actual reason — "3 failed" alone leaves no way to act.
        toast.error(
          `${rejected.length} grade${rejected.length !== 1 ? 's' : ''} failed: ` +
            errorMessage((rejected[0] as PromiseRejectedResult).reason, 'unknown error'),
          { duration: 8000 }
        )
      }

      await loadRoster()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to save grades'))
    } finally {
      setIsSaving(false)
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!termSession.trim()) {
      toast.error('Enter a session (e.g. 2023/2024) before uploading')
      e.target.value = ''
      return
    }

    setIsUploadingFile(true)
    try {
      const result = await api.upload<BatchUploadResponse>(
        '/api/lecturer/results/upload-universal',
        file,
        { params: { session: termSession.trim(), semester: termSemester } }
      )
      toast.success(`Uploaded: ${result.mapped_count} mapped, ${result.pending_vault_count} pending`)
      if (result.errors?.length) {
        toast.error(result.errors[0], { duration: 8000 })
      }
      await loadRoster()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Upload failed'))
    } finally {
      setIsUploadingFile(false)
      e.target.value = ''
    }
  }

  const filteredStudents = students.filter(s =>
    s.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (s.matric_no ?? '').toLowerCase().includes(searchQuery.toLowerCase())
  )

  const gradedCount = students.filter(s => (scores[s.student_id] ?? '') !== '').length
  const unregisteredCount = students.filter(s => !s.is_registered).length

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground text-sm">Loading course data…</p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <Link
            href="/lecturer/dashboard"
            className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors mb-4"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Dashboard
          </Link>
          {course ? (
            <>
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground font-mono">{course.course_code}</h1>
              <p className="text-muted-foreground mt-1">{course.course_title}</p>
              <p className="text-sm text-muted-foreground mt-0.5">{course.unit_load} credit unit{course.unit_load !== 1 ? 's' : ''}</p>
            </>
          ) : (
            <h1 className="text-2xl font-bold text-foreground">Course Grading</h1>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {hasChanges && (
            <span className="text-xs text-amber-500 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" />
              Unsaved changes
            </span>
          )}

          {/* File Upload Button */}
          <label className="cursor-pointer">
            <input
              type="file"
              accept=".csv,.xlsx,.xls,.pdf,.docx,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <span className={cn(
              'inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:text-foreground hover:border-primary/30 transition-all',
              isUploadingFile && 'opacity-50 pointer-events-none'
            )}>
              {isUploadingFile
                ? <><Loader2 className="w-4 h-4 animate-spin" />Uploading…</>
                : <><Upload className="w-4 h-4" />Bulk Upload</>
              }
            </span>
          </label>

          <Button
            onClick={handleBulkSave}
            disabled={isSaving || !hasChanges}
            className="gradient-primary text-white border-0"
          >
            {isSaving
              ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving…</>
              : <><Save className="w-4 h-4 mr-2" />Save All</>
            }
          </Button>
        </div>
      </div>

      {/* ── Stats ── */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="glass rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-primary" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total Students</p>
            <p className="text-2xl font-bold text-foreground">{students.length}</p>
          </div>
        </div>
        <div className="glass rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Graded</p>
            <p className="text-2xl font-bold text-foreground">{gradedCount}</p>
          </div>
        </div>
        <div className="glass rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-500/10 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Ungraded</p>
            <p className="text-2xl font-bold text-foreground">{students.length - gradedCount}</p>
          </div>
        </div>
      </div>

      {/* ── Term selector ── */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass rounded-xl p-4 space-y-3"
      >
        <p className="text-sm font-medium text-foreground">Grading Term</p>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            value={termSession}
            onChange={e => setTermSession(e.target.value)}
            placeholder="Session, e.g. 2023/2024"
            className="w-44 h-9 text-sm"
          />
          <select
            value={termSemester}
            onChange={e => setTermSemester(e.target.value as 'First' | 'Second')}
            className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
          >
            <option value="First">First Semester</option>
            <option value="Second">Second Semester</option>
          </select>
          <Button
            onClick={loadRoster}
            disabled={isLoadingRoster || !termSession.trim()}
            variant="outline"
            className="h-9"
          >
            {isLoadingRoster
              ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Loading…</>
              : <><Users className="w-4 h-4 mr-2" />Load Roster</>
            }
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Grades are recorded per session and semester. Bulk uploads and saved scores both apply to
          the term selected here.
        </p>
      </motion.div>

      {/* ── Bulk Upload Info ── */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass rounded-xl p-4"
      >
        <div className="flex items-start gap-3">
          <Upload className="w-4 h-4 text-primary mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-foreground">Bulk Grade Upload</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Upload a CSV, Excel, PDF, Word, or TXT file with columns: <code className="font-mono text-primary">matric_no</code>, <code className="font-mono text-primary">course_code</code>, <code className="font-mono text-primary">score</code>. Submitted grades await admin approval before students can see them.
            </p>
          </div>
        </div>
      </motion.div>

      {/* ── Unregistered-grade warning ── */}
      {unregisteredCount > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-xl p-4 border-amber-500/30 flex items-start gap-3"
        >
          <AlertCircle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">
              {unregisteredCount} grade{unregisteredCount !== 1 ? 's' : ''} held pending registration.
            </span>{' '}
            These students have a score on file but never registered for this course in this term,
            so the grade stays hidden from them even after approval. It will appear automatically
            once they upload their course registration.
          </p>
        </motion.div>
      )}

      {/* ── Search ── */}
      {students.length > 0 && (
        <div className="glass rounded-xl p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search by name or matric number…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-10 h-10 bg-secondary border-border text-sm"
            />
          </div>
        </div>
      )}

      {/* ── Grading Table ── */}
      {students.length > 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-2xl overflow-hidden"
        >
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full">
              <thead>
                <tr className="bg-secondary/30">
                  <th className="text-left py-4 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-10">#</th>
                  <th className="text-left py-4 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Matric No.</th>
                  <th className="text-left py-4 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Student Name</th>
                  <th className="text-center py-4 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-36">Score (0–100)</th>
                  <th className="text-center py-4 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-24">Grade</th>
                  <th className="text-center py-4 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-24">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student, i) => {
                  const scoreStr = scores[student.student_id] ?? ''
                  const previewScore = scoreStr === '' ? null : parseInt(scoreStr)
                  const grade = computeLetterGrade(previewScore)
                  const isValid = scoreStr === '' || (!isNaN(parseInt(scoreStr)) && parseInt(scoreStr) >= 0 && parseInt(scoreStr) <= 100)
                  const isDirty = scoreStr !== '' && parseInt(scoreStr) !== student.score

                  return (
                    <motion.tr
                      key={student.student_id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.03 }}
                      className={cn(
                        'border-t border-border/30 transition-colors',
                        focusedRow === student.student_id ? 'bg-primary/5' : 'hover:bg-white/[0.02]'
                      )}
                    >
                      <td className="py-4 px-6 text-sm text-muted-foreground">{i + 1}</td>
                      <td className="py-4 px-4">
                        <span className="font-mono text-sm font-medium text-foreground">
                          {student.matric_no ?? '—'}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-sm text-foreground">
                        {student.full_name}
                        {!student.is_registered && (
                          <span className="ml-2 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-400 text-[10px] font-medium uppercase tracking-wide">
                            Not registered
                          </span>
                        )}
                        {student.approval_status === 'PUBLISHED' && (
                          <span className="ml-2 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 text-[10px] font-medium uppercase tracking-wide">
                            Published
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <div className="flex justify-center">
                          <Input
                            type="text"
                            inputMode="numeric"
                            value={scoreStr}
                            onChange={e => handleScoreChange(student.student_id, e.target.value)}
                            onFocus={() => setFocusedRow(student.student_id)}
                            onBlur={() => setFocusedRow(null)}
                            placeholder="—"
                            className={cn(
                              'w-20 h-10 text-center font-mono bg-secondary border-border text-sm',
                              !isValid && 'border-destructive focus-visible:ring-destructive'
                            )}
                          />
                        </div>
                      </td>
                      <td className="py-4 px-4 text-center">
                        <span className={cn(
                          'inline-flex items-center justify-center w-10 h-10 rounded-xl text-sm font-bold',
                          getGradeStyle(grade)
                        )}>
                          {grade}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-center">
                        {isDirty && isValid && (
                          <button
                            onClick={() => handleSave(student.student_id)}
                            disabled={isSaving}
                            className="text-xs text-primary hover:underline disabled:opacity-50"
                          >
                            Save
                          </button>
                        )}
                      </td>
                    </motion.tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {filteredStudents.length === 0 && (
            <div className="py-10 text-center">
              <p className="text-muted-foreground text-sm">No students match your search.</p>
            </div>
          )}
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="glass rounded-2xl p-12 text-center"
        >
          <div className="w-14 h-14 rounded-2xl bg-secondary mx-auto flex items-center justify-center mb-4">
            <Users className="w-7 h-7 text-muted-foreground" />
          </div>
          {rosterLoaded ? (
            <>
              <h3 className="font-semibold text-foreground mb-2">No students for this term</h3>
              <p className="text-muted-foreground text-sm max-w-sm mx-auto">
                Nobody has registered for {course?.course_code ?? 'this course'} in {termSession},{' '}
                {termSemester.toLowerCase()} semester, and no grades have been uploaded for it.
                Students appear here once they upload their course registration.
              </p>
            </>
          ) : (
            <>
              <h3 className="font-semibold text-foreground mb-2">Choose a term to begin</h3>
              <p className="text-muted-foreground text-sm max-w-sm mx-auto">
                Enter the session and semester above, then load the roster to see registered
                students and enter their grades.
              </p>
            </>
          )}
        </motion.div>
      )}

      {/* ── Grade Scale ── */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.2 }}
        className="glass rounded-xl p-5"
      >
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">Grade Scale</p>
        <div className="flex flex-wrap gap-4">
          {[
            { grade: 'A', range: '70–100' },
            { grade: 'B', range: '60–69' },
            { grade: 'C', range: '50–59' },
            { grade: 'D', range: '45–49' },
            { grade: 'E', range: '40–44' },
            { grade: 'F', range: '0–39' },
          ].map(item => (
            <div key={item.grade} className="flex items-center gap-2">
              <span className={cn('inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-bold', getGradeStyle(item.grade))}>
                {item.grade}
              </span>
              <span className="text-xs text-muted-foreground">{item.range}</span>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  )
}