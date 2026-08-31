import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ALLOWED_BUCKETS = new Set(["exam-files", "generated-files", "avatars"]);

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    bucket?: string;
    path?: string;
    expiresIn?: number;
  } | null;

  if (!body?.bucket || !body.path || !ALLOWED_BUCKETS.has(body.bucket)) {
    return NextResponse.json({ error: "Arquivo inválido." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

  if (!body.path.startsWith(`${user.id}/`)) {
    return NextResponse.json({ error: "Arquivo fora do escopo do usuário." }, { status: 403 });
  }

  const expiresIn = Math.max(60, Math.min(body.expiresIn ?? 600, 3600));
  const { data, error } = await supabase.storage.from(body.bucket).createSignedUrl(body.path, expiresIn);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ signedUrl: data.signedUrl, expiresIn });
}
