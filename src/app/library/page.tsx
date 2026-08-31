import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { ExamLibrary } from "@/features/exams/components/ExamLibrary";

export const metadata: Metadata = {
  title: "Minhas Provas"
};

export default function LibraryPage() {
  return (
    <AppShell>
      <ExamLibrary />
    </AppShell>
  );
}
