import type { Metadata } from "next";
import { TriangleAlert } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Caderno de Erros"
};

export default function ErrorsPage() {
  return (
    <AppShell>
      <Card className="mx-auto max-w-3xl p-8">
        <TriangleAlert className="text-warning" size={42} />
        <h1 className="mt-5 text-3xl font-bold">Caderno de erros</h1>
        <p className="mt-2 text-slate-600">Depois das primeiras correções, as questões erradas serão reunidas aqui para revisão.</p>
      </Card>
    </AppShell>
  );
}
