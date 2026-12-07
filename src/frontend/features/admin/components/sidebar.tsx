"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  Package,
  Tag,
  Image as ImageIcon,
  Settings,
  LogOut,
  ShoppingBag,
  Boxes,
  Gift,
  CreditCard,
  Truck,
  TicketPercent,
  Users,
  MessageSquareHeart,
} from "lucide-react"
import { cn } from "@/frontend/lib/utils"
import { logout } from "@/app/admin/actions"

const items = [
  { href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/dashboard/orders", label: "Orders", icon: ShoppingBag },
  { href: "/admin/dashboard/inventory", label: "Inventory & Pricing", icon: Boxes },
  { href: "/admin/dashboard/products", label: "Products", icon: Package },
  { href: "/admin/dashboard/categories", label: "Categories", icon: Tag },
  { href: "/admin/dashboard/hampers", label: "Hampers", icon: Gift },
  { href: "/admin/dashboard/payments", label: "Payments", icon: CreditCard },
  { href: "/admin/dashboard/shipments", label: "Shipments", icon: Truck },
  { href: "/admin/dashboard/coupons", label: "Coupons", icon: TicketPercent },
  { href: "/admin/dashboard/customers", label: "Customers", icon: Users },
  { href: "/admin/dashboard/reviews", label: "Reviews", icon: MessageSquareHeart },
  { href: "/admin/dashboard/content", label: "Site Content", icon: ImageIcon },
  { href: "/admin/dashboard/settings", label: "Settings", icon: Settings },
]

export function AdminSidebar() {
  const pathname = usePathname()

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-border bg-card md:min-h-screen md:w-60 md:border-b-0 md:border-r">
      <div className="flex items-center gap-2 border-b border-border px-5 py-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
          BB
        </span>
        <span className="font-serif text-lg text-foreground">Admin</span>
      </div>

      <nav className="flex flex-1 flex-row gap-1 overflow-x-auto p-3 md:flex-col md:overflow-visible">
        {items.map((item) => {
          const active = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" aria-hidden />
              {item.label}
            </Link>
          )
        })}
      </nav>

      <form action={logout} className="border-t border-border p-3">
        <button
          type="submit"
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <LogOut className="h-4 w-4" aria-hidden />
          Log out
        </button>
      </form>
    </aside>
  )
}
