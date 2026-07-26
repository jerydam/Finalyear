'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { BookOpen, Users, FileText, Loader2, AlertCircle, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { api, errorMessage, type CourseRecord } from '@/lib/api'
import Link from 'next/link'

// ─── Course Card ─────────────────────────────────────────────────────────────
function CourseCard({ course, index }: { course: CourseRecord; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.1 + index * 0.07 }}
      whileHover={{ scale: 1.015 }}
    >
      <Link
        href={`/lecturer/course/${course.course_id}`}
        className="block glass rounded-2xl p-6 hover:border-primary/30 transition-all group"
      >
        <div className="flex items-start justify-between mb-4">
          <div>
            <span className="inline-block px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium mb-3">
              {course.unit_load} unit{course.unit_load !== 1 ? 's' : ''}
            </span>
            <h3 className="text-xl font-bold text-foreground font-mono group-hover:text-primary transition-colors">
              {course.course_code}
            </h3>
          </div>
          <ChevronRight className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors mt-1" />
        </div>

        <p className="text-sm text-muted-foreground mb-5 line-clamp-2">{course.course_title}</p>

        <div className="flex items-center gap-3 pt-4 border-t border-border/50">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <BookOpen className="w-3.5 h-3.5" />
            <span>{course.unit_load} credit unit{course.unit_load !== 1 ? 's' : ''}</span>
          </div>
        </div>
      </Link>
    </motion.div>
  )
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({
  title, value, sub, icon: Icon, accent,
}: {
  title: string; value: string | number; sub?: string; icon: React.ElementType; accent: string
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
export default function LecturerDashboard() {
  const [courses, setCourses] = useState<CourseRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [userName, setUserName] = useState<string>('')

  useEffect(() => {
    const fetchCourses = async () => {
      try {
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()
        setUserName(session?.user.user_metadata?.full_name || session?.user.email || 'Lecturer')

        setCourses(await api.get<CourseRecord[]>('/api/lecturer/courses'))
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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground text-sm">Loading your courses…</p>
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

  const totalUnits = courses.reduce((acc, c) => acc + c.unit_load, 0)

  return (
    <div className="space-y-8 max-w-6xl">
      {/* ── Header ── */}
      <div>
        <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-1">Lecturer Portal</p>
        <h1 className="text-3xl font-bold text-foreground">Dashboard</h1>
        <p className="text-muted-foreground mt-1 text-sm">Manage your courses and submit student grades</p>
      </div>

      {/* ── Stats ── */}
      <div className="grid sm:grid-cols-3 gap-4">
        <StatCard
          title="Active Courses"
          value={courses.length}
          sub="Assigned this session"
          icon={BookOpen}
          accent="bg-primary/10 text-primary"
        />
        <StatCard
          title="Total Units"
          value={totalUnits}
          sub="Across all courses"
          icon={FileText}
          accent="bg-blue-500/10 text-blue-400"
        />
        <StatCard
          title="Grading Status"
          value="Open"
          sub="Submission period active"
          icon={Users}
          accent="bg-emerald-500/10 text-emerald-400"
        />
      </div>

      {/* ── Courses ── */}
      <div>
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-semibold text-foreground">Your Courses</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Click a course to manage grades</p>
          </div>
        </div>

        {courses.length > 0 ? (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {courses.map((course, i) => (
              <CourseCard key={course.course_id} course={course} index={i} />
            ))}
          </div>
        ) : (
          <div className="glass rounded-2xl p-12 text-center">
            <div className="w-14 h-14 rounded-2xl bg-secondary mx-auto flex items-center justify-center mb-4">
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