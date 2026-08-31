import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { ErrorNotebookView } from "@/features/error-notebook/components/ErrorNotebookView";

export const metadata: Metadata = {
  title: "Caderno de Erros | ProvaLab"
};

export default function ErrorNotebookPage() {
  return (
    <AppShell>
      <ErrorNotebookView />
    </AppShell>
  );
}
