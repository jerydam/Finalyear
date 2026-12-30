import Link from 'next/link'
import { ArrowRight, Check, Minus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Seal } from '@/components/academic/seal'
import { TamperDemo } from '@/components/academic/tamper-demo'

const LOGO_DIGEST = '3f8a1c5e7b2d9046a1c3e5f70918273645546372819abcde0f1e2d3c4b5a6978'

const JOURNEY = [
  { who: 'Lecturer', what: 'Enters or uploads scores', detail: 'Letter grades are worked out automatically. Lecturers can only grade the courses assigned to them.' },
  { who: 'Administrator', what: 'Approves the batch', detail: 'Scores stay hidden from students until approval, and each approved batch is hashed with SHA-256.' },
  { who: 'Student', what: 'Sees the result', detail: 'GPA, CGPA and class of degree update at once. The student can then issue a verification code.' },
  { who: 'Employer', what: 'Checks the code', detail: 'No account and no letter to the registry. The code shows exactly what was certified.' },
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
    <div className="min-h-screen">
      <header className="mx-auto flex h-18 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <Seal digest={LOGO_DIGEST} className="size-9 [&_path]:stroke-[1.6] text-primary" />
          <span className="display text-lg font-bold">ResultChain</span>
        </Link>
        <nav className="flex items-center gap-2 sm:gap-4">
          <Button asChild variant="ghost" className="hidden sm:inline-flex">
            <Link href="/verify">Verify a transcript</Link>
          </Button>
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-20 pt-10 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:gap-16 lg:px-8 lg:pb-28 lg:pt-16">
          <div>
            <h1 className="text-4xl font-extrabold leading-[1.05] text-balance sm:text-5xl xl:text-6xl">
              Change one mark, and the seal breaks.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted-foreground">
              ResultChain manages student results from score entry to transcript. Every transcript
              carries a code calculated from its own grades, so any alteration shows.
            </p>
            <p className="mt-4 max-w-lg font-medium">
              Try it: move a score on the sample slip and watch the code and its seal change.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-12 px-6 text-base">
                <Link href="/login">
                  View my results <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 px-6 text-base">
                <Link href="/verify">Verify a transcript</Link>
              </Button>
            </div>
          </div>
          <TamperDemo />
        </section>

        <section className="bg-sidebar text-sidebar-foreground">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
            <h2 className="max-w-xl text-3xl font-bold text-balance sm:text-4xl">
              A result passes through four hands before anyone relies on it.
            </h2>
            <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0">
              {JOURNEY.map((step, i) => (
                <li key={step.who} className="lg:border-l lg:border-sidebar-border lg:px-6 lg:first:border-l-0 lg:first:pl-0">
                  <p className="text-sm text-sidebar-ring">
                    {i + 1}. {step.who}
                  </p>
                  <h3 className="mt-2 text-lg font-semibold">{step.what}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-sidebar-foreground/75">{step.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.7fr] lg:gap-16">
            <div>
              <h2 className="text-3xl font-bold text-balance">Who can do what</h2>
              <p className="mt-4 leading-relaxed text-muted-foreground">
                Access is checked in the interface, again in the API, and once more by Row Level
                Security in the database. Sensitive actions such as grade changes and approvals
                are written to the audit log.
              </p>
            </div>
            <div className="panel overflow-x-auto rounded-xl">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b text-left">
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
                            <Check aria-label="Yes" className="mx-auto size-5 text-primary" strokeWidth={2.75} />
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

      <footer className="border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-sm text-muted-foreground sm:px-6 lg:px-8">
          <span>ResultChain, an online student result management system</span>
          <Link href="/verify" className="font-medium text-primary hover:underline">Verify a transcript</Link>
        </div>
      </footer>
    </div>
  )
}
