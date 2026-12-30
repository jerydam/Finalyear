/**
 * Academic rules shared by every page.
 * Mirrors backend/app/utils/grading.py. Change a boundary there and here
 * together. Keeping one copy on the frontend matters: pages used to disagree
 * about whether a D was a pass.
 */

import type { ResultRecord, SemesterResult } from '@/lib/api'

export const MAX_GPA = 5

/** Marks available for each part of a score. The database enforces them too. */
export const CA_MAX = 40
export const EXAM_MAX = 60

/** A mark as it is written on paper: 28, 27.5, or a dash when not recorded. */
export function formatMark(mark: number | null): string {
  return mark === null ? '—' : String(mark)
}

export const GRADE_SCALE = [
  { grade: 'A', range: '70–100', points: 5 },
  { grade: 'B', range: '60–69', points: 4 },
  { grade: 'C', range: '50–59', points: 3 },
  { grade: 'D', range: '45–49', points: 2 },
  { grade: 'E', range: '40–44', points: 1 },
  { grade: 'F', range: '0–39', points: 0 },
] as const

/** Any grade that earns grade points is a pass; F earns none. */
export function isPass(grade: string): boolean {
  return grade !== 'F'
}

/** Degree classes, highest first. */
export const DEGREE_CLASSES = [
  { label: 'First Class', short: 'First', min: 4.5 },
  { label: 'Second Class Upper', short: '2nd Upper', min: 3.5 },
  { label: 'Second Class Lower', short: '2nd Lower', min: 2.4 },
  { label: 'Third Class', short: 'Third', min: 1.5 },
  { label: 'Pass', short: 'Pass', min: 0 },
] as const

export type DegreeClass = (typeof DEGREE_CLASSES)[number]

export function classify(cgpa: number): DegreeClass {
  return DEGREE_CLASSES.find(c => cgpa >= c.min) ?? DEGREE_CLASSES[DEGREE_CLASSES.length - 1]
}

/** The class directly above the current one, or null at First Class. */
export function nextClass(cgpa: number): DegreeClass | null {
  const index = DEGREE_CLASSES.indexOf(classify(cgpa))
  return index > 0 ? DEGREE_CLASSES[index - 1] : null
}

export function qualityPoints(results: ResultRecord[]): number {
  return results.reduce((sum, r) => sum + r.grade_point * r.unit_load, 0)
}

/** GPA needed across `remaining` units to finish on `target`. May exceed 5. */
export function requiredGpa(points: number, units: number, remaining: number, target: number): number {
  return (target * (units + remaining) - points) / remaining
}

export function projectedCgpa(points: number, units: number, remaining: number, gpa: number): number {
  return (points + gpa * remaining) / (units + remaining)
}

/** Per-semester GPA with the running CGPA after each one. Expects oldest first. */
export function gpaTrend(semesters: SemesterResult[]) {
  let points = 0
  let units = 0
  return semesters.map(s => {
    points += qualityPoints(s.results)
    units += s.total_units
    return {
      term: `${s.session} ${s.semester}`,
      label: `${s.session.slice(2, 4)}/${s.session.slice(-2)} ${s.semester === 'First' ? '1st' : '2nd'}`,
      gpa: s.gpa,
      cgpa: units ? Math.round((points / units) * 100) / 100 : 0,
    }
  })
}
