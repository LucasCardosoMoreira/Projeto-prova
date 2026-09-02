import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { PwaRegister } from "@/components/layout/PwaRegister";

const themeScript = `
  try {
    const theme = localStorage.getItem("provalab:theme");
    if (theme === "dark" || theme === "light") {
      document.documentElement.dataset.theme = theme;
      document.documentElement.style.colorScheme = theme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0b1220" : "#4f46e5");
    }
  } catch {}
`;

export const metadata: Metadata = {
  title: {
    default: "ProvaLab",
    template: "%s | ProvaLab"
  },
  description: "Resolva, corrija e evolua com provas em PDF anotáveis.",
  manifest: "/manifest.webmanifest",
  applicationName: "ProvaLab",
  appleWebApp: {
    capable: true,
    title: "ProvaLab",
    statusBarStyle: "default"
  },
  openGraph: {
    title: "ProvaLab",
    description: "Seu tablet como caderno de prova inteligente.",
    siteName: "ProvaLab",
    type: "website"
  }
};

export const viewport: Viewport = {
  themeColor: "#4f46e5",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover"
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
