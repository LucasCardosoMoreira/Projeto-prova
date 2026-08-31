"use client";

import { FormEvent, useMemo, useState } from "react";
import { Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BrandMark } from "@/components/layout/BrandMark";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type AuthMode = "signin" | "signup" | "magic";
type AuthInitialMode = AuthMode | "reset" | "update-password";

export function AuthPanel({ initialMode = "signin" }: { initialMode?: AuthInitialMode }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [mode, setMode] = useState<AuthMode>(initialMode === "reset" || initialMode === "update-password" ? "signin" : initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resetMode, setResetMode] = useState(initialMode === "reset");
  const updatePasswordMode = initialMode === "update-password";

  function getSafeNextPath() {
    const nextPath = new URLSearchParams(window.location.search).get("next");
    return nextPath && nextPath.startsWith("/") ? nextPath : "/dashboard";
  }

  function getEmailRedirectUrl(nextOverride?: string) {
    const redirectUrl = new URL("/auth/callback", window.location.origin);
    redirectUrl.searchParams.set("next", nextOverride ?? getSafeNextPath());
    return redirectUrl.toString();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    if (!supabase) {
      setMessage("Configure o Supabase para ativar login e sincronização em nuvem.");
      return;
    }

    setPending(true);

    try {
      if (updatePasswordMode) {
        const { error } = await supabase.auth.updateUser({ password });

        if (error) throw error;
        setMessage("Senha atualizada.");
        window.setTimeout(() => window.location.assign("/dashboard"), 600);
        return;
      }

      if (resetMode) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: getEmailRedirectUrl("/reset-password/update")
        });

        if (error) throw error;
        setMessage("Email de recuperação enviado.");
        return;
      }

      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: getEmailRedirectUrl()
          }
        });

        if (error) throw error;
        setMessage("Link enviado. Abra seu email para entrar.");
        return;
      }

      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: getEmailRedirectUrl()
          }
        });

        if (error) throw error;
        setMessage("Conta criada. Confirme pelo email se o projeto exigir confirmação.");
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      window.location.assign(getSafeNextPath());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível concluir o acesso.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-background px-4 py-8 lg:grid-cols-[1fr_520px]">
      <section className="hidden place-items-center rounded-lg bg-primary-50 p-12 lg:grid">
        <div className="max-w-lg">
          <BrandMark />
          <h1 className="mt-12 text-5xl font-bold leading-tight text-primary-900">Seu tablet vira um caderno de prova inteligente.</h1>
          <p className="mt-5 text-xl leading-8 text-slate-700">
            PDF original na tela, escrita por stylus, cartão-resposta, correção determinística e evolução por disciplina.
          </p>
        </div>
      </section>
      <section className="flex items-center justify-center">
        <Card className="w-full max-w-md p-6 md:p-8">
          <div className="mb-8">
            <BrandMark />
            <h2 className="mt-8 text-3xl font-bold text-slate-950">{updatePasswordMode ? "Definir nova senha" : resetMode ? "Recuperar senha" : "Entrar no ProvaLab"}</h2>
            <p className="mt-2 text-slate-600">
              {updatePasswordMode ? "Crie uma nova senha para sua conta." : resetMode ? "Informe seu email para receber o link de recuperação." : "Use email e senha ou receba um link mágico."}
            </p>
          </div>

          {!updatePasswordMode && (
            <div className="mb-6 grid grid-cols-3 rounded-lg bg-slate-100 p-1 text-sm font-semibold">
              {[
                ["signin", "Entrar"],
                ["signup", "Criar conta"],
                ["magic", "Magic link"]
              ].map(([value, label]) => (
                <button
                  key={value}
                  className={`min-h-11 rounded-md px-3 transition ${!resetMode && mode === value ? "bg-white text-primary shadow-sm" : "text-slate-600"}`}
                  onClick={() => {
                    setResetMode(false);
                    setMode(value as AuthMode);
                    setMessage(null);
                  }}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            {!updatePasswordMode && (
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Email</span>
                <input
                  className="min-h-12 w-full rounded-lg border border-border bg-white px-4 outline-none ring-primary/20 transition focus:ring-4"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  autoComplete="email"
                />
              </label>
            )}

            {(updatePasswordMode || (!resetMode && mode !== "magic")) && (
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">{updatePasswordMode ? "Nova senha" : "Senha"}</span>
                <input
                  className="min-h-12 w-full rounded-lg border border-border bg-white px-4 outline-none ring-primary/20 transition focus:ring-4"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={6}
                  autoComplete={mode === "signup" || updatePasswordMode ? "new-password" : "current-password"}
                />
              </label>
            )}

            <Button className="w-full" disabled={pending} icon={resetMode || mode === "magic" ? <Mail size={18} /> : <ShieldCheck size={18} />}>
              {pending ? "Aguarde..." : updatePasswordMode ? "Salvar nova senha" : resetMode ? "Enviar recuperação" : mode === "signup" ? "Criar conta" : mode === "magic" ? "Enviar link" : "Entrar"}
            </Button>
          </form>

          {!updatePasswordMode && !resetMode && mode === "signin" && (
            <button
              className="mt-4 text-sm font-semibold text-primary"
              type="button"
              onClick={() => {
                setResetMode(true);
                setMessage(null);
              }}
            >
              Esqueci minha senha
            </button>
          )}

          {message && <p className="mt-5 rounded-lg bg-primary-50 px-4 py-3 text-sm text-primary-900">{message}</p>}
        </Card>
      </section>
    </main>
  );
}
