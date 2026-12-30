/** Plain wording for the action codes written by backend/app/routers. */
const LABELS: Record<string, string> = {
  USER_CREATED: 'Account created',
  USER_UPDATED: 'Account updated',
  STUDENT_ROSTER_UPLOADED: 'Student roster uploaded',
  LECTURERS_BULK_UPLOADED: 'Lecturers uploaded',
  STUDENT_PASSWORD_RESET: 'Student password reset',
  COURSE_CREATED: 'Course created',
  LECTURER_ASSIGNED: 'Lecturer assigned',
  COURSES_BULK_UPLOADED: 'Courses uploaded',
  RESULTS_APPROVED_AND_PUBLISHED: 'Results approved and published',
}

export function auditLabel(action: string): string {
  if (LABELS[action]) return LABELS[action]
  const words = action.toLowerCase().replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
