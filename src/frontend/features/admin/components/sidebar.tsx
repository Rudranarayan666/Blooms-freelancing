"use client"

import Link from "next/link"
import Image from "next/image"
import { usePathname, useRouter } from "next/navigation"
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
  ExternalLink,
} from "lucide-react"
import { cn } from "@/frontend/lib/utils"
import { adminLogout } from "@/frontend/lib/admin-api"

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
  const router = useRouter()

  async function handleLogout() {
    await adminLogout()
    router.replace("/admin")
  }

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-border bg-white md:min-h-screen md:w-60 md:border-b-0 md:border-r">
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Image
            src="/logo/bloom-blossom-logo.png"
            alt="Bloom Blossom"
            width={60}
            height={42}
            className="h-10 w-auto object-contain"
          />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-plum">
            Studio Admin
          </span>
        </div>
        <Link
          href="/"
          target="_blank"
          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
        >
          Store
          <ExternalLink className="h-3 w-3" />
        </Link>
      </div>

      <nav className="no-scrollbar flex flex-1 flex-row gap-1 overflow-x-auto p-3 md:flex-col md:overflow-visible">
        {items.map((item) => {
          const active = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-blush font-semibold text-plum"
                  : "text-muted-foreground hover:bg-blush-soft hover:text-foreground",
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" aria-hidden />
              {item.label}
            </Link>
          )
        })}
      </nav>

      <div className="border-t border-border p-3">
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <LogOut className="h-4 w-4" aria-hidden />
          Log out
        </button>
      </div>
    </aside>
  )
}
