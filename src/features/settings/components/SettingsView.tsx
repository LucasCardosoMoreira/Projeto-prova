"use client";

import { useState } from "react";
import { DatabaseZap, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { clearOfflineHistory } from "@/features/offline/local-db";

export function SettingsView() {
  const [isClearing, setIsClearing] = useState(false);
  const [isCleared, setIsCleared] = useState(false);

  async function handleClearHistory() {
    if (!window.confirm("Apagar todas as provas, PDFs, respostas, resultados, anotações e pendências deste dispositivo? Esta ação não pode ser desfeita.")) {
      return;
    }

    setIsClearing(true);
    try {
      await clearOfflineHistory();
      setIsCleared(true);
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
            <h2 className="text-lg font-bold text-slate-950">Limpar histórico de provas</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Remove provas, PDFs, tentativas, respostas, resultados, anotações, caderno de erros e pendências de sincronização deste dispositivo.
            </p>
            {isCleared ? <p className="mt-3 text-sm font-medium text-emerald-700">Histórico apagado deste dispositivo.</p> : null}
            <Button
              className="mt-5"
              variant="danger"
              type="button"
              icon={<Trash2 size={18} aria-hidden="true" />}
              onClick={handleClearHistory}
              disabled={isClearing || isCleared}
            >
              {isClearing ? "Apagando..." : isCleared ? "Histórico apagado" : "Apagar histórico"}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
