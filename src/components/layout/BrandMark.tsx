import { ClipboardCheck } from "lucide-react";

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-sm">
        <ClipboardCheck aria-hidden="true" size={25} strokeWidth={2.4} />
      </span>
      {!compact && (
        <span className="leading-tight">
          <span className="block text-xl font-bold text-primary-900">ProvaLab</span>
          <span className="block text-xs font-medium text-slate-500">Resolva. Corrija. Evolua.</span>
        </span>
      )}
    </div>
  );
}
