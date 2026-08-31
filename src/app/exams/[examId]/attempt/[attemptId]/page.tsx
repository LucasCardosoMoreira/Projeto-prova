import type { Metadata } from "next";
import { PdfAttemptWorkspace } from "@/features/pdf/components/PdfAttemptWorkspace";

export const metadata: Metadata = {
  title: "Workspace da Prova"
};

export default async function AttemptPage({
  params
}: {
  params: Promise<{
    examId: string;
    attemptId: string;
  }>;
}) {
  const { examId, attemptId } = await params;

  return <PdfAttemptWorkspace examId={examId} attemptId={attemptId} />;
}
