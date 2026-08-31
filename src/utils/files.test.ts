import { describe, expect, it } from "vitest";
import {
  EXAM_PDF_MAX_BYTES,
  formatBytes,
  inferExamMetadataFromFileName,
  validatePdfFile
} from "./files";

describe("Files & Metadata Utilities", () => {
  it("deve formatar bytes em unidades legíveis", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1024 * 1024)).toBe("1 MB");
    expect(formatBytes(50 * 1024 * 1024)).toBe("50 MB");
  });

  it("deve validar PDFs corretamente", () => {
    const validFile = new File(["dummy content"], "prova.pdf", { type: "application/pdf" });
    const errors = validatePdfFile(validFile, EXAM_PDF_MAX_BYTES);
    expect(errors).toHaveLength(0);

    const nonPdf = new File(["dummy"], "prova.docx", { type: "application/msword" });
    const nonPdfErrors = validatePdfFile(nonPdf, EXAM_PDF_MAX_BYTES);
    expect(nonPdfErrors.length).toBeGreaterThan(0);

    const emptyFile = new File([], "vazio.pdf", { type: "application/pdf" });
    const emptyErrors = validatePdfFile(emptyFile, EXAM_PDF_MAX_BYTES);
    expect(emptyErrors).toContain("O arquivo está vazio.");
  });

  it("deve inferir metadados a partir do nome do arquivo", () => {
    const meta = inferExamMetadataFromFileName(
      "IFG_2018_Tecnico_TI_Tipo_A_50_questoes.pdf",
      "Gabarito_Oficial_IFG_2018_Tipo_A.pdf"
    );

    expect(meta.organization).toBe("IFG");
    expect(meta.year).toBe(2018);
    expect(meta.positionName).toBe("Técnico de Tecnologia da Informação");
    expect(meta.versionName).toBe("Tipo A");
    expect(meta.questionCount).toBe(50);
  });

  it("deve detectar bancas conhecidas nos nomes de arquivos", () => {
    const cebraspe = inferExamMetadataFromFileName("Cebraspe_PF_2021_Agente.pdf");
    expect(cebraspe.boardName).toBe("Cebraspe");
    expect(cebraspe.organization).toBe("Polícia Federal");
    expect(cebraspe.year).toBe(2021);

    const fgv = inferExamMetadataFromFileName("FGV_TCE_SP_2023_Auditor.pdf");
    expect(fgv.boardName).toBe("FGV");
    expect(fgv.organization).toBe("TCE-SP");
  });
});
