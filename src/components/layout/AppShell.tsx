import type { ReactNode } from "react";
import { Bell, Search } from "lucide-react";
import { AccountAccess } from "@/components/layout/AccountAccess";
import { AccountSessionSync } from "@/features/auth/components/AccountSessionSync";
import { BrandMark } from "@/components/layout/BrandMark";
import { MobileNavigation } from "@/components/layout/MobileNavigation";
import { NavigationRail } from "@/components/layout/NavigationRail";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen overflow-x-clip bg-background text-slate-950">
      <AccountSessionSync>
        <NavigationRail />
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-surface/95 px-4 backdrop-blur md:ml-[76px] md:h-20 md:px-8">
          <div className="md:hidden">
            <BrandMark compact />
          </div>
          <div className="hidden md:block">
            <BrandMark />
          </div>
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <ThemeToggle />
            <button className="hidden size-12 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 min-[420px]:flex" aria-label="Buscar">
              <Search aria-hidden="true" size={22} />
            </button>
            <button className="hidden size-12 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 min-[420px]:flex" aria-label="Notificações">
              <Bell aria-hidden="true" size={22} />
            </button>
            <AccountAccess />
          </div>
        </header>
        <main className="min-w-0 overflow-x-clip px-4 py-6 pb-24 md:ml-[76px] md:px-8 md:py-8">{children}</main>
        <MobileNavigation />
      </AccountSessionSync>
    </div>
  );
}
