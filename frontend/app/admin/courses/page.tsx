'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Loader2, AlertCircle, BookMarked, Link2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/page-header'
import { PageLoading } from '@/components/academic/page-state'
import { Pager, TableTools, usePages } from '@/components/data-tools'
import {
  api,
  errorMessage,
  type CourseBulkUploadResponse,
  type CourseRecord,
  type UserRecord,
} from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'

export default function AdminCoursesPage() {
  const [courses, setCourses] = useState<CourseRecord[]>([])
  const [lecturers, setLecturers] = useState<UserRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [assigning, setAssigning] = useState(false)

  const [courseCode, setCourseCode] = useState('')
  const [courseTitle, setCourseTitle] = useState('')
  const [unitLoad, setUnitLoad] = useState('3')
  const [department, setDepartment] = useState('')
  const [level, setLevel] = useState('')

  const [assignCourseId, setAssignCourseId] = useState('')
  const [assignLecturerId, setAssignLecturerId] = useState('')
  const [assignSession, setAssignSession] = useState('')
  const [assignSemester, setAssignSemester] = useState<'First' | 'Second'>('First')

  const [openForm, setOpenForm] = useState<'create' | 'assign' | 'bulk' | null>(null)
  const [query, setQuery] = useState('')
  const [levelFilter, setLevelFilter] = useState('all')

  const [bulkSession, setBulkSession] = useState('')
  const [bulkSemester, setBulkSemester] = useState<'First' | 'Second'>('First')
  const [isBulkUploading, setIsBulkUploading] = useState(false)
  const [bulkResult, setBulkResult] = useState<CourseBulkUploadResponse | null>(null)

  const loadData = async () => {
    try {
      const [coursesData, usersData] = await Promise.all([
        api.get<CourseRecord[]>('/api/admin/courses'),
        api.get<UserRecord[]>('/api/admin/users', { params: { role: 'lecturer' } }),
      ])
      setCourses(coursesData)
      setLecturers(usersData)
    } catch (err: unknown) {
      const message = errorMessage(err, 'Failed to load courses')
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!courseCode || !courseTitle) {
      toast.error('Course code and title are required')
      return
    }

    setCreating(true)
    try {
      await api.post<CourseRecord>('/api/admin/courses', {
        course_code: courseCode.toUpperCase().replace(/\s+/g, ''),
        course_title: courseTitle,
        unit_load: Number(unitLoad),
        department: department || null,
        level: level || null,
      })
      toast.success('Course created')
      setCourseCode('')
      setCourseTitle('')
      setUnitLoad('3')
      setDepartment('')
      setLevel('')
      loadData()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to create course'))
    } finally {
      setCreating(false)
    }
  }

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!assignCourseId || !assignLecturerId || !assignSession) {
      toast.error('Course, lecturer, and session are all required')
      return
    }

    setAssigning(true)
    try {
      await api.post(`/api/admin/courses/${assignCourseId}/assign`, {
        lecturer_id: assignLecturerId,
        session: assignSession,
        semester: assignSemester,
      })
      toast.success('Lecturer assigned')
      setAssignSession('')
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to assign lecturer'))
    } finally {
      setAssigning(false)
    }
  }

  const handleBulkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!bulkSession) {
      toast.error('Enter a session (e.g. 2023/2024) before uploading')
      e.target.value = ''
      return
    }

    setIsBulkUploading(true)
    setBulkResult(null)
    try {
      const result = await api.upload<CourseBulkUploadResponse>(
        '/api/admin/courses/bulk-upload',
        file,
        { params: { session: bulkSession, semester: bulkSemester } }
      )
      setBulkResult(result)
      toast.success(
        `${result.courses_created} created, ${result.courses_updated} updated, ${result.lecturers_assigned} lecturer(s) assigned`
      )
      if (result.unmatched.length > 0) {
        toast.error(`${result.unmatched.length} row(s) need manual lecturer assignment — see below`)
      }
      loadData()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Bulk upload failed'))
    } finally {
      setIsBulkUploading(false)
      e.target.value = ''
    }
  }

  const needle = query.trim().toLowerCase()
  // CSC301 is a 300 level course: the first digit of the code carries the level.
  const levelOf = (code: string) => code.match(/\d/)?.[0] ?? ''
  const levels = [...new Set(courses.map(c => levelOf(c.course_code)).filter(Boolean))].sort()
  const paged = usePages(courses.filter(c =>
    (levelFilter === 'all' || levelOf(c.course_code) === levelFilter) &&
    `${c.course_code} ${c.course_title}`.toLowerCase().includes(needle)
  ))

  if (loading) return <PageLoading label="Loading courses…" />

  return (
    <div className="space-y-6">
      <PageHeader title="Courses" description="The course catalogue, and who teaches each course in a given term.">
        {([
          ['create', 'New course', BookMarked],
          ['assign', 'Assign lecturer', Link2],
          ['bulk', 'Upload courses', Upload],
        ] as const).map(([key, label, Icon]) => (
          <Button
            key={key}
            variant={openForm === key ? 'default' : 'outline'}
            aria-expanded={openForm === key}
            onClick={() => setOpenForm(openForm === key ? null : key)}
          >
            <Icon /> {label}
          </Button>
        ))}
      </PageHeader>

        {openForm === 'create' && (
        <motion.form
          onSubmit={handleCreateCourse}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="panel max-w-3xl rounded-xl p-6 space-y-4"
        >
          <h2 className="font-semibold text-foreground flex items-center gap-2">
            <BookMarked className="w-4 h-4" /> Create Course
          </h2>
          <div className="space-y-2">
            <Label htmlFor="course_code">Course Code</Label>
            <Input id="course_code" value={courseCode} onChange={e => setCourseCode(e.target.value)} placeholder="CSC401" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="course_title">Course Title</Label>
            <Input id="course_title" value={courseTitle} onChange={e => setCourseTitle(e.target.value)} placeholder="Software Engineering" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="unit_load">Unit Load</Label>
              <Input id="unit_load" type="number" min={1} value={unitLoad} onChange={e => setUnitLoad(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="level">Level</Label>
              <Input id="level" value={level} onChange={e => setLevel(e.target.value)} placeholder="400" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="department">Department</Label>
            <Input id="department" value={department} onChange={e => setDepartment(e.target.value)} placeholder="Computer Science" />
          </div>
          <Button type="submit" disabled={creating}>
            {creating && <Loader2 className="w-4 h-4 animate-spin" />}
            Create Course
          </Button>
        </motion.form>
        )}

        {openForm === 'assign' && (

        <motion.form
          onSubmit={handleAssign}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="panel max-w-3xl rounded-xl p-6 space-y-4"
        >
          <h2 className="font-semibold text-foreground flex items-center gap-2">
            <Link2 className="w-4 h-4" /> Assign Lecturer to Course
          </h2>
          <div className="space-y-2">
            <Label>Course</Label>
            <Select value={assignCourseId} onValueChange={setAssignCourseId}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Select a course" /></SelectTrigger>
              <SelectContent>
                {courses.map(c => (
                  <SelectItem key={c.course_id} value={c.course_id}>{c.course_code} — {c.course_title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Lecturer</Label>
            <Select value={assignLecturerId} onValueChange={setAssignLecturerId}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Select a lecturer" /></SelectTrigger>
              <SelectContent>
                {lecturers.map(l => (
                  <SelectItem key={l.id} value={l.id}>{l.full_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="assign_session">Session</Label>
              <Input id="assign_session" value={assignSession} onChange={e => setAssignSession(e.target.value)} placeholder="2023/2024" />
            </div>
            <div className="space-y-2">
              <Label>Semester</Label>
              <Select value={assignSemester} onValueChange={(v) => setAssignSemester(v as 'First' | 'Second')}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="First">First</SelectItem>
                  <SelectItem value="Second">Second</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button type="submit" disabled={assigning}>
            {assigning && <Loader2 className="w-4 h-4 animate-spin" />}
            Assign Lecturer
          </Button>
        </motion.form>
        )}

      {openForm === 'bulk' && (
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="panel max-w-3xl rounded-xl p-6 space-y-4"
      >
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <Upload className="w-4 h-4" /> Bulk Upload Courses
        </h2>
        <p className="text-xs text-muted-foreground">
          Upload a CSV, Excel, PDF, or Word file with columns: <code className="font-mono text-foreground">course_code</code>,{' '}
          <code className="font-mono text-foreground">course_title</code>, <code className="font-mono text-foreground">unit_load</code>,{' '}
          <code className="font-mono text-foreground">lecturer_name</code> (optionally <code className="font-mono text-foreground">department</code>,{' '}
          <code className="font-mono text-foreground">level</code>). Lecturer names are matched against existing lecturer accounts —
          unmatched names are listed below for manual assignment.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            value={bulkSession}
            onChange={e => setBulkSession(e.target.value)}
            placeholder="Session, e.g. 2023/2024"
            className="w-48 h-9 text-sm"
          />
          <Select value={bulkSemester} onValueChange={(v) => setBulkSemester(v as 'First' | 'Second')}>
            <SelectTrigger className="w-40 h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="First">First</SelectItem>
              <SelectItem value="Second">Second</SelectItem>
            </SelectContent>
          </Select>
          <label className="cursor-pointer">
            <input
              type="file"
              accept=".csv,.xlsx,.xls,.pdf,.docx,.txt"
              onChange={handleBulkUpload}
              className="hidden"
            />
            <span className="inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-input bg-card text-sm font-semibold shadow-xs hover:bg-accent hover:text-accent-foreground transition-colors">
              {isBulkUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {isBulkUploading ? 'Uploading…' : 'Upload File'}
            </span>
          </label>
        </div>

        {bulkResult && bulkResult.unmatched.length > 0 && (
          <div className="rounded-xl border border-gold/40 bg-gold/10 p-4">
            <p className="text-xs font-semibold text-gold uppercase tracking-wider mb-2">
              Needs Manual Assignment ({bulkResult.unmatched.length})
            </p>
            <div className="space-y-1.5">
              {bulkResult.unmatched.map((u, i) => (
                <p key={i} className="text-xs text-muted-foreground">
                  <span className="font-mono text-foreground">{u.course_code}</span> — &ldquo;{u.lecturer_name}&rdquo;: {u.reason}
                </p>
              ))}
            </div>
          </div>
        )}
      </motion.div>
      )}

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
            placeholder="Search course code or title"
            value={levelFilter}
            onValue={setLevelFilter}
            options={[{ value: 'all', label: 'All levels' }, ...levels.map(l => ({ value: l, label: `${l}00` }))]}
          />
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Units</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.visible.map(c => (
                  <TableRow key={c.course_id}>
                    <TableCell className="w-40"><span className="rounded-md bg-accent px-2.5 py-1 text-sm font-bold text-accent-foreground">{c.course_code}</span></TableCell>
                    <TableCell className="font-medium">{c.course_title}</TableCell>
                    <TableCell>{c.unit_load}</TableCell>
                  </TableRow>
                ))}
                {paged.total === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                      {courses.length === 0 ? 'No courses yet.' : 'No courses match.'}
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
