"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, BookOpen, FilePlus2, Home, NotebookPen, Settings } from "lucide-react";
import { cn } from "@/utils/cn";

const items = [
  { href: "/dashboard", label: "Início", icon: Home },
  { href: "/exams/new", label: "Nova prova", icon: FilePlus2 },
  { href: "/exams", label: "Provas", icon: BookOpen },
  { href: "/notebooks", label: "Cadernos", icon: NotebookPen },
  { href: "/performance", label: "Desempenho", icon: BarChart3 },
  { href: "/settings", label: "Conta", icon: Settings }
] as const;

function isActive(pathname: string, href: (typeof items)[number]["href"]) {
  if (href === "/exams") {
    return pathname === href || (pathname.startsWith("/exams/") && !pathname.startsWith("/exams/new"));
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

export function MobileNavigation() {
  const pathname = usePathname();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-border bg-surface/95 px-1 pt-2 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur md:hidden [padding-bottom:calc(env(safe-area-inset-bottom)+0.5rem)]"
      aria-label="Navegação principal"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(pathname, item.href);

        return (
          <Link
            href={item.href}
            key={item.href}
            className={cn(
              "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 text-[10px] font-semibold text-slate-600 transition sm:px-1 sm:text-xs",
              active && "bg-primary-50 text-primary"
            )}
            aria-current={active ? "page" : undefined}
          >
            <Icon aria-hidden="true" size={21} />
            <span className="w-full truncate text-center">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
