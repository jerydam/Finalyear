'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { Upload, Loader2, CheckCircle2, AlertCircle, FileText, BookMarked } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, errorMessage, type CourseRegistrationResponse } from '@/lib/api'
import { cn } from '@/lib/utils'

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function RegisterCoursesPage() {
  const [session, setSession] = useState('')
  const [semester, setSemester] = useState<'First' | 'Second'>('First')
  const [file, setFile] = useState<File | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [result, setResult] = useState<CourseRegistrationResponse | null>(null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    if (selected) {
      setFile(selected)
      setResult(null)
    }
  }

  const handleSubmit = async () => {
    if (!session.trim()) {
      toast.error('Enter the academic session, e.g. 2023/2024')
      return
    }
    if (!file) {
      toast.error('Select your course registration PDF')
      return
    }

    setIsUploading(true)
    try {
      const data = await api.upload<CourseRegistrationResponse>(
        '/api/student/courses/upload-registration',
        file,
        { params: { session: session.trim(), semester } }
      )
      setResult(data)
      setFile(null)
      toast.success(data.message)
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Registration failed'))
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      {/* ── Header ── */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Course Registration</h1>
        <p className="text-muted-foreground mt-1">
          Upload your course registration form so your results can be matched to the courses you took.
        </p>
      </div>

      {/* ── Why this matters ── */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass rounded-xl p-4 flex items-start gap-3"
      >
        <AlertCircle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
        <p className="text-xs text-muted-foreground">
          A grade only appears on your results page once it&apos;s matched to a registered course.
          If your lecturer has already submitted grades for a course you register here, they&apos;ll
          be matched automatically — you don&apos;t need to upload anything twice.
        </p>
      </motion.div>

      {/* ── Form ── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass rounded-2xl p-6 space-y-6"
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="session" className="text-foreground">Academic Session</Label>
            <Input
              id="session"
              value={session}
              onChange={e => setSession(e.target.value)}
              placeholder="2023/2024"
              className="h-11 bg-secondary border-border"
              disabled={isUploading}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="semester" className="text-foreground">Semester</Label>
            <select
              id="semester"
              value={semester}
              onChange={e => setSemester(e.target.value as 'First' | 'Second')}
              disabled={isUploading}
              className="w-full h-11 rounded-md border border-border bg-secondary px-3 text-sm text-foreground"
            >
              <option value="First">First Semester</option>
              <option value="Second">Second Semester</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-foreground">Registration Document (PDF)</Label>
          <div
            className={cn(
              'border-2 border-dashed border-border rounded-xl p-8 text-center transition-colors',
              isUploading ? 'opacity-50' : 'hover:border-primary/50 cursor-pointer'
            )}
            onClick={() => !isUploading && document.getElementById('registration-upload')?.click()}
          >
            <input
              id="registration-upload"
              type="file"
              accept=".pdf"
              onChange={handleFileChange}
              disabled={isUploading}
              className="hidden"
            />
            {file ? (
              <div className="flex items-center justify-center gap-3">
                <FileText className="w-8 h-8 text-primary" />
                <div className="text-left">
                  <p className="font-medium text-foreground">{file.name}</p>
                  <p className="text-sm text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</p>
                </div>
              </div>
            ) : (
              <>
                <Upload className="w-10 h-10 text-muted-foreground mx-auto mb-4" />
                <p className="text-foreground font-medium mb-1">
                  Drop your registration form here or click to upload
                </p>
                <p className="text-sm text-muted-foreground">
                  The official PDF from your department portal
                </p>
              </>
            )}
          </div>
        </div>

        <Button
          onClick={handleSubmit}
          disabled={isUploading || !file || !session.trim()}
          className="w-full h-11 gradient-primary text-white border-0"
        >
          {isUploading
            ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Registering…</>
            : <><BookMarked className="w-4 h-4 mr-2" />Register Courses</>
          }
        </Button>
      </motion.div>

      {/* ── Result ── */}
      {result && (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="glass rounded-2xl p-6 space-y-5 border-emerald-500/30"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <h3 className="font-semibold text-foreground">Registration saved</h3>
              <p className="text-sm text-muted-foreground">
                {result.session} · {result.semester} Semester
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Registered Courses ({result.courses_registered.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {result.courses_registered.map(code => (
                <span
                  key={code}
                  className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary font-mono text-sm font-medium"
                >
                  {code}
                </span>
              ))}
            </div>
          </div>

          {result.results_matched > 0 && (
            <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
              <p className="text-sm text-foreground">
                <span className="font-semibold text-emerald-400">
                  {result.results_matched} grade{result.results_matched !== 1 ? 's' : ''}
                </span>{' '}
                already on file {result.results_matched !== 1 ? 'were' : 'was'} matched to
                {result.results_matched !== 1 ? ' these courses' : ' this course'}. They&apos;ll appear
                on your results page once approved.
              </p>
            </div>
          )}

          {result.skipped.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20">
              <p className="text-sm text-foreground mb-1 font-medium">Not in the course catalog</p>
              <p className="text-xs text-muted-foreground">
                {result.skipped.join(', ')} — these couldn&apos;t be registered. Contact your
                department if you expected them.
              </p>
            </div>
          )}
        </motion.div>
      )}
    </div>
  )
}
