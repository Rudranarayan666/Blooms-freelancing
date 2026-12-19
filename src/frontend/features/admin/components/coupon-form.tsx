'use client'

import { useState, useTransition } from 'react'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/frontend/components/ui/dialog'
import { Input } from '@/frontend/components/ui/input'
import { Label } from '@/frontend/components/ui/label'
import { Switch } from '@/frontend/components/ui/switch'
import { Button } from '@/frontend/components/ui/button'
import { saveCouponAction, toggleCouponAction } from '@/frontend/lib/admin-api'
import type { CouponRecord } from '@/shared/types/commerce'

export function CouponForm({
  coupon,
  trigger,
}: {
  coupon?: CouponRecord
  trigger?: React.ReactElement
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [discountType, setDiscountType] = useState<'percent' | 'flat'>(
    coupon?.discountType ?? 'percent',
  )
  const [active, setActive] = useState(coupon?.active ?? true)

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const maxDiscRaw = String(fd.get('maxDiscountAmount') || '').trim()
    const limitRaw = String(fd.get('usageLimit') || '').trim()
    startTransition(async () => {
      const res = await saveCouponAction({
        code: coupon?.code || String(fd.get('code') || '').trim().toUpperCase(),
        description: String(fd.get('description') || ''),
        discountType,
        discountValue: Number(fd.get('discountValue') || 0),
        minOrderAmount: Number(fd.get('minOrderAmount') || 0),
        maxDiscountAmount: maxDiscRaw ? Number(maxDiscRaw) : undefined,
        usageLimit: limitRaw ? Number(limitRaw) : undefined,
        perCustomerLimit: Number(fd.get('perCustomerLimit') || 1),
        expiresAt: String(fd.get('expiresAt') || '').trim() || undefined,
        active,
      })
      if (res.ok) {
        toast.success(res.message)
        setOpen(false)
      } else {
        toast.error(res.message)
      }
    })
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDiscountType(coupon?.discountType ?? 'percent')
      setActive(coupon?.active ?? true)
    }
    setOpen(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          trigger ?? (
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              Create Coupon
            </Button>
          )
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{coupon ? `Edit ${coupon.code}` : 'New Discount Coupon'}</DialogTitle>
          <DialogDescription>Server-enforced prepaid checkout coupon code.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="coupon-code">Code</Label>
            <Input
              id="coupon-code"
              name="code"
              defaultValue={coupon?.code}
              disabled={Boolean(coupon)}
              placeholder="BLOOM10"
              required={!coupon}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="coupon-desc">Description</Label>
            <Input id="coupon-desc" name="description" defaultValue={coupon?.description} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="coupon-type">Type</Label>
              <select
                id="coupon-type"
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as 'percent' | 'flat')}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="percent">Percentage (%)</option>
                <option value="flat">Flat Amount (₹)</option>
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="coupon-val">
                {discountType === 'percent' ? 'Discount (%)' : 'Discount (₹)'}
              </Label>
              <Input
                id="coupon-val"
                name="discountValue"
                type="number"
                min={1}
                max={discountType === 'percent' ? 90 : undefined}
                defaultValue={coupon?.discountValue ?? 10}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="coupon-min">Min Order (₹)</Label>
              <Input
                id="coupon-min"
                name="minOrderAmount"
                type="number"
                min={0}
                defaultValue={coupon?.minOrderAmount ?? 0}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="coupon-cap">Max Discount (₹)</Label>
              <Input
                id="coupon-cap"
                name="maxDiscountAmount"
                type="number"
                min={1}
                defaultValue={coupon?.maxDiscountAmount}
                placeholder="No cap"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="coupon-limit">Total Usage Limit</Label>
              <Input
                id="coupon-limit"
                name="usageLimit"
                type="number"
                min={1}
                defaultValue={coupon?.usageLimit}
                placeholder="Unlimited"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="coupon-user-limit">Per Customer</Label>
              <Input
                id="coupon-user-limit"
                name="perCustomerLimit"
                type="number"
                min={1}
                defaultValue={coupon?.perCustomerLimit ?? 1}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="coupon-exp">Expiry Date (Optional)</Label>
            <Input
              id="coupon-exp"
              name="expiresAt"
              type="date"
              defaultValue={coupon?.expiresAt ? coupon.expiresAt.slice(0, 10) : ''}
            />
          </div>
          <div className="flex items-center justify-between rounded-md border border-border p-3">
            <Label htmlFor="coupon-active-switch">Active</Label>
            <Switch id="coupon-active-switch" checked={active} onCheckedChange={setActive} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending} className="gap-2">
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Coupon
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function CouponToggleSwitch({ code, active }: { code: string; active: boolean }) {
  const [pending, startTransition] = useTransition()
  return (
    <Switch
      checked={active}
      disabled={pending}
      onCheckedChange={(next) => {
        startTransition(async () => {
          const res = await toggleCouponAction(code, next)
          if (res.ok) toast.success(res.message)
          else toast.error(res.message)
        })
      }}
      aria-label={`Toggle coupon ${code}`}
    />
  )
}
