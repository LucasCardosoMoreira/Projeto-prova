import type { ExamMetadataDraft } from "@/types/domain";

export const EXAM_PDF_MAX_BYTES = 50 * 1024 * 1024;
export const ANSWER_KEY_PDF_MAX_BYTES = 10 * 1024 * 1024;
export const NOTICE_PDF_MAX_BYTES = 25 * 1024 * 1024;

export function formatBytes(bytes: number) {
  if (bytes === 0) return "0 B";

  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;

  return `${value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export function validatePdfFile(file: File | null, maxBytes: number) {
  const errors: string[] = [];

  if (!file) {
    errors.push("Selecione um arquivo PDF.");
    return errors;
  }

  const hasPdfExtension = file.name.toLowerCase().endsWith(".pdf");
  const hasPdfMime = file.type === "application/pdf" || file.type === "";

  if (!hasPdfExtension || !hasPdfMime) {
    errors.push("O arquivo precisa ser um PDF válido.");
  }

  if (file.size === 0) {
    errors.push("O arquivo está vazio.");
  }

  if (file.size > maxBytes) {
    errors.push(`O arquivo ultrapassa o limite de ${formatBytes(maxBytes)}.`);
  }

  return errors;
}

export async function validatePdfFileDeep(file: File | null, maxBytes: number) {
  const errors = validatePdfFile(file, maxBytes);

  if (!file || errors.length > 0) return errors;

  const signature = await file.slice(0, 5).text().catch(() => "");

  if (signature !== "%PDF-") {
    errors.push("O arquivo não possui assinatura interna de PDF.");
  }

  return errors;
}

export async function calculateSha256(file: File) {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function inferExamMetadataFromFileName(fileName: string, answerKeyName?: string): ExamMetadataDraft {
  const rawName = `${fileName} ${answerKeyName ?? ""}`;
  const normalized = normalizeFileSignal(rawName);
  const yearMatch = normalized.match(/\b(20\d{2}|19\d{2})\b/);
  const boardName = detectBoard(normalized);
  const organization = detectOrganization(normalized);
  const positionName = detectPosition(normalized);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  const titleParts = [organization, year, positionName].filter(Boolean);

  return {
    title: titleParts.length > 0 ? titleParts.join(" - ") : cleanFileTitle(fileName),
    organization,
    contestName: organization,
    positionName,
    year,
    boardName,
    questionCount: detectQuestionCount(normalized),
    discursiveQuestionCount: 0,
    versionName: detectVersion(normalized),
    versionCode: detectVersion(normalized).replace("Tipo ", ""),
    metadataConfidence: titleParts.length > 1 ? 0.78 : 0.42,
    versionConfidence: normalized.includes("tipo") || normalized.includes("caderno") ? 0.72 : 0.38,
    answerKeyConfidence: answerKeyName ? 0.64 : 0.1
  };
}

function normalizeFileSignal(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_-]+/g, " ");
}

function cleanFileTitle(fileName: string) {
  return fileName
    .replace(/\.pdf$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectBoard(value: string) {
  const boards = [
    ["cebraspe", "Cebraspe"],
    ["cespe", "Cebraspe"],
    ["fgv", "FGV"],
    ["fcc", "FCC"],
    ["vunesp", "Vunesp"],
    ["cs ufg", "CS-UFG"],
    ["quadrix", "Quadrix"],
    ["ibfc", "IBFC"]
  ] as const;

  return boards.find(([needle]) => value.includes(needle))?.[1] ?? null;
}

function detectOrganization(value: string) {
  const organizations = [
    ["ifg", "IFG"],
    ["tce sp", "TCE-SP"],
    ["trf", "TRF"],
    ["tre", "TRE"],
    ["inss", "INSS"],
    ["policia federal", "Polícia Federal"],
    ["pf", "Polícia Federal"],
    ["tj sp", "TJ-SP"]
  ] as const;

  return organizations.find(([needle]) => value.includes(needle))?.[1] ?? null;
}

function detectPosition(value: string) {
  if (value.includes("tecnico") || value.includes("tecnologia")) return "Técnico de Tecnologia da Informação";
  if (value.includes("analista")) return "Analista";
  if (value.includes("auditor")) return "Auditor";
  if (value.includes("professor")) return "Professor";

  return null;
}

function detectVersion(value: string) {
  if (value.includes("tipo b")) return "Tipo B";
  if (value.includes("tipo c")) return "Tipo C";
  if (value.includes("tipo d")) return "Tipo D";
  if (value.includes("azul")) return "Azul";
  if (value.includes("amarelo")) return "Amarelo";
  if (value.includes("rosa")) return "Rosa";

  return "Tipo A";
}

function detectQuestionCount(value: string) {
  const questionMatch = value.match(/\b(40|50|60|70|80|100|120)\s*(questoes|quest)\b/);
  if (questionMatch) return Number(questionMatch[1]);

  return 50;
}
