'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/page-header'
import { PageError, PageLoading } from '@/components/academic/page-state'
import { Pager, TableTools, usePages } from '@/components/data-tools'
import { auditDetail, auditLabel } from '@/lib/audit'
import { api, errorMessage, type AuditLogRecord, type UserRecord } from '@/lib/api'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'

// The API returns this many entries at a time (GET /api/admin/audit-logs).
const BATCH = 500

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([])
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [hasOlder, setHasOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)

  useEffect(() => {
    const fetchLogs = async () => {
      try {
        // Names are a convenience: without them the log still shows ids.
        const [entries, users] = await Promise.all([
          api.get<AuditLogRecord[]>('/api/admin/audit-logs'),
          api.get<UserRecord[]>('/api/admin/users').catch(() => []),
        ])
        setLogs(entries)
        setHasOlder(entries.length === BATCH)
        setNames(new Map(users.map(u => [u.id, u.full_name])))
      } catch (err: unknown) {
        const message = errorMessage(err, 'Failed to load audit log')
        setError(message)
        toast.error(message)
      } finally {
        setLoading(false)
      }
    }

    fetchLogs()
  }, [])

  const loadOlder = async () => {
    setLoadingOlder(true)
    try {
      const older = await api.get<AuditLogRecord[]>('/api/admin/audit-logs', { params: { offset: logs.length } })
      // Entries written since the page opened push some already shown into this batch.
      const seen = new Set(logs.map(l => l.id))
      setLogs([...logs, ...older.filter(l => !seen.has(l.id))])
      setHasOlder(older.length === BATCH)
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to load older entries'))
    } finally {
      setLoadingOlder(false)
    }
  }

  const personOf = (id: string | null) => (id ? names.get(id) ?? id : '—')
  const needle = query.trim().toLowerCase()
  const kinds = [...new Set(logs.map(l => l.action))].sort()
  const paged = usePages(logs.filter(l =>
    (action === 'all' || l.action === action) &&
    `${auditLabel(l.action)} ${l.action} ${personOf(l.performed_by)} ${l.performed_by ?? ''} ${l.target_id ?? ''} ${auditDetail(l).detail} ${JSON.stringify(l.new_value ?? '')}`.toLowerCase().includes(needle)
  ))

  if (loading) return <PageLoading label="Loading audit log…" />

  if (error) return <PageError title="Could not load the audit log" detail={error} />

  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" description="Every sign-in and every account, course and grade change, newest first. Entries cannot be edited or deleted." />

      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="panel rounded-xl overflow-hidden">
        <TableTools
          query={query}
          onQuery={setQuery}
          placeholder="Search actions, people or details"
          value={action}
          onValue={setAction}
          options={[{ value: 'all', label: 'All' }, ...kinds.map(k => ({ value: k, label: auditLabel(k) }))]}
        />
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Performed By</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paged.visible.map(log => {
                const { target, detail } = auditDetail(log)
                return (
                <TableRow key={log.id}>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(log.timestamp).toLocaleString()}
                  </TableCell>
                  <TableCell className="font-semibold">{auditLabel(log.action)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{personOf(log.performed_by)}</TableCell>
                  <TableCell className="max-w-48 min-w-40 whitespace-normal [overflow-wrap:anywhere] text-xs text-muted-foreground">{personOf(target)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-xs min-w-40 whitespace-normal [overflow-wrap:anywhere]">{detail}</TableCell>
                </TableRow>
                )
              })}
              {paged.total === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground text-sm py-8">
                    {logs.length === 0 ? 'No audit entries yet.' : 'No entries match.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <Pager {...paged} />
        {hasOlder && (
          <div className="border-t p-4 text-center">
            <Button variant="outline" onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? 'Loading…' : 'Load older entries'}
            </Button>
          </div>
        )}
      </motion.div>
    </div>
  )
}
