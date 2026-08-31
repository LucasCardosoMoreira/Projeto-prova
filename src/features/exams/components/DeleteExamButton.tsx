"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteOfflineExam } from "@/features/offline/local-db";

export function DeleteExamButton({
  examId,
  examTitle,
  onDeleted
}: {
  examId: string;
  examTitle: string;
  onDeleted: (examId: string) => void;
}) {
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDelete() {
    if (!window.confirm(`Excluir a prova "${examTitle}" e todo o seu histórico neste dispositivo? Esta ação não pode ser desfeita.`)) {
      return;
    }

    setIsDeleting(true);
    try {
      await deleteOfflineExam(examId);
      onDeleted(examId);
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <button
      type="button"
      className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-red-50 hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
      aria-label={`Excluir ${examTitle}`}
      title="Excluir prova"
      onClick={handleDelete}
      disabled={isDeleting}
    >
      <Trash2 size={20} aria-hidden="true" />
    </button>
  );
}
