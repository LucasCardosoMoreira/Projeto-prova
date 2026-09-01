"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createOfflineAttempt } from "@/features/offline/local-db";
import { flushSyncQueue } from "@/features/offline/sync-queue";

export function StartExamButton({ examId, label = "Iniciar prova" }: { examId: string; label?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function start() {
    setPending(true);
    try {
      const attempt = await createOfflineAttempt(examId);
      flushSyncQueue().catch(() => undefined);
      router.push(`/exams/${examId}/attempt/${attempt.id}`);
    } finally {
      setPending(false);
    }
  }

  return (
    <Button onClick={start} disabled={pending} icon={pending ? <Loader2 className="animate-spin" size={19} /> : <ArrowRight size={19} />}>
      {pending ? "Abrindo prova..." : label}
    </Button>
  );
}
