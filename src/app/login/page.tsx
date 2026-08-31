import type { Metadata } from "next";
import { AuthPanel } from "@/features/auth/components/AuthPanel";

export const metadata: Metadata = {
  title: "Entrar"
};

export default function LoginPage() {
  return <AuthPanel />;
}
