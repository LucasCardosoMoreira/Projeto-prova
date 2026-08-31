import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { DashboardHome } from "@/features/dashboard/components/DashboardHome";

export const metadata: Metadata = {
  title: "Dashboard"
};

export default function DashboardPage() {
  return (
    <AppShell>
      <DashboardHome />
    </AppShell>
  );
}
