import Link, { type LinkProps } from "next/link";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { cn } from "@/utils/cn";

type ButtonLinkVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonLinkProps extends LinkProps, Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> {
  variant?: ButtonLinkVariant;
  icon?: ReactNode;
}

const variants: Record<ButtonLinkVariant, string> = {
  primary: "bg-primary text-white shadow-sm hover:bg-primary-700 active:bg-primary-800",
  secondary: "border border-border bg-white text-primary hover:bg-primary-50",
  ghost: "text-slate-700 hover:bg-slate-100",
  danger: "bg-danger text-white hover:bg-red-700"
};

export function ButtonLink({ className, variant = "primary", icon, children, ...props }: ButtonLinkProps) {
  return (
    <Link
      className={cn(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition",
        variants[variant],
        className
      )}
      {...props}
    >
      {icon}
      {children}
    </Link>
  );
}
