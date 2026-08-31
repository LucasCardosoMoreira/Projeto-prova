import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { PlaceholderPage } from "@/components/layout/PlaceholderPage";

export const metadata: Metadata = {
  title: "Questões"
};

export default function QuestionsPage() {
  return (
    <AppShell>
      <PlaceholderPage
        icon={ListChecks}
        title="Questões"
        description="As questões extraídas e classificadas das provas ficarão disponíveis aqui para busca, filtro e revisão."
      />
    </AppShell>
  );
}
