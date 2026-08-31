import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { ExamResultView } from "@/features/exams/components/ExamResultView";

export const metadata: Metadata = {
  title: "Resultado"
};

export default async function ResultPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;

  return (
    <AppShell>
      <ExamResultView examId={examId} />
    </AppShell>
  );
}
