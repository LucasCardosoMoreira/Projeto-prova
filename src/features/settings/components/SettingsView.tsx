"use client";

import { useEffect, useState } from "react";
import { DatabaseZap, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { clearOfflineStudyData } from "@/features/offline/local-db";
import { getErrorMessage, resetStudyData } from "@/features/settings/services/study-reset";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export function SettingsView() {
  const [isClearing, setIsClearing] = useState(false);
  const [isCleared, setIsCleared] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    createSupabaseBrowserClient()?.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setSigningOut(true);
    setError(null);
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      await clearOfflineStudyData();
      window.location.assign("/login");
    } catch (cause) {
      setError(getErrorMessage(cause));
      setSigningOut(false);
    }
  }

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
        <p className="mt-2 text-slate-600">Preferências de uso, acesso e dados da sua conta.</p>
      </div>

      <Card className="p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary">
              <ShieldCheck size={22} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-950">Conta conectada</h2>
              <p className="mt-1 text-sm text-slate-600">{email ?? "Carregando dados da conta..."}</p>
              <p className="mt-2 text-sm leading-6 text-slate-600">Suas provas, respostas e cadernos são salvos na sua conta e sincronizados entre dispositivos.</p>
            </div>
          </div>
          <Button variant="secondary" type="button" icon={<LogOut size={18} aria-hidden="true" />} onClick={handleSignOut} disabled={signingOut}>
            {signingOut ? "Saindo..." : "Sair deste dispositivo"}
          </Button>
        </div>
      </Card>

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
