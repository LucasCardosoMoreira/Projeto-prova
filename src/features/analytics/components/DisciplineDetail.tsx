import Link from "next/link";
import { ArrowLeft, FileText, RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";

export function DisciplineDetail({ slug }: { slug: string }) {
  const label = slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

  return (
    <div className="mx-auto max-w-[1480px] space-y-8">
      <div className="flex flex-col gap-5 border-b border-border pb-8 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <Link href="/performance" className="inline-flex items-center gap-2 text-sm font-semibold uppercase text-slate-600">
            <ArrowLeft size={18} /> Visão geral de desempenho
          </Link>
          <h1 className="mt-8 text-4xl font-bold">{label}</h1>
          <p className="mt-3 text-lg text-slate-600">Análise detalhada de performance nesta disciplina.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <MiniStat label="Total resolvidas" value="0" />
          <MiniStat label="Total acertos" value="0" tone="success" />
          <MiniStat label="Aproveitamento" value="0%" tone="warning" />
        </div>
      </div>

      <section className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <Card className="p-6">
          <h2 className="text-xl font-bold">Evolução histórica</h2>
          <div className="mt-8 h-[520px] rounded-lg border border-dashed border-border p-8 text-slate-600">
            Finalize provas classificadas para enxergar a evolução desta disciplina.
          </div>
        </Card>

        <aside className="space-y-6">
          <Card className="border-red-200 bg-red-50 p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-full bg-red-100 text-danger">
                <TriangleAlert size={22} />
              </span>
              <h2 className="text-xl font-bold">Prioridades de estudo</h2>
            </div>
            <p className="mt-5 text-slate-700">Os tópicos prioritários serão calculados após a classificação das questões corrigidas.</p>
          </Card>

          <Card className="p-6">
            <Button className="w-full" icon={<FileText size={18} />}>Ver questões desta disciplina</Button>
            <Button className="mt-3 w-full" variant="secondary" icon={<RotateCcw size={18} />}>Revisar erros</Button>
          </Card>
        </aside>
      </section>

      <Card className="p-6">
        <h2 className="text-xl font-bold">Desempenho por assunto</h2>
        <div className="mt-6 space-y-5">
          <TopicRow label="Aguardando classificação" value={0} count="0/0" />
        </div>
      </Card>
    </div>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone?: "success" | "warning" }) {
  return (
    <div className="min-w-36 rounded-lg border border-border bg-white p-4">
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : ""}`}>{value}</p>
    </div>
  );
}

function TopicRow({ label, value, count }: { label: string; value: number; count: string }) {
  return (
    <div className="grid gap-3 md:grid-cols-[1fr_1fr_80px_80px] md:items-center">
      <span className="font-semibold">{label}</span>
      <ProgressBar value={value} />
      <span>{value}%</span>
      <span>{count}</span>
    </div>
  );
}
