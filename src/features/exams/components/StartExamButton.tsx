"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createOfflineAttempt } from "@/features/offline/local-db";
import { flushSyncQueue } from "@/features/offline/sync-queue";

export function StartExamButton({
  examId,
  label = "Iniciar prova",
  discursiveQuestionCount = 0
}: {
  examId: string;
  label?: string;
  discursiveQuestionCount?: number;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [showDiscursiveNotice, setShowDiscursiveNotice] = useState(false);

  async function requestStart() {
    if (discursiveQuestionCount > 0) {
      setShowDiscursiveNotice(true);
      return;
    }
    await start();
  }

  async function start() {
    setShowDiscursiveNotice(false);
    if (discursiveQuestionCount > 0) {
      localStorage.setItem(`provalab:discursive-notice:${examId}`, "seen");
    }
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
    <>
      <Button onClick={requestStart} disabled={pending} icon={pending ? <Loader2 className="animate-spin" size={19} /> : <ArrowRight size={19} />}>
        {pending ? "Abrindo prova..." : label}
      </Button>
      {showDiscursiveNotice ? (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/45 px-4" role="dialog" aria-modal="true" aria-labelledby="discursive-title">
          <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <TriangleAlert className="mt-0.5 shrink-0 text-orange-600" size={24} />
                <div>
                  <h2 id="discursive-title" className="text-xl font-bold text-slate-950">Atenção à parte discursiva</h2>
                  <p className="mt-2 leading-6 text-slate-700">
                    Esta prova possui {discursiveQuestionCount} questão discursiva ou redação além das objetivas. Responda essa parte diretamente no PDF.
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setShowDiscursiveNotice(false)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100" aria-label="Fechar aviso">
                <X size={20} />
              </button>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setShowDiscursiveNotice(false)}>Voltar</Button>
              <Button onClick={start} icon={<ArrowRight size={19} />}>Entendi, iniciar prova</Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
