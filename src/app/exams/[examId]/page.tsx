import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { ExamDetailView } from "@/features/exams/components/ExamDetailView";

export const metadata: Metadata = {
  title: "Detalhe da Prova"
};

export default async function ExamDetailPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;

  return (
    <AppShell>
      <ExamDetailView examId={examId} />
    </AppShell>
  );
}
