"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowRight, KeyRound, Mail, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BrandMark } from "@/components/layout/BrandMark";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type AuthMode = "signin" | "signup" | "magic";
type AuthInitialMode = AuthMode | "reset" | "update-password";
type AuthScreen = AuthMode | "welcome";

export function AuthPanel({ initialMode = "signin" }: { initialMode?: AuthInitialMode }) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [mode, setMode] = useState<AuthScreen>(
    initialMode === "reset" || initialMode === "update-password" ? "signin" : initialMode === "signup" || initialMode === "magic" ? initialMode : "welcome"
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [checkingSession, setCheckingSession] = useState(Boolean(supabase));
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

  useEffect(() => {
    if (!supabase) {
      setCheckingSession(false);
      return;
    }

    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      if (data.user) {
        window.location.replace(getSafeNextPath());
        return;
      }
      setCheckingSession(false);
    }).catch(() => {
      if (active) setCheckingSession(false);
    });

    return () => { active = false; };
  }, [supabase]);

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
            data: {
              display_name: fullName.trim(),
              name: fullName.trim()
            },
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
            <h2 className="mt-8 text-3xl font-bold text-slate-950">{updatePasswordMode ? "Definir nova senha" : resetMode ? "Recuperar senha" : mode === "welcome" ? "Seu espaço de estudos" : mode === "signup" ? "Criar sua conta" : "Entrar no ProvaLab"}</h2>
            <p className="mt-2 text-slate-600">
              {updatePasswordMode
                ? "Crie uma nova senha para sua conta."
                : resetMode
                  ? "Informe seu email para receber o link de recuperação."
                  : mode === "welcome"
                    ? "Entre uma vez para manter suas provas, respostas e cadernos protegidos e sincronizados em todos os seus dispositivos."
                    : mode === "signup"
                      ? "Sua conta mantém seu histórico salvo e disponível em qualquer dispositivo."
                      : "Use o email e a senha da sua conta para continuar de onde parou."}
            </p>
          </div>

          {checkingSession ? (
            <div className="flex min-h-44 flex-col items-center justify-center text-center" role="status" aria-live="polite">
              <span className="size-9 animate-spin rounded-full border-4 border-primary-100 border-t-primary" aria-hidden="true" />
              <p className="mt-4 font-semibold text-slate-700">Verificando seu acesso...</p>
            </div>
          ) : mode === "welcome" && !updatePasswordMode && !resetMode ? (
            <div className="space-y-3">
              <Button className="w-full" icon={<UserPlus size={18} />} onClick={() => setMode("signup")}>
                Criar conta
              </Button>
              <Button className="w-full" variant="secondary" icon={<KeyRound size={18} />} onClick={() => setMode("signin")}>
                Já tenho uma conta
              </Button>
              <p className="px-2 pt-2 text-center text-xs leading-5 text-slate-500">Sua sessão ficará salva neste dispositivo. Em outro dispositivo, basta entrar com a mesma conta.</p>
            </div>
          ) : (
            <>
          {!updatePasswordMode && !resetMode && (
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
            {!updatePasswordMode && !resetMode && mode === "signup" && (
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">Como podemos chamar você?</span>
                <input
                  className="min-h-12 w-full rounded-lg border border-border bg-white px-4 outline-none ring-primary/20 transition focus:ring-4"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                  autoComplete="name"
                  placeholder="Seu nome"
                />
              </label>
            )}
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
            {!updatePasswordMode && !resetMode ? (
              <button type="button" onClick={() => { setMode("welcome"); setMessage(null); }} className="mt-5 flex w-full items-center justify-center gap-2 text-sm font-semibold text-primary">
                <ArrowRight size={16} className="rotate-180" /> Voltar
              </button>
            ) : null}
            </>
          )}
        </Card>
      </section>
    </main>
  );
}
