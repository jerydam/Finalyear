'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { BookOpen, FileText, ChevronRight, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { StatCard } from '@/components/stat-card'
import { createClient } from '@/lib/supabase/client'
import { PageHeader } from '@/components/page-header'
import { GearArt } from '@/components/gear-art'
import { PageError, PageLoading } from '@/components/academic/page-state'
import { api, errorMessage, type CourseRecord, type ReturnedBatchRecord } from '@/lib/api'
import Link from 'next/link'

// ─── Course Card ─────────────────────────────────────────────────────────────
function CourseCard({ course, index }: { course: CourseRecord; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1 + index * 0.07 }}
    >
      <Link
        href={`/lecturer/course/${course.course_id}`}
        className="panel group block overflow-hidden rounded-xl transition-shadow hover:shadow-xl"
      >
        <div className="relative isolate overflow-hidden bg-sidebar p-6 text-white">
          <GearArt className="absolute -right-12 -top-16 -z-10 size-52 text-sidebar-ring/35" />
          <h3 className="text-2xl font-extrabold">{course.course_code}</h3>
          <p className="mt-1 text-sm text-white/80">{course.unit_load} unit{course.unit_load !== 1 ? 's' : ''}</p>
        </div>
        <div className="p-6">
          <p className="line-clamp-2 min-h-12 font-semibold">{course.course_title}</p>
          <p className="mt-4 flex items-center gap-1 text-sm font-semibold text-primary">
            Enter grades <ChevronRight className="size-4 transition-transform group-hover:translate-x-1" />
          </p>
        </div>
      </Link>
    </motion.div>
  )
}


// ─── Main Dashboard ───────────────────────────────────────────────────────────
export default function LecturerDashboard() {
  const [courses, setCourses] = useState<CourseRecord[]>([])
  const [returned, setReturned] = useState<ReturnedBatchRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [userName, setUserName] = useState<string>('')

  useEffect(() => {
    const fetchCourses = async () => {
      try {
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()
        setUserName(session?.user.user_metadata?.full_name || session?.user.email || 'Lecturer')

        const [courseData, returnedData] = await Promise.all([
          api.get<CourseRecord[]>('/api/lecturer/courses'),
          api.get<ReturnedBatchRecord[]>('/api/lecturer/results/returned'),
        ])
        setCourses(courseData)
        setReturned(returnedData)
      } catch (err: unknown) {
        const message = errorMessage(err, 'Failed to load courses')
        setError(message)
        toast.error(message)
      } finally {
        setLoading(false)
      }
    }

    fetchCourses()
  }, [])

  if (loading) return <PageLoading label="Loading your courses…" />

  if (error) return <PageError title="Could not load your courses" detail={error} />

  const totalUnits = courses.reduce((acc, c) => acc + c.unit_load, 0)

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${userName}`} description="Open a course to enter or upload its grades." />

      {/* ── Sent back by an admin ── */}
      {returned.length > 0 && (
        <section className="panel rounded-xl border-gold/40">
          <h2 className="flex items-center gap-2.5 px-6 py-5 text-lg font-bold">
            <Undo2 className="size-5 text-gold" /> Results to correct
          </h2>
          <ul className="divide-y border-t">
            {returned.map(b => (
              <li key={`${b.course_id}-${b.session}-${b.semester}`} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{b.course_code}, {b.session} {b.semester} Semester</p>
                  <p className="mt-1 break-words text-sm text-muted-foreground">{b.reason}</p>
                </div>
                <Button asChild>
                  <Link href={`/lecturer/course/${b.course_id}?session=${encodeURIComponent(b.session)}&semester=${b.semester}`}>
                    Correct {b.returned_count} result{b.returned_count === 1 ? '' : 's'}
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── Stats ── */}
      <div className="grid sm:grid-cols-2 gap-4">
        <StatCard
          title="Active Courses"
          value={courses.length}
          sub="Assigned this session"
          icon={BookOpen}
        />
        <StatCard
          title="Total Units"
          value={totalUnits}
          sub="Across all courses"
          icon={FileText}
          tone="gold"
        />
      </div>

      {/* ── Courses ── */}
      <div>
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-bold">Your courses</h2>
          </div>
        </div>

        {courses.length > 0 ? (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {courses.map((course, i) => (
              <CourseCard key={course.course_id} course={course} index={i} />
            ))}
          </div>
        ) : (
          <div className="panel rounded-xl p-12 text-center">
            <div className="w-14 h-14 rounded-xl bg-secondary mx-auto flex items-center justify-center mb-4">
              <BookOpen className="w-7 h-7 text-muted-foreground" />
            </div>
            <h3 className="font-semibold text-foreground mb-2">No courses assigned</h3>
            <p className="text-muted-foreground text-sm max-w-xs mx-auto">
              Contact your department administrator to have courses assigned to your account.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}