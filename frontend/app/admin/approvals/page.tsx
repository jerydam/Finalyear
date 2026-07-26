'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Loader2, AlertCircle, CheckSquare, Clock, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground text-sm">Loading pending results…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <AlertCircle className="w-8 h-8 text-rose-500" />
        <p className="text-muted-foreground text-sm">{error}</p>
      </div>
    )
  }

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-1">Admin Portal</p>
        <h1 className="text-3xl font-bold text-foreground">Result Approvals</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Grades submitted by lecturers stay hidden from students until approved here
        </p>
      </div>

      {pending.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <div className="w-14 h-14 rounded-2xl bg-secondary mx-auto flex items-center justify-center mb-4">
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
          className="glass rounded-2xl p-5 border-emerald-500/20"
        >
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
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
                className="glass rounded-2xl p-6 flex items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center bg-amber-500/10 text-amber-400 shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-mono font-semibold text-foreground">{group.course_code}</p>
                    <p className="text-sm text-muted-foreground">{group.course_title}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {group.session} · {group.semester} Semester · {group.submitted_count} result(s) submitted
                    </p>
                  </div>
                </div>
                <Button onClick={() => handleApprove(group)} disabled={approvingKey === key}>
                  {approvingKey === key ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <CheckSquare className="w-4 h-4 mr-2" />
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
