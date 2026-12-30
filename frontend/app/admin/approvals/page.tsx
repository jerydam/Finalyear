'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Loader2, CheckSquare, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/page-header'
import { PageError, PageLoading } from '@/components/academic/page-state'
import {
  api,
  errorMessage,
  type ApproveResultsResponse,
  type PendingResultGroup,
} from '@/lib/api'

export default function AdminApprovalsPage() {
  const [pending, setPending] = useState<PendingResultGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [approvingKey, setApprovingKey] = useState<string | null>(null)
  const [lastAnchored, setLastAnchored] = useState<ApproveResultsResponse | null>(null)

  const loadPending = async () => {
    try {
      setPending(await api.get<PendingResultGroup[]>('/api/admin/results/pending'))
    } catch (err: unknown) {
      const message = errorMessage(err, 'Failed to load pending results')
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadPending()
  }, [])

  const handleApprove = async (group: PendingResultGroup) => {
    const key = `${group.course_id}-${group.session}-${group.semester}`
    setApprovingKey(key)
    try {
      const result = await api.post<ApproveResultsResponse>('/api/admin/results/approve', {
        course_id: group.course_id,
        session: group.session,
        semester: group.semester,
      })
      toast.success(result.message || 'Results published')

      // Anchoring is best-effort by design — the results are published either
      // way — so report the chain outcome separately rather than folding it
      // into the success message.
      if (result.chain_tx_hash) {
        toast.success(
          `Batch anchored on ${result.chain_network ?? 'chain'} · ${result.digest.slice(0, 12)}…`,
          { duration: 8000 }
        )
      }
      setLastAnchored(result)
      loadPending()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to approve results'))
    } finally {
      setApprovingKey(null)
    }
  }

  if (loading) return <PageLoading label="Loading pending results…" />

  if (error) return <PageError title="Could not load pending results" detail={error} />

  return (
    <div className="space-y-6">
      <PageHeader title="Approvals" description="Students cannot see submitted grades until you publish them here." />

      {pending.length === 0 ? (
        <div className="panel rounded-xl p-12 text-center">
          <div className="w-14 h-14 rounded-xl bg-secondary mx-auto flex items-center justify-center mb-4">
            <CheckSquare className="w-7 h-7 text-muted-foreground" />
          </div>
          <h3 className="font-semibold text-foreground mb-2">Nothing awaiting approval</h3>
          <p className="text-muted-foreground text-sm max-w-xs mx-auto">
            All submitted grade batches have been reviewed and published.
          </p>
        </div>
      ) : null}

      {/* ── Last published batch ── */}
      {lastAnchored && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="panel rounded-xl p-5 border-gold/40"
        >
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-gold/10 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-gold" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-foreground text-sm mb-1">
                Published {lastAnchored.record_count} result
                {lastAnchored.record_count !== 1 ? 's' : ''}
              </p>
              <p className="text-xs text-muted-foreground mb-2">{lastAnchored.chain_status}</p>
              <p className="text-[11px] text-muted-foreground">Batch digest</p>
              <code className="block font-mono text-xs text-muted-foreground break-all">
                {lastAnchored.digest}
              </code>
              {lastAnchored.chain_tx_hash && (
                <>
                  <p className="text-[11px] text-muted-foreground mt-2">Transaction</p>
                  <code className="block font-mono text-xs text-muted-foreground break-all">
                    {lastAnchored.chain_tx_hash}
                  </code>
                </>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {pending.length > 0 && (
        <div className="space-y-4">
          {pending.map((group, i) => {
            const key = `${group.course_id}-${group.session}-${group.semester}`
            return (
              <motion.div
                key={key}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="panel flex flex-wrap items-center justify-between gap-5 rounded-xl p-6"
              >
                <div className="flex items-start gap-4">
                  <div className="shrink-0 rounded-lg bg-gold px-4 py-2.5 text-center text-primary-foreground">
                    <p className="display text-2xl font-extrabold leading-none tabular-nums">{group.submitted_count}</p>
                    <p className="mt-1 text-xs font-semibold">result{group.submitted_count === 1 ? '' : 's'}</p>
                  </div>
                  <div>
                    <p className="display text-lg font-bold">{group.course_code}: {group.course_title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{group.session}, {group.semester} Semester</p>
                  </div>
                </div>
                <Button onClick={() => handleApprove(group)} disabled={approvingKey === key}>
                  {approvingKey === key ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckSquare className="w-4 h-4" />
                  )}
                  Approve & Publish
                </Button>
              </motion.div>
            )
          })}
        </div>
      )}
    </div>
  )
}
