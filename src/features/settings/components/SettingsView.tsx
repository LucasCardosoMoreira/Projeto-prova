"use client";

import { useState } from "react";
import { DatabaseZap, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getErrorMessage, resetStudyData } from "@/features/settings/services/study-reset";

export function SettingsView() {
  const [isClearing, setIsClearing] = useState(false);
  const [isCleared, setIsCleared] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClearHistory() {
    if (!window.confirm("Você vai apagar permanentemente provas, PDFs, respostas, acertos, erros, relatórios, cadernos e anotações desta conta. A conta e o acesso serão mantidos. Deseja continuar?")) {
      return;
    }

    setIsClearing(true);
    setError(null);
    try {
      await resetStudyData();
      setIsCleared(true);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setIsClearing(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-950">Configurações</h1>
        <p className="mt-2 text-slate-600">Preferências de uso e dados guardados neste dispositivo.</p>
      </div>

      <Card className="border-red-200 p-6">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-red-50 text-danger">
            <DatabaseZap size={22} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-slate-950">Redefinir dados de estudo</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Apaga provas, PDFs, tentativas, respostas, acertos, erros, relatórios, anotações, cadernos e pendências de sincronização desta conta. Seu perfil e acesso permanecem intactos.
            </p>
            {error ? <p className="mt-3 text-sm font-medium text-danger">{error}</p> : null}
            {isCleared ? <p className="mt-3 text-sm font-medium text-emerald-700">Dados de estudo apagados desta conta.</p> : null}
            <Button
              className="mt-5"
              variant="danger"
              type="button"
              icon={<Trash2 size={18} aria-hidden="true" />}
              onClick={handleClearHistory}
              disabled={isClearing || isCleared}
            >
              {isClearing ? "Apagando..." : isCleared ? "Dados apagados" : "Apagar todos os dados"}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
