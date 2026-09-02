import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { NotebookLibrary } from "@/features/notebooks/components/NotebookLibrary";

export const metadata: Metadata = { title: "Meus Cadernos" };

export default function NotebooksPage() {
  return <AppShell><NotebookLibrary /></AppShell>;
}
