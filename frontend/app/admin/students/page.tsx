'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Loader2, AlertCircle, Upload, GraduationCap, KeyRound, Copy, CheckCircle2, Mail } from 'lucide-react'
import { toast } from 'sonner'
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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground text-sm">Loading students…</p>
      </div>
    )
  }

  return (
    <div className="space-y-8 max-w-6xl">
      <div>
        <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-1">Admin Portal</p>
        <h1 className="text-3xl font-bold text-foreground">Students</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Bulk-upload the student roster — accounts are created immediately and login credentials are emailed automatically
        </p>
      </div>

      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-2xl p-6 space-y-4">
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <GraduationCap className="w-4 h-4" /> Bulk Roster Upload
        </h2>
        <p className="text-xs text-muted-foreground">
          Upload a CSV, Excel, PDF, or Word file with columns: <code className="font-mono text-primary">matric_no</code>,{' '}
          <code className="font-mono text-primary">full_name</code> (optionally <code className="font-mono text-primary">email</code>,{' '}
          <code className="font-mono text-primary">department</code>, <code className="font-mono text-primary">level</code>).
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
          <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:text-foreground hover:border-primary/30 transition-all">
            {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {isUploading ? 'Uploading…' : 'Upload Roster'}
          </span>
        </label>

        {uploadResult && uploadResult.manual_handoff.length > 0 && (
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 space-y-3">
            <p className="text-xs font-semibold text-amber-400 uppercase tracking-wider">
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
                    <TableRow key={m.matric_no}>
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
          <AlertCircle className="w-8 h-8 text-rose-500" />
          <p className="text-muted-foreground text-sm">{error}</p>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Matric No.</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Level</TableHead>
                  <TableHead>Credentials</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {students.map(s => (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono">{s.matric_no || '—'}</TableCell>
                    <TableCell className="font-medium">{s.full_name}</TableCell>
                    <TableCell className="text-xs">{s.email}</TableCell>
                    <TableCell>{s.department || '—'}</TableCell>
                    <TableCell>{s.level || '—'}</TableCell>
                    <TableCell>
                      {s.credentials_email_sent ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 text-xs">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Emailed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-400 text-xs">
                          <Mail className="w-3.5 h-3.5" /> Not sent
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleResetPassword(s)}
                        disabled={resettingId === s.id}
                      >
                        {resettingId === s.id ? (
                          <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                        ) : (
                          <KeyRound className="w-4 h-4 mr-1.5" />
                        )}
                        Reset Password
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {students.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground text-sm py-8">
                      No students uploaded yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </motion.div>
      )}
    </div>
  )
}
