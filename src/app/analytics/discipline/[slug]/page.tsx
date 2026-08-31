import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { DisciplineDetail } from "@/features/analytics/components/DisciplineDetail";

export const metadata: Metadata = {
  title: "Detalhe de Disciplina"
};

export default async function DisciplinePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  return (
    <AppShell>
      <DisciplineDetail slug={slug} />
    </AppShell>
  );
}
