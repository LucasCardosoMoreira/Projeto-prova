import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { AnalyticsDashboard } from "@/features/analytics/components/AnalyticsDashboard";

export const metadata: Metadata = {
  title: "Meu Desempenho"
};

export default function PerformancePage() {
  return (
    <AppShell>
      <AnalyticsDashboard />
    </AppShell>
  );
}
