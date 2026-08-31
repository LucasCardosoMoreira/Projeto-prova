import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const examId = searchParams.get("examId");

  let query = supabase
    .from("processing_jobs")
    .select("id, exam_id, job_type, status, progress, current_step, error_message, metadata, created_at, updated_at, finished_at")
    .order("created_at", { ascending: false })
    .limit(20);

  if (examId) query = query.eq("exam_id", examId);

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ jobs: data });
}
