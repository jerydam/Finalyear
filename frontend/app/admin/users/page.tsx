'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Loader2, AlertCircle, UserPlus, Ban, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="text-muted-foreground text-sm">Loading users…</p>
      </div>
    )
  }

  return (
    <div className="space-y-8 max-w-6xl">
      <div>
        <p className="text-xs font-semibold text-primary uppercase tracking-widest mb-1">Admin Portal</p>
        <h1 className="text-3xl font-bold text-foreground">Users</h1>
        <p className="text-muted-foreground mt-1 text-sm">Create and manage student and lecturer accounts</p>
      </div>

      <motion.form
        onSubmit={handleCreate}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass rounded-2xl p-6 space-y-4"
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
          {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <UserPlus className="w-4 h-4 mr-2" />}
          Create Account
        </Button>
      </motion.form>

      {error ? (
        <div className="flex flex-col items-center justify-center min-h-[30vh] gap-4">
          <AlertCircle className="w-8 h-8 text-rose-500" />
          <p className="text-muted-foreground text-sm">{error}</p>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Matric No.</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map(u => (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">{u.full_name}</TableCell>
                    <TableCell>{u.email}</TableCell>
                    <TableCell className="capitalize">{u.role}</TableCell>
                    <TableCell>{u.department || '—'}</TableCell>
                    <TableCell>{u.matric_no || '—'}</TableCell>
                    <TableCell>
                      <span className={u.is_active ? 'text-emerald-400' : 'text-rose-400'}>
                        {u.is_active ? 'Active' : 'Deactivated'}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => toggleActive(u)}>
                        {u.is_active ? <Ban className="w-4 h-4 mr-1.5" /> : <CheckCircle2 className="w-4 h-4 mr-1.5" />}
                        {u.is_active ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </motion.div>
      )}
    </div>
  )
}
