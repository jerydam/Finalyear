'use client'

import { useState, useEffect, useCallback } from 'react'
import { use } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { ArrowLeft, Save, Loader2, AlertCircle, CheckCircle2, Users, Search, Upload, Undo2, Send } from 'lucide-react'
import { toast } from 'sonner'
import { StatusPill } from '@/components/status-pill'
import { gradeTone } from '@/components/academic/grade-mark'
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
import { CA_MAX, EXAM_MAX } from '@/lib/academics'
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

// What is typed in the two boxes. Kept as text so "27." survives while typing.
interface Marks {
  ca: string
  exam: string
}

const NO_MARKS: Marks = { ca: '', exam: '' }

function marksOf(student: CourseRosterEntry): Marks {
  return { ca: String(student.ca_score ?? ''), exam: String(student.exam_score ?? '') }
}

function isComplete(marks: Marks): boolean {
  return marks.ca !== '' && marks.exam !== ''
}

function isEdited(student: CourseRosterEntry, marks: Marks): boolean {
  const saved = marksOf(student)
  const same = (a: string, b: string) => a === b || (a !== '' && b !== '' && Number(a) === Number(b))
  return !same(marks.ca, saved.ca) || !same(marks.exam, saved.exam)
}

// ─── Main Component ───────────────────────────────────────────────────────────
interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ session?: string; semester?: string }>
}

export default function GradingTerminal({ params, searchParams }: PageProps) {
  const resolvedParams = use(params)
  const courseId = resolvedParams.id
  // Set by the dashboard's link to a returned batch, which opens on its term.
  const linked = use(searchParams)

  const [course, setCourse] = useState<CourseRecord | null>(null)
  const [students, setStudents] = useState<CourseRosterEntry[]>([])
  const [marks, setMarks] = useState<Record<string, Marks>>({})
  const [loading, setLoading] = useState(true)
  const [isLoadingRoster, setIsLoadingRoster] = useState(false)
  const [rosterLoaded, setRosterLoaded] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [focusedRow, setFocusedRow] = useState<string | null>(null)
  const [isUploadingFile, setIsUploadingFile] = useState(false)
  const [uploadErrors, setUploadErrors] = useState<string[]>([])
  const [isResubmitting, setIsResubmitting] = useState(false)

  // Session/semester scope the whole page: a course is graded per term, so the
  // roster, every save, and the bulk upload all key off the same selection.
  const [termSession, setTermSession] = useState(linked.session ?? '')
  const [termSemester, setTermSemester] = useState<'First' | 'Second'>(linked.semester === 'Second' ? 'Second' : 'First')

  const edited = students.filter(s => isEdited(s, marks[s.student_id] ?? NO_MARKS))
  const hasChanges = edited.length > 0
  const returned = students.filter(s => s.approval_status === 'RETURNED')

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
      setMarks(Object.fromEntries(roster.map(s => [s.student_id, marksOf(s)])))
      setRosterLoaded(true)
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to load roster'))
    } finally {
      setIsLoadingRoster(false)
    }
  }, [courseId, termSession, termSemester])

  useEffect(() => {
    if (linked.session) loadRoster()
    // Once, for the linked term; after that the lecturer chooses when to load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleMarkChange = (studentId: string, part: keyof Marks, value: string) => {
    if (!/^(\d+(\.\d{0,2})?)?$/.test(value)) return
    if (Number(value) > (part === 'ca' ? CA_MAX : EXAM_MAX)) return
    setMarks(prev => ({ ...prev, [studentId]: { ...(prev[studentId] ?? NO_MARKS), [part]: value } }))
  }

  const saveOne = async (studentId: string) => {
    const entry = marks[studentId] ?? NO_MARKS
    if (!isComplete(entry)) throw new Error('Enter both the CA and the exam score')

    await api.put<GradeEntryResponse>('/api/lecturer/results/entry', {
      student_id: studentId,
      course_id: courseId,
      session: termSession.trim(),
      semester: termSemester,
      ca_score: Number(entry.ca),
      exam_score: Number(entry.exam),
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
    const incomplete = edited.filter(s => !isComplete(marks[s.student_id] ?? NO_MARKS))
    if (incomplete.length > 0) {
      // Saving reloads the table, which would wipe a half-entered row.
      toast.error(
        `Enter both the CA and the exam score for ${incomplete[0].full_name}` +
          (incomplete.length > 1 ? ` and ${incomplete.length - 1} more` : '')
      )
      return
    }

    const changed = edited.map(s => s.student_id)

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
    setUploadErrors([])
    try {
      const result = await api.upload<BatchUploadResponse>(
        '/api/lecturer/results/upload-universal',
        file,
        { params: { session: termSession.trim(), semester: termSemester } }
      )
      toast.success(`Uploaded: ${result.mapped_count} mapped, ${result.pending_vault_count} pending`)
      setUploadErrors(result.errors)
      await loadRoster()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Upload failed'))
    } finally {
      setIsUploadingFile(false)
      e.target.value = ''
    }
  }

  const handleResubmit = async () => {
    if (hasChanges) {
      toast.error('Save your changes before resubmitting')
      return
    }
    setIsResubmitting(true)
    try {
      await api.post('/api/lecturer/results/resubmit', {
        course_id: courseId,
        session: termSession.trim(),
        semester: termSemester,
      })
      toast.success('Sent back to the admin for approval')
      await loadRoster()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to resubmit'))
    } finally {
      setIsResubmitting(false)
    }
  }

  const filteredStudents = students.filter(s =>
    s.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (s.matric_no ?? '').toLowerCase().includes(searchQuery.toLowerCase())
  )

  const gradedCount = students.filter(s => s.score !== null).length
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
    <div className="space-y-6">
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
              <h1 className="text-3xl font-extrabold">{course.course_code}</h1>
              <p className="text-muted-foreground mt-1">{course.course_title}</p>
              <p className="text-sm text-muted-foreground mt-0.5">{course.unit_load} credit unit{course.unit_load !== 1 ? 's' : ''}</p>
            </>
          ) : (
            <h1 className="text-2xl font-bold text-foreground">Course Grading</h1>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {hasChanges && (
            <span className="text-xs text-gold flex items-center gap-1.5">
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
              'inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-input bg-card text-sm font-semibold shadow-xs hover:bg-accent hover:text-accent-foreground transition-colors',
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
            className=" bg-primary text-primary-foreground"
          >
            {isSaving
              ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</>
              : <><Save className="w-4 h-4" />Save All</>
            }
          </Button>
        </div>
      </div>

      {/* ── Stats ── */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="panel rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-primary flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-primary-foreground" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total Students</p>
            <p className="display text-3xl font-extrabold">{students.length}</p>
          </div>
        </div>
        <div className="panel rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-success flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5 text-primary-foreground" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Graded</p>
            <p className="display text-3xl font-extrabold">{gradedCount}</p>
          </div>
        </div>
        <div className="panel rounded-xl p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gold flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5 text-primary-foreground" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Ungraded</p>
            <p className="display text-3xl font-extrabold">{students.length - gradedCount}</p>
          </div>
        </div>
      </div>

      {/* ── Term selector ── */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="panel rounded-xl p-4 space-y-3"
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
              ? <><Loader2 className="w-4 h-4 animate-spin" />Loading…</>
              : <><Users className="w-4 h-4" />Load Roster</>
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
        className="panel rounded-xl p-4"
      >
        <div className="flex items-start gap-3">
          <Upload className="w-4 h-4 text-primary mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-foreground">Bulk Grade Upload</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Upload a CSV, Excel, PDF, Word, or TXT file with columns: <code className="font-mono text-foreground">matric_no</code>, <code className="font-mono text-foreground">course_code</code>, <code className="font-mono text-foreground">ca_score</code> (out of {CA_MAX}), <code className="font-mono text-foreground">exam_score</code> (out of {EXAM_MAX}). The total and grade are worked out for you. Submitted grades await admin approval before students can see them.
            </p>
          </div>
        </div>
      </motion.div>

      {uploadErrors.length > 0 && (
        <div role="alert" className="panel rounded-xl p-5 text-sm">
          <p className="font-semibold">
            {uploadErrors.length} problem{uploadErrors.length === 1 ? '' : 's'} in the uploaded file. The other rows were saved.
          </p>
          <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-muted-foreground">
            {uploadErrors.map((message, i) => <li key={i}>{message}</li>)}
          </ul>
        </div>
      )}

      {/* ── Sent back by an admin ── */}
      {returned.length > 0 && (
        <div className="panel flex flex-wrap items-center justify-between gap-4 rounded-xl border-gold/40 p-5">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Undo2 className="mt-0.5 size-5 shrink-0 text-gold" />
            <div className="min-w-0">
              <p className="font-semibold">An admin sent these results back</p>
              <p className="mt-1 break-words text-sm">{returned[0].return_reason}</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Correct and save the marks that are wrong, then resubmit the rest of the class.
              </p>
            </div>
          </div>
          <Button onClick={handleResubmit} disabled={isResubmitting}>
            {isResubmitting ? <Loader2 className="animate-spin" /> : <Send />}
            Resubmit for approval
          </Button>
        </div>
      )}

      {/* ── Unregistered-grade warning ── */}
      {unregisteredCount > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="panel rounded-xl p-4 border-gold/40 flex items-start gap-3"
        >
          <AlertCircle className="w-4 h-4 text-gold mt-0.5 shrink-0" />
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
        <div className="panel rounded-xl p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search by name or matric number…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-10 h-10 bg-card text-sm"
            />
          </div>
        </div>
      )}

      {/* ── Grading Table ── */}
      {students.length > 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="panel rounded-xl overflow-hidden"
        >
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full">
              <thead>
                <tr className="bg-secondary/30">
                  <th className="text-left py-4 px-6 text-xs font-semibold text-muted-foreground w-10">#</th>
                  <th className="text-left py-4 px-4 text-xs font-semibold text-muted-foreground">Matric No.</th>
                  <th className="text-left py-4 px-4 text-xs font-semibold text-muted-foreground">Student Name</th>
                  <th className="text-center py-4 px-4 text-xs font-semibold text-muted-foreground w-28">CA (/{CA_MAX})</th>
                  <th className="text-center py-4 px-4 text-xs font-semibold text-muted-foreground w-28">Exam (/{EXAM_MAX})</th>
                  <th className="text-center py-4 px-4 text-xs font-semibold text-muted-foreground w-24">Total</th>
                  <th className="text-center py-4 px-4 text-xs font-semibold text-muted-foreground w-24">Grade</th>
                  <th className="text-center py-4 px-6 text-xs font-semibold text-muted-foreground w-24">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student, i) => {
                  const entry = marks[student.student_id] ?? NO_MARKS
                  const isDirty = isEdited(student, entry)
                  // Rounded so 0.1 + 0.2 reads as 0.3, matching the server.
                  const total = isDirty
                    ? isComplete(entry) ? Math.round((Number(entry.ca) + Number(entry.exam)) * 100) / 100 : null
                    : student.score
                  const grade = computeLetterGrade(total)
                  const locked = student.approval_status === 'PUBLISHED' || student.approval_status === 'APPROVED'

                  return (
                    <motion.tr
                      key={student.student_id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.03 }}
                      className={cn(
                        'border-t border-border/30 transition-colors',
                        focusedRow === student.student_id ? 'bg-primary/5' : 'hover:bg-muted/50'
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
                          <span className="ml-2 px-2 py-0.5 rounded-md bg-gold/10 text-gold text-[10px] font-medium uppercase tracking-wide">
                            Not registered
                          </span>
                        )}
                        {student.approval_status === 'PUBLISHED' && (
                          <span className="ml-2"><StatusPill tone="good">Published</StatusPill></span>
                        )}
                        {student.approval_status === 'RETURNED' && (
                          <span className="ml-2"><StatusPill tone="bad">Sent back</StatusPill></span>
                        )}
                      </td>
                      {(['ca', 'exam'] as const).map(part => (
                        <td key={part} className="py-4 px-4">
                          <Input
                            type="text"
                            inputMode="decimal"
                            aria-label={`${part === 'ca' ? 'CA' : 'Exam'} score for ${student.full_name}`}
                            value={entry[part]}
                            disabled={locked}
                            onChange={e => handleMarkChange(student.student_id, part, e.target.value)}
                            onFocus={() => setFocusedRow(student.student_id)}
                            onBlur={() => setFocusedRow(null)}
                            placeholder="—"
                            className="mx-auto w-20 text-center font-mono text-sm"
                          />
                        </td>
                      ))}
                      <td className="py-4 px-4 text-center font-semibold tabular-nums">{total ?? '—'}</td>
                      <td className="py-4 px-4 text-center">
                        <span className={cn(
                          'inline-flex items-center justify-center w-10 h-10 rounded-xl text-sm font-bold',
                          gradeTone(grade)
                        )}>
                          {grade}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-center">
                        {isDirty && isComplete(entry) && (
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
          className="panel rounded-xl p-12 text-center"
        >
          <div className="w-14 h-14 rounded-xl bg-secondary mx-auto flex items-center justify-center mb-4">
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
        className="panel rounded-xl p-5"
      >
        <p className="text-xs font-semibold text-muted-foreground mb-4">Grade Scale</p>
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
              <span className={cn('inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-bold', gradeTone(item.grade))}>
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