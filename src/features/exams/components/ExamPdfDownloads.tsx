"use client";

import { useEffect, useState } from "react";
import { Download, FileKey2, FileText, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { loadExamDocumentFiles, type ExamDocumentFiles, type OfflineExamFile } from "@/features/offline/local-db";

export function ExamPdfDownloads({ examId, compact = false }: { examId: string; compact?: boolean }) {
  const [files, setFiles] = useState<ExamDocumentFiles | null>(null);

  useEffect(() => {
    let active = true;
    void loadExamDocumentFiles(examId).then((loaded) => {
      if (active) setFiles(loaded);
    });
    return () => {
      active = false;
    };
  }, [examId]);

  if (!files) return null;

  const actions = [
    { file: files.examFile, label: "Caderno PDF", icon: <FileText size={compact ? 18 : 17} /> },
    { file: files.answerKeyFile, label: "Gabarito PDF", icon: <FileKey2 size={compact ? 18 : 17} /> },
    { file: files.noticeFile, label: "Edital PDF", icon: <ScrollText size={compact ? 18 : 17} /> }
  ];

  return (
    <div className={compact ? "flex items-center gap-1" : "flex flex-wrap gap-2"} aria-label="Baixar documentos da prova">
      {actions.map(({ file, label, icon }) => (
        <Button
          key={label}
          type="button"
          variant="secondary"
          className={compact ? "min-h-10 px-3" : "min-h-11"}
          disabled={!file?.blob}
          onClick={() => file && downloadPdf(file)}
          icon={compact ? icon : <Download size={17} />}
          title={file ? `Baixar ${file.originalName}` : `${label} indisponível neste dispositivo`}
          aria-label={`Baixar ${label}`}
        >
          {compact ? null : label}
        </Button>
      ))}
    </div>
  );
}

function downloadPdf(file: OfflineExamFile) {
  const url = URL.createObjectURL(file.blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.originalName || "documento.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
