"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { clearOfflineStudyData } from "@/features/offline/local-db";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type StoredFile = {
  storage_bucket: string;
  storage_path: string;
};

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a limpeza dos dados.";
}

async function removeStoredFiles(supabase: SupabaseClient, files: StoredFile[]) {
  const filesByBucket = new Map<string, string[]>();

  for (const file of files) {
    const paths = filesByBucket.get(file.storage_bucket) ?? [];
    paths.push(file.storage_path);
    filesByBucket.set(file.storage_bucket, paths);
  }

  for (const [bucket, paths] of filesByBucket) {
    for (let index = 0; index < paths.length; index += 100) {
      const { error } = await supabase.storage.from(bucket).remove(paths.slice(index, index + 100));
      if (error) throw error;
    }
  }
}

async function clearCloudStudyData(supabase: SupabaseClient, userId: string) {
  const [examFilesResult, notebookFilesResult] = await Promise.all([
    supabase.from("exam_files").select("storage_bucket, storage_path").eq("user_id", userId),
    supabase.from("notebook_files").select("storage_bucket, storage_path").eq("user_id", userId)
  ]);

  const filesError = examFilesResult.error ?? notebookFilesResult.error;
  if (filesError) throw filesError;

  await removeStoredFiles(supabase, [
    ...((examFilesResult.data ?? []) as StoredFile[]),
    ...((notebookFilesResult.data ?? []) as StoredFile[])
  ]);

  const [examsResult, notebooksResult] = await Promise.all([
    supabase.from("exams").delete().eq("user_id", userId),
    supabase.from("notebooks").delete().eq("user_id", userId)
  ]);

  const recordsError = examsResult.error ?? notebooksResult.error;
  if (recordsError) throw recordsError;
}

export async function resetStudyData() {
  const supabase = createSupabaseBrowserClient();

  if (supabase) {
    if (!navigator.onLine) {
      throw new Error("Conecte-se à internet para apagar também os dados sincronizados da sua conta.");
    }

    const {
      data: { user },
      error: userError
    } = await supabase.auth.getUser();

    if (userError) throw userError;
    if (user) await clearCloudStudyData(supabase, user.id);
  }

  await clearOfflineStudyData();
}

export { getErrorMessage };
