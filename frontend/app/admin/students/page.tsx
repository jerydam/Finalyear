'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Loader2, AlertCircle, Upload, GraduationCap, KeyRound, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/page-header'
import { PageLoading } from '@/components/academic/page-state'
import { Pager, TableTools, usePages } from '@/components/data-tools'
import { StatusPill } from '@/components/status-pill'
import { Initials } from '@/components/initials'
import {
  api,
  errorMessage,
  type ResetPasswordResponse,
  type RosterUploadResponse,
  type StudentAccountRecord,
} from '@/lib/api'
import { Button } from '@/components/ui/button'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'

function copyToClipboard(text: string, label: string) {
  navigator.clipboard.writeText(text)
  toast.success(`${label} copied`)
}

export default function AdminStudentsPage() {
  const [students, setStudents] = useState<StudentAccountRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadResult, setUploadResult] = useState<RosterUploadResponse | null>(null)
  const [query, setQuery] = useState('')
  const [levelFilter, setLevelFilter] = useState('all')
  const [resettingId, setResettingId] = useState<string | null>(null)

  const loadStudents = async () => {
    try {
      setStudents(await api.get<StudentAccountRecord[]>('/api/admin/students/roster'))
    } catch (err: unknown) {
      const message = errorMessage(err, 'Failed to load students')
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadStudents()
  }, [])

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIsUploading(true)
    setUploadResult(null)
    try {
      const result = await api.upload<RosterUploadResponse>(
        '/api/admin/students/roster/upload',
        file
      )
      setUploadResult(result)
      toast.success(`${result.accounts_created} account(s) created, ${result.emails_sent} email(s) sent`)
      if (result.manual_handoff.length > 0) {
        toast.error(`${result.manual_handoff.length} student(s) need manual credential hand-off — see below`)
      }
      if (result.errors.length > 0) {
        console.warn('Roster upload errors:', result.errors)
      }
      loadStudents()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Upload failed'))
    } finally {
      setIsUploading(false)
      e.target.value = ''
    }
  }

  const handleResetPassword = async (student: StudentAccountRecord) => {
    setResettingId(student.id)
    try {
      const result = await api.post<ResetPasswordResponse>(
        `/api/admin/students/${student.id}/reset-password`
      )
      if (result.emailed) {
        toast.success(`New password emailed to ${student.email}`)
      } else {
        toast.success(
          `New password for ${student.full_name}: ${result.temporary_password} (copy it now — it won't be shown again)`,
          { duration: 15000 }
        )
      }
      loadStudents()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to reset password'))
    } finally {
      setResettingId(null)
    }
  }

  const needle = query.trim().toLowerCase()
  const levels = [...new Set(students.map(s => s.level).filter((l): l is string => !!l))].sort()
  const paged = usePages(students.filter(s =>
    (levelFilter === 'all' || s.level === levelFilter) &&
    [s.full_name, s.email, s.matric_no ?? ''].some(v => v.toLowerCase().includes(needle))
  ))

  if (loading) return <PageLoading label="Loading students…" />

  return (
    <div className="space-y-6">
      <PageHeader title="Students" description="Upload a roster to create accounts, then manage sign-in details." />

      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="panel rounded-xl p-6 space-y-4">
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <GraduationCap className="w-4 h-4" /> Bulk Roster Upload
        </h2>
        <p className="text-xs text-muted-foreground">
          Upload a CSV, Excel, PDF, or Word file with columns: <code className="font-mono text-foreground">matric_no</code>,{' '}
          <code className="font-mono text-foreground">full_name</code> (optionally <code className="font-mono text-foreground">email</code>,{' '}
          <code className="font-mono text-foreground">department</code>, <code className="font-mono text-foreground">level</code>).
          Each student gets an account and their password emailed automatically. Students with no email, or whose email fails
          to send, appear below — hand their password over in person (e.g. via ICT).
        </p>
        <label className="cursor-pointer inline-block">
          <input
            type="file"
            accept=".csv,.xlsx,.xls,.pdf,.docx,.txt"
            onChange={handleUpload}
            className="hidden"
          />
          <span className="inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-input bg-card text-sm font-semibold shadow-xs hover:bg-accent hover:text-accent-foreground transition-colors">
            {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {isUploading ? 'Uploading…' : 'Upload Roster'}
          </span>
        </label>

        {uploadResult && uploadResult.manual_handoff.length > 0 && (
          <div className="rounded-xl border border-gold/40 bg-gold/10 p-4 space-y-3">
            <p className="text-xs font-semibold text-gold uppercase tracking-wider">
              Manual Hand-off Required ({uploadResult.manual_handoff.length}) — shown once, copy now
            </p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Matric No.</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Password</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {uploadResult.manual_handoff.map(m => (
                    <TableRow key={m.email}>
                      <TableCell className="font-mono">{m.matric_no}</TableCell>
                      <TableCell>{m.full_name}</TableCell>
                      <TableCell className="text-xs">{m.email}</TableCell>
                      <TableCell>
                        <button
                          onClick={() => copyToClipboard(m.temporary_password, 'Password')}
                          className="inline-flex items-center gap-1.5 font-mono text-xs bg-secondary px-2 py-1 rounded hover:bg-secondary/70"
                        >
                          {m.temporary_password} <Copy className="w-3 h-3" />
                        </button>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{m.reason}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </motion.div>

      {error ? (
        <div className="flex flex-col items-center justify-center min-h-[30vh] gap-4">
          <AlertCircle className="w-8 h-8 text-foreground" />
          <p className="text-muted-foreground text-sm">{error}</p>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="panel rounded-xl overflow-hidden">
          <TableTools
            query={query}
            onQuery={setQuery}
            placeholder="Search name, email or matric number"
            value={levelFilter}
            onValue={setLevelFilter}
            options={[{ value: 'all', label: 'All levels' }, ...levels.map(l => ({ value: l, label: l }))]}
          />
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Matric No.</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Level</TableHead>
                  <TableHead>Credentials</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.visible.map(s => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <span className="flex items-center gap-3">
                        <Initials name={s.full_name} />
                        <span>
                          <span className="block font-semibold">{s.full_name}</span>
                          <span className="block text-xs text-muted-foreground">{s.email}</span>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="font-mono">{s.matric_no || '—'}</TableCell>
                    <TableCell>{s.department || '—'}</TableCell>
                    <TableCell>{s.level || '—'}</TableCell>
                    <TableCell>
                      <StatusPill tone={s.credentials_email_sent ? 'good' : 'wait'}>
                        {s.credentials_email_sent ? 'Emailed' : 'Not emailed'}
                      </StatusPill>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleResetPassword(s)}
                        disabled={resettingId === s.id}
                      >
                        {resettingId === s.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <KeyRound className="w-4 h-4" />
                        )}
                        Reset Password
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {paged.total === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground text-sm py-8">
                      {students.length === 0 ? 'No students uploaded yet.' : 'No students match.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Pager {...paged} />
        </motion.div>
      )}
    </div>
  )
}
