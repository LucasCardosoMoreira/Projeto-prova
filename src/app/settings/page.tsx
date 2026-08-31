import type { Metadata } from "next";
import { Settings } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { PlaceholderPage } from "@/components/layout/PlaceholderPage";

export const metadata: Metadata = {
  title: "Configurações"
};

export default function SettingsPage() {
  return (
    <AppShell>
      <PlaceholderPage
        icon={Settings}
        title="Configurações"
        description="Preferências de conta, sincronização, notificações e comportamento offline serão centralizadas aqui."
      />
    </AppShell>
  );
}
