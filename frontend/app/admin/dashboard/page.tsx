'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Users, GraduationCap, BookOpen, ClipboardCheck, Loader2, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { api, errorMessage, type PendingResultGroup, type UserRecord } from '@/lib/api'
import Link from 'next/link'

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

export default function AdminDashboard() {
  const [users, setUsers] = useState<UserRecord[]>([])
  const [pending, setPending] = useState<PendingResultGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [usersData, pendingData] = await Promise.all([
          api.get<UserRecord[]>('/api/admin/users'),
          api.get<PendingResultGroup[]>('/api/admin/results/pending'),
        ])
        setUsers(usersData)
        setPending(pendingData)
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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground text-sm">Loading dashboard…</p>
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

  const studentCount = users.filter(u => u.role === 'student').length
  const lecturerCount = users.filter(u => u.role === 'lecturer').length
  const pendingBatches = pending.length
  const pendingResults = pending.reduce((acc, p) => acc + p.submitted_count, 0)

  return (
    <div className="space-y-8 max-w-6xl">
      <div>
        <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-1">Admin Portal</p>
        <h1 className="text-3xl font-bold text-foreground">Dashboard</h1>
        <p className="text-muted-foreground mt-1 text-sm">Provision accounts, manage courses, and approve results</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Students" value={studentCount} icon={GraduationCap} accent="bg-primary/10 text-primary" />
        <StatCard title="Lecturers" value={lecturerCount} icon={BookOpen} accent="bg-blue-500/10 text-blue-400" />
        <StatCard
          title="Pending Batches"
          value={pendingBatches}
          sub={`${pendingResults} result(s) awaiting review`}
          icon={ClipboardCheck}
          accent="bg-amber-500/10 text-amber-400"
        />
        <StatCard title="Total Accounts" value={users.length} icon={Users} accent="bg-emerald-500/10 text-emerald-400" />
      </div>

      {pendingBatches > 0 && (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-foreground">Results Awaiting Approval</h2>
            <Link href="/admin/approvals" className="text-sm text-primary hover:underline">Review all</Link>
          </div>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {pending.slice(0, 5).map(p => (
              <li key={`${p.course_id}-${p.session}-${p.semester}`} className="flex justify-between">
                <span className="font-mono text-foreground">{p.course_code}</span>
                <span>{p.session} · {p.semester} · {p.submitted_count} submitted</span>
              </li>
            ))}
          </ul>
        </motion.div>
      )}
    </div>
  )
}
