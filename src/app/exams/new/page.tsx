import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { NewExamFlow } from "@/features/exams/components/NewExamFlow";

export const metadata: Metadata = {
  title: "Nova Prova"
};

export default function NewExamPage() {
  return (
    <AppShell>
      <NewExamFlow />
    </AppShell>
  );
}
