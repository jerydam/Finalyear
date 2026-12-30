'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, Copy, FileCheck, Loader2, Printer, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import { api, errorMessage, type StudentResultsResponse, type TranscriptAnchor } from '@/lib/api'
import { classify } from '@/lib/academics'
import { PageError, PageLoading } from '@/components/academic/page-state'
import { Seal } from '@/components/academic/seal'

interface Profile {
  full_name: string
  matric_no: string | null
  department: string | null
  level: string | null
}

export default function TranscriptPage() {
  const [data, setData] = useState<StudentResultsResponse | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [anchor, setAnchor] = useState<TranscriptAnchor | null>(null)
  const [isIssuing, setIsIssuing] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const fetchData = async () => {
      try {
        const supabase = createClient()
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) throw new Error('Your session has expired. Please sign in again.')

        // Matric number and department live in srms_profiles, not in the auth
        // metadata. Row Level Security limits this query to the caller's row.
        const [results, profileRes] = await Promise.all([
          api.get<StudentResultsResponse>('/api/student/results'),
          supabase
            .from('srms_profiles')
            .select('full_name, matric_no, department, level')
            .eq('id', session.user.id)
            .single(),
        ])
        if (profileRes.error) throw new Error(profileRes.error.message)
        setProfile(profileRes.data as Profile)
        setData(results)
      } catch (err: unknown) {
        const message = errorMessage(err, 'Failed to load transcript')
        setError(message)
        toast.error(message)
      }
    }
    fetchData()
  }, [])

  const handleIssueCode = async () => {
    setIsIssuing(true)
    try {
      const issued = await api.post<TranscriptAnchor>('/api/student/transcript/anchor')
      setAnchor(issued)
      toast.success(
        issued.already_issued ? 'Your results are unchanged, so this is your existing code.' : 'Verification code issued.'
      )
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Could not issue verification code'))
    } finally {
      setIsIssuing(false)
    }
  }

  const copyDigest = async () => {
    if (!anchor) return
    try {
      await navigator.clipboard.writeText(anchor.digest)
      setCopied(true)
      toast.success('Verification code copied')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Could not copy. Select the code and copy it manually.')
    }
  }

  if (error) return <PageError title="Could not load your transcript" detail={error} />
  if (!data || !profile) return <PageLoading label="Preparing your transcript…" />

  const courseCount = data.semesters.reduce((n, s) => n + s.results.length, 0)

  if (courseCount === 0) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <h1 className="text-3xl font-extrabold">Transcript</h1>
        <div className="panel rounded-xl p-12 text-center">
          <FileCheck className="mx-auto mb-4 size-8 text-muted-foreground" />
          <p className="font-semibold">No records available</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Your transcript will be ready once results are approved and published.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-3xl font-extrabold">Transcript</h1>
          <p className="mt-1 text-muted-foreground">
            {anchor ? 'Sealed. Share the code so anyone can check it.' : 'Issue a code to seal this transcript, then print or share it.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {!anchor && (
            <Button onClick={handleIssueCode} disabled={isIssuing}>
              {isIssuing ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
              {isIssuing ? 'Issuing…' : 'Issue verification code'}
            </Button>
          )}
          <Button variant={anchor ? 'default' : 'outline'} onClick={() => window.print()}>
            <Printer /> Print or save as PDF
          </Button>
        </div>
      </div>

      <article className="panel relative overflow-hidden rounded-xl p-6 sm:p-10 print:overflow-visible print:px-2 print:py-0">
        <div className="flex items-start justify-between gap-6 border-b-2 border-primary pb-6">
          <div>
            <p className="display text-2xl font-bold sm:text-3xl">Academic Transcript</p>
            <p className="mt-4 text-xl font-semibold">{profile.full_name}</p>
            <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
              {[
                ['Matric number', profile.matric_no],
                ['Department', profile.department],
                ['Level', profile.level],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-semibold">{value || 'Not recorded'}</dd>
                </div>
              ))}
            </dl>
          </div>
          {anchor ? (
            <Seal digest={anchor.digest} className="size-24 shrink-0 text-gold-strong animate-in fade-in zoom-in-75 duration-700 motion-reduce:animate-none sm:size-36" />
          ) : (
            <div className="flex size-24 shrink-0 items-center justify-center rounded-full border border-dashed border-input text-center text-xs text-muted-foreground sm:size-36">
              Not sealed
            </div>
          )}
        </div>

        <dl className="grid grid-cols-3 gap-4 border-b py-6">
          {[
            ['CGPA', `${data.cgpa.toFixed(2)} / 5.00`],
            ['Units', data.total_units],
            ['Class of degree', classify(data.cgpa).label],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="display mt-0.5 font-bold sm:text-xl">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <th className="py-3 pr-3 font-semibold">Course</th>
                <th className="px-3 py-3 text-right font-semibold">Units</th>
                <th className="px-3 py-3 text-right font-semibold">Score</th>
                <th className="px-3 py-3 text-center font-semibold">Grade</th>
                <th className="py-3 pl-3 text-right font-semibold">Points</th>
              </tr>
            </thead>
            {data.semesters.map(s => (
              <tbody key={`${s.session}-${s.semester}`}>
                <tr className="bg-secondary/70">
                  <th colSpan={3} className="px-3 py-2 text-left font-semibold">{s.session}, {s.semester} Semester</th>
                  <td colSpan={2} className="px-3 py-2 text-right font-semibold tabular-nums">GPA {s.gpa.toFixed(2)}</td>
                </tr>
                {s.results.map(r => (
                  <tr key={r.result_id} className="border-b last:border-0">
                    <td className="py-2 pr-3"><span className="mr-3 font-semibold">{r.course_code}</span>{r.course_title}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.unit_load}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.score.toFixed(1)}</td>
                    <td className="px-3 py-2 text-center font-semibold">{r.letter_grade}</td>
                    <td className="py-2 pl-3 text-right tabular-nums">{r.grade_point * r.unit_load}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>

        <footer className="mt-6 border-t-2 border-primary pt-5 text-sm">
          {anchor ? (
            <>
              <div className="flex items-center justify-between gap-4">
                <p className="font-semibold">Verification code</p>
                <Button variant="outline" size="sm" onClick={copyDigest} className="print:hidden">
                  {copied ? <CheckCircle2 /> : <Copy />} {copied ? 'Copied' : 'Copy code'}
                </Button>
              </div>
              <p className="mt-1 break-all font-mono text-xs">{anchor.digest}</p>
              <p className="mt-3 text-muted-foreground">
                Issued {new Date(anchor.issued_at).toLocaleString()}. Check it at {window.location.host}/verify.{' '}
                {anchor.chain_tx_hash
                  ? `Also anchored on ${anchor.chain_network ?? 'a blockchain'}, transaction `
                  : 'Held in the institution’s own record; not anchored on a blockchain.'}
                {anchor.chain_tx_hash && <span className="break-all font-mono text-xs">{anchor.chain_tx_hash}</span>}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">
              Unsealed copy. It has no verification code, so a third party cannot confirm it.
            </p>
          )}
        </footer>
      </article>
    </div>
  )
}
