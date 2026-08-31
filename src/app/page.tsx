import { AppShell } from "@/components/layout/AppShell";
import { DashboardHome } from "@/features/dashboard/components/DashboardHome";

export default function HomePage() {
  return (
    <AppShell>
      <DashboardHome />
    </AppShell>
  );
}
