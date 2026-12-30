'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertCircle, BookMarked, CheckCircle2, Circle, Download, FileSpreadsheet,
  GraduationCap, Loader2, Upload, Users,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  api,
  errorMessage,
  type CourseBulkUploadResponse,
  type ManualHandoffRecord,
  type RosterUploadResponse,
} from '@/lib/api'
import { Button } from '@/components/ui/button'

type StepState = 'waiting' | 'running' | 'done' | 'failed'
type StepKey = 'lecturers' | 'students' | 'courses'

interface StepResult {
  state: StepState
  summary?: string
  problems?: string[]
}

interface Credential extends ManualHandoffRecord {
  role: 'Lecturer' | 'Student'
}

// Lecturers go first: courses are matched to them by name.
const STEPS: { key: StepKey; label: string; icon: React.ElementType; columns: string }[] = [
  { key: 'lecturers', label: 'Lecturers', icon: Users, columns: 'full_name, email, department' },
  { key: 'students', label: 'Students', icon: GraduationCap, columns: 'matric_no, full_name, email, department, level' },
  { key: 'courses', label: 'Courses', icon: BookMarked, columns: 'course_code, course_title, unit_load, lecturer_name, session, semester, department, level' },
]

const IDLE: Record<StepKey, StepResult> = {
  lecturers: { state: 'waiting' },
  students: { state: 'waiting' },
  courses: { state: 'waiting' },
}

/** Quote a CSV cell, and stop Excel running one that starts like a formula. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}

function downloadCredentials(credentials: Credential[]) {
  const rows = [
    ['role', 'matric_no', 'full_name', 'email', 'temporary_password'],
    ...credentials.map(c => [c.role, c.matric_no ?? '', c.full_name, c.email, c.temporary_password]),
  ]
  const csv = '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'login-details.csv'
  link.click()
  URL.revokeObjectURL(url)
}

function StepIcon({ state }: { state: StepState }) {
  if (state === 'running') return <Loader2 className="w-5 h-5 animate-spin text-primary" />
  if (state === 'done') return <CheckCircle2 className="w-5 h-5 text-emerald-800" />
  if (state === 'failed') return <AlertCircle className="w-5 h-5 text-rose-800" />
  return <Circle className="w-5 h-5 text-muted-foreground/40" />
}

export default function AdminImportPage() {
  const [steps, setSteps] = useState(IDLE)
  const [running, setRunning] = useState(false)
  const [credentials, setCredentials] = useState<Credential[]>([])
  const [saved, setSaved] = useState(true)

  // Passwords exist only on this page, so warn before they are lost.
  useEffect(() => {
    if (!running && saved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running, saved])

  const setStep = (key: StepKey, result: StepResult) =>
    setSteps(prev => ({ ...prev, [key]: result }))

  const importPeople = async (key: 'lecturers' | 'students', file: File) => {
    const path = key === 'lecturers' ? '/api/admin/lecturers/bulk-upload' : '/api/admin/students/roster/upload'
    const result = await api.upload<RosterUploadResponse>(path, file)

    if (result.manual_handoff.length > 0) {
      const role = key === 'lecturers' ? 'Lecturer' as const : 'Student' as const
      setCredentials(prev => [...prev, ...result.manual_handoff.map(m => ({ ...m, role }))])
      setSaved(false)
    }
    setStep(key, {
      state: result.errors.length > 0 ? 'failed' : 'done',
      summary: [
        `${result.accounts_created} created`,
        result.already_existed > 0 && `${result.already_existed} already existed`,
        result.emails_sent > 0 && `${result.emails_sent} emailed`,
      ].filter(Boolean).join(', '),
      problems: result.errors,
    })
  }

  const importCourses = async (file: File) => {
    const result = await api.upload<CourseBulkUploadResponse>('/api/admin/courses/bulk-upload', file)
    setStep('courses', {
      state: result.unmatched.length > 0 ? 'failed' : 'done',
      summary: `${result.courses_created} created, ${result.courses_updated} updated, ${result.lecturers_assigned} lecturers assigned`,
      problems: result.unmatched.map(u => `${u.course_code} (${u.lecturer_name || 'no lecturer'}): ${u.reason}`),
    })
  }

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      toast.error('Choose the Excel workbook (.xlsx) with Lecturers, Students and Courses sheets')
      return
    }

    setRunning(true)
    setSteps(IDLE)
    let current: StepKey = 'lecturers'
    try {
      for (const { key } of STEPS) {
        current = key
        setStep(key, { state: 'running' })
        try {
          if (key === 'courses') await importCourses(file)
          else await importPeople(key, file)
        } catch (err: unknown) {
          // An empty sheet just means there is nothing of that kind to add.
          if (!errorMessage(err).startsWith('No data rows')) throw err
          setStep(key, { state: 'done', summary: 'Sheet is empty, skipped' })
        }
      }
      toast.success('Import finished')
    } catch (err: unknown) {
      const message = errorMessage(err, 'Import failed')
      setStep(current, { state: 'failed', problems: [message] })
      toast.error(`Stopped at ${current}: ${message}`)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Import Data</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Add lecturers, students and courses together from one Excel workbook
        </p>
      </div>

      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="panel rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="outline">
            <a href="/templates/import-template.xlsx" download>
              <Download className="w-4 h-4 mr-2" /> Blank template
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href="/templates/sample-data.xlsx" download>
              <FileSpreadsheet className="w-4 h-4 mr-2" /> Sample data
            </a>
          </Button>
          <label className={running ? 'pointer-events-none opacity-60' : 'cursor-pointer'}>
            <input type="file" accept=".xlsx" onChange={handleFile} disabled={running} className="peer sr-only" />
            <span className="inline-flex items-center gap-2 h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm font-medium peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {running ? 'Importing…' : 'Upload workbook'}
            </span>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          Large files can take a few minutes, so keep this page open. Uploading the same workbook again is safe: existing
          accounts are skipped and existing courses are updated.
        </p>
      </motion.div>

      <div className="panel rounded-xl divide-y divide-border" aria-live="polite">
        {STEPS.map(({ key, label, icon: Icon, columns }) => {
          const step = steps[key]
          return (
            <div key={key} className="p-5 flex gap-4">
              <StepIcon state={step.state} />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-foreground flex items-center gap-2">
                  <Icon className="w-4 h-4" /> {label}
                </p>
                <p className="text-xs text-muted-foreground mt-1 break-words">
                  {step.summary ?? (step.state === 'running' ? 'Working…' : `Columns: ${columns}`)}
                </p>
                {step.problems && step.problems.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs text-rose-800 max-h-48 overflow-y-auto">
                    {step.problems.map((p, i) => <li key={i} className="break-words">{p}</li>)}
                  </ul>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {credentials.length > 0 && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-6 space-y-3">
          <p className="font-semibold text-amber-800">{credentials.length} login details to hand out</p>
          <p className="text-sm text-muted-foreground">
            These passwords were not emailed and are shown only once. Download them before leaving this page, and keep the
            file private.
          </p>
          <Button onClick={() => { downloadCredentials(credentials); setSaved(true) }}>
            <Download className="w-4 h-4 mr-2" /> Download login details
          </Button>
        </div>
      )}
    </div>
  )
}
