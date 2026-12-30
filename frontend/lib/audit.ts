import type { AuditLogRecord } from '@/lib/api'

/** Plain wording for the action codes written by the API and the database triggers. */
const LABELS: Record<string, string> = {
  USER_SIGNED_IN: 'Signed in',
  USER_CREATED: 'Account created',
  USER_UPDATED: 'Account updated',
  STUDENT_ROSTER_UPLOADED: 'Student roster uploaded',
  LECTURERS_BULK_UPLOADED: 'Lecturers uploaded',
  STUDENT_PASSWORD_RESET: 'Student password reset',
  COURSE_CREATED: 'Course created',
  LECTURER_ASSIGNED: 'Lecturer assigned',
  COURSES_BULK_UPLOADED: 'Courses uploaded',
  GRADE_ENTERED: 'Grade entered',
  GRADE_CHANGED: 'Grade changed',
  GRADE_DELETED: 'Grade deleted',
  RESULTS_APPROVED_AND_PUBLISHED: 'Results approved and published',
  RESULTS_RETURNED: 'Results rejected',
  RESULTS_RESUBMITTED: 'Results resubmitted',
  RESULTS_REOPENED: 'Published results reopened',
  RESULTS_FINGERPRINTED: 'Results fingerprint recorded',
}

export function auditLabel(action: string): string {
  if (LABELS[action]) return LABELS[action]
  const words = action.toLowerCase().replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const MARKS = [['ca_score', 'CA'], ['exam_score', 'exam'], ['score', 'total'], ['letter_grade', 'grade']] as const

/** The marks in one line, showing old → new where a value changed. */
function describeMarks(before: AuditLogRecord['old_value'], after: AuditLogRecord['new_value']): string {
  return MARKS.flatMap(([key, label]) => {
    const old = before?.[key] ?? null
    const now = after?.[key] ?? null
    if (before && after) return old === now ? [] : [`${label} ${old ?? 'none'} → ${now ?? 'none'}`]
    const value = now ?? old
    return value === null ? [] : [`${label} ${value}`]
  }).join(', ')
}

/** What an entry is about and what changed, in words where we have them. */
export function auditDetail({ action, target_id, old_value, new_value }: AuditLogRecord): { target: string | null; detail: string } {
  const facts = new_value ?? old_value ?? {}
  if (action.startsWith('GRADE_') && facts.course_code) {
    return {
      target: `${facts.matric_no ?? 'No matric number'}, ${facts.course_code}`,
      detail: `${describeMarks(old_value, new_value)} (${facts.session} ${facts.semester})`,
    }
  }
  if (action === 'USER_SIGNED_IN') return { target: null, detail: `${facts.email}, ${facts.role}` }
  if (action.startsWith('RESULTS_') && facts.approval_status) {
    const count = `${facts.record_count} result${facts.record_count === 1 ? '' : 's'}`
    return {
      target: `${facts.course_code}, ${facts.session} ${facts.semester}`,
      detail: facts.reason ? `${count}. Reason: ${facts.reason}` : count,
    }
  }
  if (action === 'RESULTS_FINGERPRINTED' && facts.session) {
    return {
      target: `${facts.course_code}, ${facts.session} ${facts.semester}`,
      detail: `${String(facts.sha256_digest).slice(0, 16)}…${facts.chain_tx_hash ? ', sent to the blockchain' : ', not on a blockchain'}`,
    }
  }
  return { target: target_id, detail: new_value ? JSON.stringify(new_value) : '—' }
}
