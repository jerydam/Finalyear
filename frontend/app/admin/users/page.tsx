'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Loader2, AlertCircle, UserPlus, Ban, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/page-header'
import { PageLoading } from '@/components/academic/page-state'
import { Pager, TableTools, usePages } from '@/components/data-tools'
import { StatusPill } from '@/components/status-pill'
import { Initials } from '@/components/initials'
import { api, errorMessage, type UserCreateResponse, type UserRecord } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [role, setRole] = useState<'student' | 'lecturer' | 'admin'>('student')
  const [department, setDepartment] = useState('')
  const [matricNo, setMatricNo] = useState('')
  const [level, setLevel] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')

  const loadUsers = async () => {
    try {
      setUsers(await api.get<UserRecord[]>('/api/admin/users'))
    } catch (err: unknown) {
      const message = errorMessage(err, 'Failed to load users')
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadUsers()
  }, [])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !fullName) {
      toast.error('Email and full name are required')
      return
    }
    if (role === 'student' && !matricNo) {
      toast.error('Matric number is required for students')
      return
    }

    setSubmitting(true)
    try {
      const result = await api.post<UserCreateResponse>('/api/admin/users', {
        email,
        full_name: fullName,
        role,
        department: department || null,
        matric_no: role === 'student' ? matricNo : null,
        level: level || null,
      })
      toast.success(`Account created. Temporary password: ${result.temporary_password}`)
      setEmail('')
      setFullName('')
      setDepartment('')
      setMatricNo('')
      setLevel('')
      loadUsers()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to create user'))
    } finally {
      setSubmitting(false)
    }
  }

  const toggleActive = async (u: UserRecord) => {
    try {
      await api.patch<UserRecord>(`/api/admin/users/${u.id}`, { is_active: !u.is_active })
      toast.success(`${u.full_name} ${u.is_active ? 'deactivated' : 'reactivated'}`)
      loadUsers()
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'Failed to update user'))
    }
  }

  const needle = query.trim().toLowerCase()
  const paged = usePages(users.filter(u =>
    (roleFilter === 'all' || u.role === roleFilter) &&
    [u.full_name, u.email, u.matric_no ?? ''].some(v => v.toLowerCase().includes(needle))
  ))

  if (loading) return <PageLoading label="Loading users…" />

  return (
    <div className="space-y-6">
      <PageHeader title="Users" description="Every student, lecturer and administrator account.">
        <Button onClick={() => setFormOpen(!formOpen)} aria-expanded={formOpen} variant={formOpen ? 'outline' : 'default'}>
          <UserPlus /> {formOpen ? 'Close form' : 'Create account'}
        </Button>
      </PageHeader>

      {formOpen && (
      <motion.form
        onSubmit={handleCreate}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="panel rounded-xl p-6 space-y-4"
      >
        <h2 className="font-semibold text-foreground flex items-center gap-2">
          <UserPlus className="w-4 h-4" /> Create Account
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@university.edu.ng" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="full_name">Full Name</Label>
            <Input id="full_name" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Full name" />
          </div>
          <div className="space-y-2">
            <Label>Role</Label>
            <Select value={role} onValueChange={(v) => setRole(v as typeof role)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="student">Student</SelectItem>
                <SelectItem value="lecturer">Lecturer</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="department">Department</Label>
            <Input id="department" value={department} onChange={e => setDepartment(e.target.value)} placeholder="Computer Science" />
          </div>
          {role === 'student' && (
            <>
              <div className="space-y-2">
                <Label htmlFor="matric_no">Matric Number</Label>
                <Input id="matric_no" value={matricNo} onChange={e => setMatricNo(e.target.value)} placeholder="CSC/2022/001" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="level">Level</Label>
                <Input id="level" value={level} onChange={e => setLevel(e.target.value)} placeholder="400" />
              </div>
            </>
          )}
        </div>
        <Button type="submit" disabled={submitting}>
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
          Create Account
        </Button>
      </motion.form>
      )}

      {error ? (
        <div className="flex flex-col items-center justify-center min-h-[30vh] gap-4">
          <AlertCircle className="w-8 h-8 text-foreground" />
          <p className="text-muted-foreground text-sm">{error}</p>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="panel rounded-xl overflow-hidden">
          <TableTools
            query={query}
            onQuery={setQuery}
            placeholder="Search name, email or matric number"
            value={roleFilter}
            onValue={setRoleFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'student', label: 'Students' },
              { value: 'lecturer', label: 'Lecturers' },
              { value: 'admin', label: 'Admins' },
            ]}
          />
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Matric No.</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.visible.map(u => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <span className="flex items-center gap-3">
                        <Initials name={u.full_name} />
                        <span>
                          <span className="block font-semibold">{u.full_name}</span>
                          <span className="block text-xs text-muted-foreground">{u.email}</span>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="capitalize">{u.role}</TableCell>
                    <TableCell>{u.department || '—'}</TableCell>
                    <TableCell>{u.matric_no || '—'}</TableCell>
                    <TableCell>
                      <StatusPill tone={u.is_active ? 'good' : 'bad'}>{u.is_active ? 'Active' : 'Deactivated'}</StatusPill>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => toggleActive(u)}>
                        {u.is_active ? <Ban className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                        {u.is_active ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {paged.total === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">No accounts match.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Pager {...paged} />
        </motion.div>
      )}
    </div>
  )
}
