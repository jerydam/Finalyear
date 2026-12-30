'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { ArrowRight, BookOpen, ClipboardCheck, FileSpreadsheet, GraduationCap, Users } from 'lucide-react'
import { toast } from 'sonner'
import { PageError, PageLoading } from '@/components/academic/page-state'
import { PageHeader } from '@/components/page-header'
import { StatCard } from '@/components/stat-card'
import { Button } from '@/components/ui/button'
import { api, errorMessage, type AuditLogRecord, type PendingResultGroup, type UserRecord } from '@/lib/api'
import { auditLabel } from '@/lib/audit'

function byLevel(students: UserRecord[]) {
  const counts = new Map<string, number>()
  for (const s of students) {
    const level = s.level ? `${s.level} level` : 'Not recorded'
    counts.set(level, (counts.get(level) ?? 0) + 1)
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
}

export default function AdminDashboard() {
  const [users, setUsers] = useState<UserRecord[]>([])
  const [pending, setPending] = useState<PendingResultGroup[]>([])
  // null means the log could not be loaded; the rest of the page still works.
  const [logs, setLogs] = useState<AuditLogRecord[] | null>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [usersData, pendingData, logData] = await Promise.all([
          api.get<UserRecord[]>('/api/admin/users'),
          api.get<PendingResultGroup[]>('/api/admin/results/pending'),
          api.get<AuditLogRecord[]>('/api/admin/audit-logs').catch(() => null),
        ])
        setUsers(usersData)
        setPending(pendingData.filter(p => p.returned_count === 0))
        setLogs(logData)
      } catch (err: unknown) {
        const message = errorMessage(err, 'Failed to load dashboard')
        setError(message)
        toast.error(message)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [])

  if (loading) return <PageLoading label="Loading dashboard…" />
  if (error) return <PageError title="Could not load the dashboard" detail={error} />

  const students = users.filter(u => u.role === 'student')
  const levels = byLevel(students)
  const largest = Math.max(1, ...levels.map(([, count]) => count))
  const pendingResults = pending.reduce((acc, p) => acc + p.submitted_count, 0)
  const nameOf = new Map(users.map(u => [u.id, u.full_name]))

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="Accounts, results waiting for approval, and recent changes.">
        <Button asChild variant="outline"><Link href="/admin/import"><FileSpreadsheet /> Import data</Link></Button>
        <Button asChild><Link href="/admin/approvals"><ClipboardCheck /> Review results</Link></Button>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Students" value={students.length} icon={GraduationCap} />
        <StatCard title="Lecturers" value={users.filter(u => u.role === 'lecturer').length} icon={BookOpen} />
        <StatCard title="Results to approve" value={pendingResults} sub={`In ${pending.length} course batch${pending.length === 1 ? '' : 'es'}`} icon={ClipboardCheck} tone="gold" />
        <StatCard title="All accounts" value={users.length} sub={`${users.filter(u => u.is_active).length} active`} icon={Users} />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
        <section className="panel min-w-0 rounded-xl">
          <div className="flex items-center justify-between gap-4 px-6 py-5">
            <h2 className="text-lg font-bold">Waiting for approval</h2>
            <Link href="/admin/approvals" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              Review all <ArrowRight className="size-4" />
            </Link>
          </div>
          {pending.length === 0 ? (
            <p className="border-t px-6 py-10 text-center text-sm text-muted-foreground">
              Nothing to approve. Submitted grades will appear here.
            </p>
          ) : (
            <ul className="divide-y border-t">
              {pending.slice(0, 5).map(p => (
                <li key={`${p.course_id}-${p.session}-${p.semester}`} className="flex items-center gap-4 px-6 py-4">
                  <span className="rounded-lg bg-accent px-3 py-2 text-sm font-bold text-accent-foreground">{p.course_code}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.course_title}</p>
                    <p className="text-sm text-muted-foreground">{p.session}, {p.semester} Semester</p>
                  </div>
                  <p className="text-right">
                    <span className="display block text-xl font-extrabold leading-none tabular-nums">{p.submitted_count}</span>
                    <span className="text-xs text-muted-foreground">result{p.submitted_count === 1 ? '' : 's'}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel rounded-xl p-6">
          <h2 className="text-lg font-bold">Students by level</h2>
          {levels.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No students yet. Import a workbook to add them.</p>
          ) : (
            <ul className="mt-5 space-y-4">
              {levels.map(([level, count]) => (
                <li key={level} className="text-sm">
                  <p className="mb-1.5 flex justify-between"><span>{level}</span><span className="font-semibold tabular-nums">{count}</span></p>
                  <div className="h-2.5 rounded-r bg-chart-1" style={{ width: `${(count / largest) * 100}%` }} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel rounded-xl">
        <div className="flex items-center justify-between gap-4 px-6 py-5">
          <h2 className="text-lg font-bold">Recent activity</h2>
          <Link href="/admin/audit-log" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
            Full audit log <ArrowRight className="size-4" />
          </Link>
        </div>
        {!logs || logs.length === 0 ? (
          <p className="border-t px-6 py-10 text-center text-sm text-muted-foreground">
            {logs ? 'No activity recorded yet.' : 'The audit log could not be loaded.'}
          </p>
        ) : (
          <ul className="divide-y border-t">
            {logs.slice(0, 6).map(log => (
              <li key={log.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-6 py-3.5 text-sm">
                <p>
                  <span className="font-semibold">{auditLabel(log.action)}</span>
                  {log.performed_by && <span className="text-muted-foreground"> by {nameOf.get(log.performed_by) ?? 'a removed account'}</span>}
                </p>
                <time className="text-muted-foreground tabular-nums">{new Date(log.timestamp).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
