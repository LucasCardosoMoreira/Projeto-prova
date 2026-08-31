import type { Metadata } from "next";
import { AuthPanel } from "@/features/auth/components/AuthPanel";

export const metadata: Metadata = {
  title: "Recuperar Senha"
};

export default function ResetPasswordPage() {
  return <AuthPanel initialMode="reset" />;
}
