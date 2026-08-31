import type { Metadata } from "next";
import { CircleHelp } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Ajuda"
};

export default function HelpPage() {
  return (
    <AppShell>
      <Card className="mx-auto max-w-3xl p-8">
        <CircleHelp className="text-primary" size={42} />
        <h1 className="mt-5 text-3xl font-bold">Ajuda</h1>
        <p className="mt-2 text-slate-600">Central para dúvidas de importação, workspace, anotações e sincronização.</p>
      </Card>
    </AppShell>
  );
}
