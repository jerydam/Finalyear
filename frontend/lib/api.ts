/**
 * Backend API client
 * ──────────────────
 * The single place that knows how to talk to the FastAPI backend: base URL,
 * bearer token, body encoding, and error shape. Pages should never call
 * `fetch` against the API directly — that's how the three divergent
 * `authedFetch` helpers this replaced drifted apart.
 *
 * Client components only: the token comes from the browser Supabase session.
 */

import { createClient } from '@/lib/supabase/client'

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8001'

// ─── Errors ───────────────────────────────────────────────────────────────────

/** Carries the HTTP status so callers can branch on it (e.g. 404 vs 500). */
export class ApiError extends Error {
  readonly status: number
  readonly detail: unknown

  constructor(message: string, status: number, detail: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

/**
 * FastAPI reports failures as `detail`, which is a string for HTTPException
 * but an array of `{loc, msg}` objects for 422 request-validation errors.
 * The previous client read `error.message`, so every backend error surfaced
 * to users as a bare status code.
 */
function extractMessage(body: unknown, status: number): string {
  if (typeof body === 'object' && body !== null && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail

    if (typeof detail === 'string' && detail.trim() !== '') {
      return detail
    }

    if (Array.isArray(detail)) {
      const parts = detail
        .map(item => {
          if (typeof item !== 'object' || item === null) return null
          const { loc, msg } = item as { loc?: unknown[]; msg?: string }
          if (!msg) return null
          const field = Array.isArray(loc) ? loc.filter(p => p !== 'body').join('.') : ''
          return field ? `${field}: ${msg}` : msg
        })
        .filter((p): p is string => Boolean(p))

      if (parts.length > 0) return parts.join('; ')
    }
  }

  return `Request failed (${status})`
}

// ─── Client ───────────────────────────────────────────────────────────────────

export interface RequestOptions {
  /** Appended as a query string. Undefined and null values are dropped. */
  params?: Record<string, string | number | boolean | undefined | null>
  /** Skip the Authorization header — for unauthenticated endpoints like /verify. */
  skipAuth?: boolean
  signal?: AbortSignal
}

function buildUrl(path: string, params?: RequestOptions['params']): string {
  const url = `${API_BASE_URL}${path}`
  if (!params) return url

  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.append(key, String(value))
    }
  }

  const query = search.toString()
  return query ? `${url}?${query}` : url
}

class ApiClient {
  private async authHeader(): Promise<Record<string, string>> {
    const supabase = createClient()
    const { data: { session } } = await supabase.auth.getSession()

    if (!session) {
      throw new ApiError('Your session has expired — please sign in again.', 401, null)
    }

    return { Authorization: `Bearer ${session.access_token}` }
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    options: RequestOptions = {}
  ): Promise<T> {
    const { params, skipAuth = false, signal } = options
    const headers: Record<string, string> = {}

    if (!skipAuth) {
      Object.assign(headers, await this.authHeader())
    }

    // FormData must set its own Content-Type so the multipart boundary is
    // included — setting it manually produces an unparseable request body.
    const isFormData = body instanceof FormData
    if (body !== undefined && !isFormData) {
      headers['Content-Type'] = 'application/json'
    }

    let response: Response
    try {
      response = await fetch(buildUrl(path, params), {
        method,
        headers,
        body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
        signal,
      })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err
      throw new ApiError(
        'Could not reach the server. Check your connection and try again.',
        0,
        err
      )
    }

    if (!response.ok) {
      const errorBody = await response.json().catch(() => null)
      throw new ApiError(extractMessage(errorBody, response.status), response.status, errorBody)
    }

    if (response.status === 204) return undefined as T

    return response.json() as Promise<T>
  }

  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('GET', path, undefined, options)
  }

  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('POST', path, body, options)
  }

  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('PUT', path, body, options)
  }

  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('PATCH', path, body, options)
  }

  delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('DELETE', path, undefined, options)
  }

  /** POST a single file as multipart/form-data under the field name `file`. */
  upload<T>(path: string, file: File, options?: RequestOptions): Promise<T> {
    const formData = new FormData()
    formData.append('file', file)
    return this.request<T>('POST', path, formData, options)
  }
}

export const api = new ApiClient()

/** Narrow any thrown value to a message safe to show a user. */
export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof ApiError || err instanceof Error) return err.message
  return fallback
}

// ─── Response types ───────────────────────────────────────────────────────────
// These mirror backend/app/schemas/schemas.py. Field names are snake_case
// because that's what the API actually returns — the previous camelCase
// definitions here matched no endpoint and were never imported.

export interface UserRecord {
  id: string
  email: string
  full_name: string
  role: string
  department: string | null
  matric_no: string | null
  level: string | null
  is_active: boolean
}

export interface UserCreateResponse {
  id: string
  email: string
  role: string
  temporary_password: string
}

export interface CourseRecord {
  course_id: string
  course_code: string
  course_title: string
  unit_load: number
}

export interface UnmatchedLecturer {
  course_code: string
  lecturer_name: string
  reason: string
}

export interface CourseBulkUploadResponse {
  total: number
  courses_created: number
  courses_updated: number
  lecturers_assigned: number
  unmatched: UnmatchedLecturer[]
}

export interface ManualHandoffRecord {
  /** Null for lecturers. */
  matric_no: string | null
  full_name: string
  email: string
  temporary_password: string
  reason: string
}

export interface RosterUploadResponse {
  total: number
  accounts_created: number
  /** Rows skipped because the email or matric number already has an account. */
  already_existed: number
  emails_sent: number
  manual_handoff: ManualHandoffRecord[]
  errors: string[]
}

export interface StudentAccountRecord {
  id: string
  matric_no: string | null
  full_name: string
  email: string
  department: string | null
  level: string | null
  is_active: boolean
  credentials_email_sent: boolean
  credentials_sent_at: string | null
}

export interface ResetPasswordResponse {
  id: string
  email: string
  temporary_password: string
  emailed: boolean
}

export interface PendingResultGroup {
  course_id: string
  course_code: string
  course_title: string
  session: string
  semester: string
  submitted_count: number
  /** Results sent back and not yet resubmitted. Above zero, the batch cannot be approved. */
  returned_count: number
  return_reason: string | null
  /** Names of the people who entered these marks. */
  submitted_by: string[]
}

export interface RejectResultsResponse {
  message: string
  record_count: number
}

/** A batch an admin sent back to the lecturer. */
export interface ReturnedBatchRecord {
  course_id: string
  course_code: string
  course_title: string
  session: string
  semester: string
  returned_count: number
  reason: string
  returned_at: string | null
}

export interface HashAnchorResponse {
  sha256_digest: string
  record_count: number
  status: string
}

export interface ApproveResultsResponse {
  message: string
  course_id: string
  session: string
  semester: string
  record_count: number
  /** SHA-256 over the canonical batch payload, recomputable from published rows. */
  digest: string
  chain_tx_hash: string | null
  chain_network: string | null
  chain_status: string
}

/** An approved batch and its anchoring state. Admin-only: a batch digest covers
 *  a whole cohort, so unlike a student's own transcript code it is never
 *  publicly resolvable. */
export interface ResultBatchAnchorRecord {
  digest: string
  course_id: string
  course_code: string
  session: string
  semester: string
  record_count: number
  approved_by: string | null
  chain_tx_hash: string | null
  chain_network: string | null
  chain_confirmed_at: string | null
  chain_explorer_url: string | null
  chain_status: string
  created_at: string
}

export interface AuditLogRecord {
  id: string
  action: string
  performed_by: string | null
  target_id: string | null
  old_value: Record<string, unknown> | null
  new_value: Record<string, unknown> | null
  timestamp: string
}

export interface ResultRecord {
  result_id: string
  course_code: string
  course_title: string
  unit_load: number
  /** Null for results recorded as a total only. */
  ca_score: number | null
  exam_score: number | null
  score: number
  letter_grade: string
  grade_point: number
}

export interface SemesterResult {
  session: string
  semester: string
  gpa: number
  total_units: number
  results: ResultRecord[]
}

export interface StudentResultsResponse {
  student_id: string
  semesters: SemesterResult[]
  cgpa: number
  total_units: number
}

/** One row of a lecturer's grading table. `result_id` is null when the student
 *  is registered but not yet graded; `is_registered` is false when a grade
 *  exists for a student who never registered. */
export interface CourseRosterEntry {
  student_id: string
  matric_no: string | null
  full_name: string
  is_registered: boolean
  result_id: string | null
  /** Null while `score` is set for results recorded as a total only. */
  ca_score: number | null
  exam_score: number | null
  score: number | null
  letter_grade: string | null
  registration_status: string | null
  approval_status: string | null
  return_reason: string | null
}

export interface GradeEntryResponse {
  result_id: string
  student_id: string
  created: boolean
  old_score: number | null
  old_grade: string | null
  new_score: number
  new_grade: string
  registration_status: string
}

export interface BatchUploadResponse {
  total_processed: number
  mapped_count: number
  pending_vault_count: number
  errors: string[]
}

export interface CourseRegistrationResponse {
  message: string
  session: string
  semester: string
  courses_registered: string[]
  results_matched: number
  skipped: string[]
}

export interface TranscriptAnchor {
  digest: string
  cgpa: number
  total_units: number
  record_count: number
  issued_at: string
  already_issued: boolean
  chain_tx_hash: string | null
  chain_network: string | null
}

export interface VerifiedCourseRecord {
  course_code: string
  course_title: string
  unit_load: number
  score: number
  letter_grade: string
  session: string
  semester: string
}

export interface TranscriptVerificationResponse {
  valid: boolean
  digest: string
  full_name: string
  matric_no: string | null
  cgpa: number
  total_units: number
  record_count: number
  issued_at: string
  results: VerifiedCourseRecord[]
  chain_tx_hash: string | null
  chain_network: string | null
  chain_confirmed_at: string | null
  chain_explorer_url: string | null
  chain_status: string
}
