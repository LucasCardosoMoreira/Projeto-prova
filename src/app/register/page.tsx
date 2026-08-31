import type { Metadata } from "next";
import { AuthPanel } from "@/features/auth/components/AuthPanel";

export const metadata: Metadata = {
  title: "Criar Conta"
};

export default function RegisterPage() {
  return <AuthPanel initialMode="signup" />;
}
