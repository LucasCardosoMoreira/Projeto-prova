import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { DisciplineDetail } from "@/features/analytics/components/DisciplineDetail";

export const metadata: Metadata = {
  title: "Detalhe de Disciplina"
};

export default async function PerformanceDisciplinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return (
    <AppShell>
      <DisciplineDetail slug={id} />
    </AppShell>
  );
}
