import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";

export function PlaceholderPage({
  icon: Icon,
  title,
  description
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <Card className="mx-auto max-w-3xl p-8">
      <Icon className="text-primary" size={42} />
      <h1 className="mt-5 text-3xl font-bold">{title}</h1>
      <p className="mt-2 text-slate-600">{description}</p>
    </Card>
  );
}
