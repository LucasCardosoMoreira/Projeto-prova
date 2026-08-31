import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { BoardsView } from "@/features/boards/components/BoardsView";

export const metadata: Metadata = {
  title: "Bancas | ProvaLab"
};

export default function BoardsPage() {
  return (
    <AppShell>
      <BoardsView />
    </AppShell>
  );
}
