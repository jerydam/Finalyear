'use client'

import { useState } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Shield,
  Search,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowLeft,
  Hash,
  User,
  GraduationCap,
  Info,
  Link as LinkIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, api, errorMessage, type TranscriptVerificationResponse } from '@/lib/api'
import { cn } from '@/lib/utils'

type VerificationState = 'idle' | 'loading' | 'success' | 'error'

const DIGEST_PATTERN = /^[a-fA-F0-9]{64}$/

export default function VerifyPage() {
  const [verificationState, setVerificationState] = useState<VerificationState>('idle')
  const [hashInput, setHashInput] = useState('')
  const [result, setResult] = useState<TranscriptVerificationResponse | null>(null)
  const [failureReason, setFailureReason] = useState('')

  const trimmedHash = hashInput.trim()
  const isWellFormed = DIGEST_PATTERN.test(trimmedHash)

  const handleVerify = async () => {
    if (!isWellFormed) return

    setVerificationState('loading')
    setFailureReason('')

    try {
      // The only unauthenticated call in the app — a third party verifying a
      // transcript has no account here.
      setResult(
        await api.get<TranscriptVerificationResponse>(
          `/api/public/verify/${trimmedHash.toLowerCase()}`,
          { skipAuth: true }
        )
      )
      setVerificationState('success')
    } catch (err: unknown) {
      setFailureReason(
        err instanceof ApiError && err.status === 404
          ? 'No academic record matches this verification code.'
          : errorMessage(err, 'Could not reach the verification service.')
      )
      setVerificationState('error')
    }
  }

  const resetVerification = () => {
    setVerificationState('idle')
    setHashInput('')
    setResult(null)
    setFailureReason('')
  }

  return (
    <div className="min-h-screen relative overflow-hidden">
      {/* Background effects */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 right-1/4 w-96 h-96 bg-primary/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/3 left-1/4 w-80 h-80 bg-indigo-600/10 rounded-full blur-3xl" />
      </div>

      {/* Navigation */}
      <nav className="relative z-10 border-b border-border/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link href="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center">
                <Shield className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-semibold text-foreground">ResultChain</span>
            </Link>
            <Button asChild variant="outline">
              <Link href="/login">Sign In</Link>
            </Button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-20">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-8"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to home
        </Link>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-12"
        >
          <div className="w-16 h-16 rounded-2xl gradient-primary flex items-center justify-center mx-auto mb-6 glow-primary">
            <Shield className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-foreground mb-4">
            Verify Academic Records
          </h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto text-pretty">
            Enter the verification code from a transcript to confirm the record was issued by
            this institution and has not been altered since.
          </p>
        </motion.div>

        <AnimatePresence mode="wait">
          {verificationState === 'idle' && (
            <motion.div
              key="form"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="glass rounded-2xl p-6 sm:p-8 space-y-6"
            >
              <div className="space-y-2">
                <Label htmlFor="hash" className="text-foreground">
                  Verification Code
                </Label>
                <div className="relative">
                  <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    id="hash"
                    type="text"
                    value={hashInput}
                    onChange={(e) => setHashInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleVerify()}
                    placeholder="7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069"
                    className="pl-11 h-12 bg-secondary border-border font-mono text-sm"
                  />
                </div>
                <p className="text-sm text-muted-foreground">
                  The 64-character code printed on the transcript. Ask the record holder for it —
                  records cannot be looked up by name or matric number.
                </p>
                {trimmedHash !== '' && !isWellFormed && (
                  <p className="text-sm text-amber-400">
                    A verification code is exactly 64 hexadecimal characters.
                  </p>
                )}
              </div>

              <Button
                onClick={handleVerify}
                disabled={!isWellFormed}
                className="w-full h-12 gradient-primary text-white border-0"
              >
                <Search className="w-5 h-5 mr-2" />
                Verify Record
              </Button>
            </motion.div>
          )}

          {verificationState === 'loading' && (
            <motion.div
              key="loading"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass rounded-2xl p-12 text-center"
            >
              <Loader2 className="w-16 h-16 text-primary animate-spin mx-auto mb-6" />
              <h3 className="text-xl font-semibold text-foreground mb-2">Verifying Record</h3>
              <p className="text-muted-foreground">Looking up the verification code…</p>
            </motion.div>
          )}

          {verificationState === 'success' && result && (
            <motion.div
              key="success"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="space-y-6"
            >
              {/* Success Banner */}
              <div className="glass rounded-2xl p-6 border-emerald-500/30 bg-emerald-500/5">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-emerald-500 mb-1">
                      Verification Successful
                    </h3>
                    <p className="text-muted-foreground">
                      This record was issued by this institution and matches the code exactly.
                    </p>
                  </div>
                </div>
              </div>

              {/* Verification Details */}
              <div className="glass rounded-2xl p-6">
                <h4 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                  <Shield className="w-5 h-5 text-primary" />
                  Verification Details
                </h4>
                <div className="space-y-4 text-sm">
                  <div className="p-3 rounded-lg bg-secondary/50">
                    <p className="text-muted-foreground mb-1">Issued</p>
                    <p className="font-medium text-foreground">
                      {new Date(result.issued_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-secondary/50">
                    <p className="text-muted-foreground mb-1">Verification Code</p>
                    <p className="font-mono text-xs text-foreground break-all">{result.digest}</p>
                  </div>
                  <div
                    className={cn(
                      'p-3 rounded-lg flex items-start gap-2',
                      result.chain_confirmed_at
                        ? 'bg-emerald-500/5 border border-emerald-500/20'
                        : 'bg-secondary/50'
                    )}
                  >
                    {result.chain_confirmed_at ? (
                      <LinkIcon className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                    ) : (
                      <Info className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-muted-foreground mb-1">Record Integrity</p>
                      <p className="font-medium text-foreground">{result.chain_status}</p>

                      {result.chain_confirmed_at && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Anchored on-chain {new Date(result.chain_confirmed_at).toLocaleString()}
                          {result.chain_network ? ` · ${result.chain_network}` : ''}
                        </p>
                      )}

                      {result.chain_tx_hash && (
                        <p className="font-mono text-xs text-muted-foreground mt-1 break-all">
                          {result.chain_tx_hash}
                        </p>
                      )}

                      {/* Lets a verifier confirm independently, without taking
                          this page's word for it — the point of anchoring. */}
                      {result.chain_explorer_url && (
                        <a
                          href={result.chain_explorer_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline mt-2"
                        >
                          <LinkIcon className="w-3.5 h-3.5" />
                          Check this yourself on the block explorer
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Student Information */}
              <div className="glass rounded-2xl p-6">
                <h4 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                  <User className="w-5 h-5 text-primary" />
                  Record Holder
                </h4>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Full Name</p>
                    <p className="font-medium text-foreground">{result.full_name}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Matriculation Number</p>
                    <p className="font-mono font-medium text-foreground">
                      {result.matric_no ?? '—'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Academic Summary */}
              <div className="glass rounded-2xl p-6">
                <h4 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-primary" />
                  Attested Results
                </h4>
                <div className="grid sm:grid-cols-3 gap-4 mb-6">
                  <div className="p-4 rounded-xl bg-primary/10 border border-primary/20 text-center">
                    <p className="text-sm text-muted-foreground mb-1">CGPA</p>
                    <p className="text-3xl font-bold text-gradient-primary">
                      {result.cgpa.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-secondary/50 text-center">
                    <p className="text-sm text-muted-foreground mb-1">Total Units</p>
                    <p className="text-3xl font-bold text-foreground">{result.total_units}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-secondary/50 text-center">
                    <p className="text-sm text-muted-foreground mb-1">Courses</p>
                    <p className="text-3xl font-bold text-foreground">{result.record_count}</p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-secondary/30">
                        <th className="text-left py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Course</th>
                        <th className="text-left py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Term</th>
                        <th className="text-center py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Units</th>
                        <th className="text-center py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Grade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.results.map((course, i) => (
                        <tr key={`${course.course_code}-${i}`} className="border-t border-border/30">
                          <td className="py-3 px-4">
                            <span className="font-mono font-medium text-foreground">
                              {course.course_code}
                            </span>
                            <p className="text-xs text-muted-foreground">{course.course_title}</p>
                          </td>
                          <td className="py-3 px-4 text-muted-foreground text-xs">
                            {course.session} · {course.semester}
                          </td>
                          <td className="py-3 px-4 text-center text-foreground">
                            {course.unit_load}
                          </td>
                          <td className="py-3 px-4 text-center font-bold text-foreground">
                            {course.letter_grade}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <Button onClick={resetVerification} variant="outline" className="w-full">
                Verify Another Record
              </Button>
            </motion.div>
          )}

          {verificationState === 'error' && (
            <motion.div
              key="error"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="glass rounded-2xl p-8 text-center border-destructive/30"
            >
              <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-6">
                <XCircle className="w-10 h-10 text-destructive" />
              </div>
              <h3 className="text-xl font-semibold text-foreground mb-2">Verification Failed</h3>
              <p className="text-muted-foreground mb-6 max-w-md mx-auto">{failureReason}</p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Button onClick={resetVerification} variant="outline">
                  Try Again
                </Button>
                <Button asChild>
                  <Link href="/">Return Home</Link>
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Info Section */}
        {verificationState === 'idle' && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="mt-12"
          >
            <h3 className="text-lg font-semibold text-foreground mb-4 text-center">
              How Verification Works
            </h3>
            <div className="grid sm:grid-cols-3 gap-6 text-left">
              <div className="p-4 rounded-xl bg-secondary/30">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center mb-3">
                  <span className="text-sm font-bold text-primary">1</span>
                </div>
                <h4 className="font-medium text-foreground mb-1">Student issues a code</h4>
                <p className="text-sm text-muted-foreground">
                  The code is a fingerprint of their approved results at the moment it was issued.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-secondary/30">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center mb-3">
                  <span className="text-sm font-bold text-primary">2</span>
                </div>
                <h4 className="font-medium text-foreground mb-1">You enter it here</h4>
                <p className="text-sm text-muted-foreground">
                  We look up the exact record that code was issued against.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-secondary/30">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center mb-3">
                  <span className="text-sm font-bold text-primary">3</span>
                </div>
                <h4 className="font-medium text-foreground mb-1">Compare and confirm</h4>
                <p className="text-sm text-muted-foreground">
                  If any grade had been altered, the code would no longer match this record.
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </main>
    </div>
  )
}
