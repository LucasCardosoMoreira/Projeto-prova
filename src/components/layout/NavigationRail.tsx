"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  CircleHelp,
  FilePlus2,
  Home,
  Landmark,
  NotebookPen,
  Settings,
  TriangleAlert
} from "lucide-react";
import { BrandMark } from "@/components/layout/BrandMark";
import { cn } from "@/utils/cn";

const items = [
  { href: "/dashboard", label: "Início", icon: Home },
  { href: "/exams/new", label: "Nova prova", icon: FilePlus2 },
  { href: "/exams", label: "Minhas provas", icon: BookOpen },
  { href: "/notebooks", label: "Cadernos", icon: NotebookPen },
  { href: "/performance", label: "Desempenho", icon: BarChart3 },
  { href: "/boards", label: "Bancas", icon: Landmark },
  { href: "/error-notebook", label: "Erros", icon: TriangleAlert },
  { href: "/help", label: "Ajuda", icon: CircleHelp }
] as const;

function isActiveNavigationItem(pathname: string, href: (typeof items)[number]["href"]) {
  if (href === "/exams") {
    return pathname === "/exams" || (pathname.startsWith("/exams/") && !pathname.startsWith("/exams/new"));
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

export function NavigationRail() {
  const pathname = usePathname();

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[76px] flex-col border-r border-border bg-surface md:flex">
      <div className="flex h-20 items-center justify-center border-b border-border">
        <BrandMark compact />
      </div>
      <nav className="flex flex-1 flex-col items-center gap-2 px-2 py-5" aria-label="Navegação principal">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActiveNavigationItem(pathname, item.href);

          return (
            <Link
              href={item.href}
              key={item.href}
              className={cn(
                "flex size-12 items-center justify-center rounded-xl text-slate-600 transition hover:bg-primary-50 hover:text-primary",
                active && "bg-primary-100 text-primary"
              )}
              title={item.label}
              aria-label={item.label}
            >
              <Icon aria-hidden="true" size={23} />
            </Link>
          );
        })}
      </nav>
      <div className="flex h-20 items-center justify-center border-t border-border">
        <Link href="/settings" className="flex size-12 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100" aria-label="Configurações">
          <Settings aria-hidden="true" size={23} />
        </Link>
      </div>
    </aside>
  );
}
