import type { Metadata } from "next";
import { PdfReviewWorkspace } from "@/features/pdf/components/PdfReviewWorkspace";

export const metadata: Metadata = {
  title: "Revisão da Prova | ProvaLab"
};

export default async function ExamReviewPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;

  return <PdfReviewWorkspace examId={examId} />;
}
