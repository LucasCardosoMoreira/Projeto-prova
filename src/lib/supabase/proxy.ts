import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseBrowserEnv } from "@/lib/supabase/env";

const PUBLIC_PATHS = ["/login", "/register", "/reset-password", "/auth/callback"];

const PROTECTED_PREFIXES = [
  "/",
  "/dashboard",
  "/exams",
  "/library",
  "/analytics",
  "/performance",
  "/boards",
  "/questions",
  "/error-notebook",
  "/errors",
  "/settings"
];

export async function updateSession(request: NextRequest) {
  const env = getSupabaseBrowserEnv();
  let response = NextResponse.next({ request });

  if (!env) return response;

  const pathname = request.nextUrl.pathname;
  const publicPath = PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  if (publicPath) return response;

  const supabase = createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      }
    }
  });

  const {
    data: { user }
  } = await supabase.auth.getUser();

  const protectedPath = PROTECTED_PREFIXES.some((prefix) => pathname === prefix || (prefix !== "/" && pathname.startsWith(`${prefix}/`)));

  if (protectedPath && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}
