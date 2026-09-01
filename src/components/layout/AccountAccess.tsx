"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { LogIn, UserRound } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export function AccountAccess() {
  const pathname = usePathname();
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    supabase.auth.getUser().then(({ data }) => setIsAuthenticated(Boolean(data.user)));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthenticated(Boolean(session?.user));
    });

    return () => data.subscription.unsubscribe();
  }, []);

  const next = pathname || "/dashboard";
  const href = isAuthenticated ? "/settings" : `/login?next=${encodeURIComponent(next)}`;
  const label = isAuthenticated ? "Conta" : "Entrar";
  const Icon = isAuthenticated ? UserRound : LogIn;

  return (
    <Link
      href={href}
      className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-primary-100 px-3 text-primary transition hover:bg-primary-50"
      aria-label={label}
      title={label}
    >
      <Icon aria-hidden="true" size={20} />
      <span className="text-sm font-semibold">{label}</span>
    </Link>
  );
}
