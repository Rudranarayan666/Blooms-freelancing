'use client'

import { useState, useTransition } from 'react'
import { Loader2, ShieldPlus } from 'lucide-react'
import { toast } from 'sonner'
import type { AdminRole, AdminUserRecord } from '@/shared/types/commerce'
import { saveAdminUserAction, toggleAdminUserAction } from '@/frontend/lib/admin-api'
import { Button } from '@/frontend/components/ui/button'
import { Input } from '@/frontend/components/ui/input'
import { Label } from '@/frontend/components/ui/label'
import { Switch } from '@/frontend/components/ui/switch'

export function AdminUsersPanel({ users }: { users: AdminUserRecord[] }) {
  const [pending, startTransition] = useTransition()
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [role, setRole] = useState<AdminRole>('staff')
  const [password, setPassword] = useState('')

  function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    startTransition(async () => {
      const res = await saveAdminUserAction({ username, displayName, role, password })
      if (res.ok) {
        toast.success(res.message)
        setUsername('')
        setDisplayName('')
        setPassword('')
      } else {
        toast.error(res.message)
      }
    })
  }

  function handleToggle(targetUsername: string, active: boolean) {
    startTransition(async () => {
      const res = await toggleAdminUserAction(targetUsername, active)
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
    })
  }

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="text-sm font-semibold text-foreground">Admin Login Accounts (Owner Only)</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Your primary admin login has full access to every page. Use this panel to add team logins.
        Admin accounts can change catalog, prices, charges, refunds and all settings. Staff accounts
        can handle orders, stock and reviews but cannot see cost prices or change settings.
      </p>

      <form onSubmit={handleCreate} className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rb-username" className="text-xs">Username</Label>
          <Input
            id="rb-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="e.g. studio_staff"
            required
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rb-display" className="text-xs">Display Name</Label>
          <Input
            id="rb-display"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Florist Operations"
            required
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rb-role" className="text-xs">Role</Label>
          <select
            id="rb-role"
            value={role}
            onChange={(e) => setRole(e.target.value as AdminRole)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="staff">Staff (Orders, Stock &amp; Reviews only)</option>
            <option value="admin">Admin (Everything except login accounts)</option>
            <option value="owner">Owner (Full studio control + login accounts)</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rb-pass" className="text-xs">Password (min 10 chars)</Label>
          <Input
            id="rb-pass"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Strong unique password"
            minLength={10}
            required
          />
        </div>
        <div className="sm:col-span-2 flex justify-end">
          <Button type="submit" size="sm" disabled={pending} className="gap-1.5">
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldPlus className="h-3.5 w-3.5" />}
            Create / Update Staff Account
          </Button>
        </div>
      </form>

      {users.length > 0 && (
        <ul className="mt-4 divide-y divide-border text-xs">
          {users.map((u) => (
            <li key={u.id} className="flex items-center justify-between py-2.5">
              <div>
                <span className="font-semibold text-foreground">{u.displayName}</span>{' '}
                <span className="text-muted-foreground">(@{u.username})</span>
                <span className="ml-2 rounded-full bg-blush px-2 py-0.5 text-[10px] font-semibold uppercase text-plum">
                  {u.role}
                </span>
              </div>
              <Switch
                checked={u.active}
                disabled={pending}
                onCheckedChange={(val) => handleToggle(u.username, val)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
