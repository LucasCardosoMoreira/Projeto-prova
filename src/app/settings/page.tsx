import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsView } from "@/features/settings/components/SettingsView";

export const metadata: Metadata = {
  title: "Configurações"
};

export default function SettingsPage() {
  return (
    <AppShell>
      <SettingsView />
    </AppShell>
  );
}
