import Link from 'next/link'
import { ArrowRight, Check, ClipboardCheck, GraduationCap, Minus, PenLine, ScanSearch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { GearArt } from '@/components/gear-art'
import { SiteFooter, SiteHeader } from '@/components/site-header'
import { TamperDemo } from '@/components/academic/tamper-demo'

const JOURNEY = [
  { who: 'Lecturer', icon: PenLine, what: 'Enters or uploads scores', detail: 'Letter grades are worked out automatically. Lecturers can only grade the courses assigned to them.' },
  { who: 'Administrator', icon: ClipboardCheck, what: 'Approves the batch', detail: 'Scores stay hidden from students until approval, and each approved batch is hashed with SHA-256.' },
  { who: 'Student', icon: GraduationCap, what: 'Sees the result', detail: 'GPA, CGPA and class of degree update at once. The student can then issue a verification code.' },
  { who: 'Employer', icon: ScanSearch, what: 'Checks the code', detail: 'No account and no letter to the registry. The code shows exactly what was certified.' },
]

const ACCESS: { action: string; roles: [boolean, boolean, boolean, boolean] }[] = [
  { action: 'View own published results', roles: [true, false, false, false] },
  { action: 'Issue a transcript verification code', roles: [true, false, false, false] },
  { action: 'Enter scores (lecturers: assigned courses only)', roles: [false, true, true, false] },
  { action: 'Approve and publish results', roles: [false, false, true, false] },
  { action: 'Read the audit log', roles: [false, false, true, false] },
  { action: 'Verify a transcript by its code', roles: [true, true, true, true] },
]

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-sidebar">
      <div className="relative isolate overflow-hidden border-b bg-sidebar text-white">
        <GearArt className="pointer-events-none absolute -right-40 -top-32 -z-10 size-[52rem] text-sidebar-ring/10 lg:text-sidebar-ring/25" />
        <SiteHeader home />
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:px-8 lg:pb-28 lg:pt-20">
          <div>
            <h1 className="text-4xl font-black leading-[1.05] text-balance sm:text-5xl xl:text-6xl">
              Results you can trust, transcripts anyone can check
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/85">
              ResultChain takes a result from the lecturer&apos;s score sheet to a sealed transcript.
              Change one mark and the verification code no longer matches.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-12 bg-gold px-6 text-base text-primary-foreground hover:bg-gold/90">
                <Link href="/login">Sign in to the portal <ArrowRight /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 border-white/40 bg-transparent px-6 text-base text-white hover:bg-white/10 hover:text-white">
                <Link href="/verify">Verify a transcript</Link>
              </Button>
            </div>
          </div>
          <div className="text-foreground"><TamperDemo /></div>
        </section>
      </div>

      <main>
        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <h2 className="max-w-xl text-3xl font-extrabold text-balance sm:text-4xl">
            Four people handle every result
          </h2>
          <ol className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {JOURNEY.map((step, i) => (
              <li key={step.who} className="relative">
                {i < JOURNEY.length - 1 && (
                  <span aria-hidden="true" className="absolute left-16 right-0 top-7 hidden h-0.5 bg-gold/50 lg:-right-8 lg:block" />
                )}
                <span className="relative flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground ring-8 ring-sidebar">
                  <step.icon className="size-6" aria-hidden="true" />
                </span>
                <p className="mt-6 text-sm font-semibold text-gold-strong">{step.who}</p>
                <h3 className="mt-1 text-xl font-bold">{step.what}</h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{step.detail}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-background">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.7fr] lg:gap-16 lg:px-8">
            <div>
              <h2 className="text-3xl font-extrabold sm:text-4xl">Who can do what</h2>
              <p className="mt-5 leading-relaxed text-muted-foreground">
                Access is checked in the interface, again in the API, and once more by Row Level
                Security in the database. Sensitive actions such as approvals are written to the
                audit log.
              </p>
            </div>
            <div className="panel overflow-x-auto rounded-xl">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b bg-surface-hover text-left">
                    <th scope="col" className="px-5 py-3.5 font-semibold">Action</th>
                    {['Student', 'Lecturer', 'Admin', 'Public'].map(role => (
                      <th key={role} scope="col" className="px-3 py-3.5 text-center font-semibold">{role}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ACCESS.map(row => (
                    <tr key={row.action}>
                      <th scope="row" className="px-5 py-3.5 text-left font-normal">{row.action}</th>
                      {row.roles.map((allowed, i) => (
                        <td key={i} className="px-3 py-3.5">
                          {allowed ? (
                            <Check aria-label="Yes" className="mx-auto size-5 text-success" strokeWidth={2.75} />
                          ) : (
                            <Minus aria-label="No" className="mx-auto size-4 text-input" />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
