import type { Metadata } from "next";
import { AuthPanel } from "@/features/auth/components/AuthPanel";

export const metadata: Metadata = {
  title: "Nova Senha"
};

export default function UpdatePasswordPage() {
  return <AuthPanel initialMode="update-password" />;
}
