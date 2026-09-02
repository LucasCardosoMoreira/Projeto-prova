import type { NoticeContext, NoticeScoreRule } from "@/types/domain";

const DEFAULT_SCORE_RULE: NoticeScoreRule = {
  correctPoints: 1,
  incorrectPoints: 0,
  blankPoints: 0,
  maxScore: null,
  minimumScore: null,
  minimumPercentage: null,
  cancelledMode: "exclude_from_denominator"
};

const SUBJECT_HINTS = [
  "Língua Portuguesa",
  "Matemática",
  "Raciocínio Lógico",
  "Informática",
  "Direito Administrativo",
  "Direito Constitucional",
  "Direito Penal",
  "Direito Processual Penal",
  "Administração Pública",
  "Administração Geral",
  "Administração Financeira e Orçamentária",
  "Arquivologia",
  "Legislação",
  "Conhecimentos Específicos",
  "Banco de Dados",
  "Engenharia de Software",
  "Redes de Computadores"
];

export function createDefaultNoticeContext(): NoticeContext {
  return {
    status: "default",
    summary: "O edital foi guardado, mas não trouxe uma regra objetiva de pontuação identificada automaticamente. A nota usará 1 ponto por questão objetiva.",
    classificationHints: [],
    evidence: [],
    scoreRule: { ...DEFAULT_SCORE_RULE }
  };
}

export function extractNoticeContext(text: string): NoticeContext {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return createDefaultNoticeContext();

  const evidence: string[] = [];
  const scoreRule: NoticeScoreRule = { ...DEFAULT_SCORE_RULE };
  let foundRule = false;

  const correctPoints = findNumber(normalized, [
    /(?:cada\s+quest[aã]o|quest[aã]o\s+objetiva).{0,90}?(?:vale|valer[aá]|corresponder[aá]|pontua).{0,30}?(\d+(?:[,.]\d+)?)\s*pontos?/i,
    /(\d+(?:[,.]\d+)?)\s*pontos?\s*(?:por|para)\s*(?:cada\s*)?quest[aã]o/i
  ]);
  if (correctPoints) {
    scoreRule.correctPoints = correctPoints.value;
    evidence.push(correctPoints.evidence);
    foundRule = true;
  }

  const incorrectPenalty = findNumber(normalized, [
    /(?:erro|quest[aã]o\s+incorreta).{0,100}?(?:desconto|penalidade|dedu[cç][aã]o).{0,30}?(\d+(?:[,.]\d+)?)\s*pontos?/i,
    /(?:desconto|penalidade|dedu[cç][aã]o).{0,80}?(\d+(?:[,.]\d+)?)\s*pontos?.{0,80}?(?:erro|quest[aã]o\s+incorreta)/i
  ]);
  if (incorrectPenalty) {
    scoreRule.incorrectPoints = -Math.abs(incorrectPenalty.value);
    evidence.push(incorrectPenalty.evidence);
    foundRule = true;
  }

  const maximum = findNumber(normalized, [
    /(?:nota|pontua[cç][aã]o)\s+m[aá]xima.{0,30}?(\d+(?:[,.]\d+)?)\s*pontos?/i,
    /(?:total\s+de|totalizando).{0,20}?(\d+(?:[,.]\d+)?)\s*pontos?/i
  ]);
  if (maximum) {
    scoreRule.maxScore = maximum.value;
    evidence.push(maximum.evidence);
    foundRule = true;
  }

  const minimumPoints = findNumber(normalized, [
    /(?:nota|pontua[cç][aã]o)\s+m[ií]nima.{0,40}?(\d+(?:[,.]\d+)?)\s*pontos?/i,
    /(?:m[ií]nimo\s+de).{0,20}?(\d+(?:[,.]\d+)?)\s*pontos?.{0,70}?(?:aprova[cç][aã]o|habilita[cç][aã]o|classifica[cç][aã]o)/i
  ]);
  if (minimumPoints) {
    scoreRule.minimumScore = minimumPoints.value;
    evidence.push(minimumPoints.evidence);
    foundRule = true;
  }

  const minimumPercentage = findNumber(normalized, [
    /(?:nota|pontua[cç][aã]o)\s+m[ií]nima.{0,40}?(\d+(?:[,.]\d+)?)\s*%/i,
    /(?:m[ií]nimo\s+de).{0,20}?(\d+(?:[,.]\d+)?)\s*%.{0,70}?(?:aprova[cç][aã]o|habilita[cç][aã]o|classifica[cç][aã]o)/i
  ]);
  if (minimumPercentage) {
    scoreRule.minimumPercentage = minimumPercentage.value;
    evidence.push(minimumPercentage.evidence);
    foundRule = true;
  }

  const classificationHints = SUBJECT_HINTS.filter((subject) =>
    normalizeForSearch(normalized).includes(normalizeForSearch(subject))
  );

  const status = foundRule && (scoreRule.maxScore !== null || scoreRule.minimumScore !== null || scoreRule.minimumPercentage !== null)
    ? "confirmed"
    : foundRule
      ? "partial"
      : "default";

  return {
    status,
    summary: buildSummary(scoreRule, status),
    classificationHints,
    evidence,
    scoreRule
  };
}

function findNumber(text: string, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match?.[1]) continue;
    const value = Number(match[1].replace(",", "."));
    if (Number.isFinite(value) && value >= 0 && value <= 10000) {
      return { value, evidence: match[0].replace(/\s+/g, " ").trim() };
    }
  }
  return null;
}

function normalizeForSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function buildSummary(rule: NoticeScoreRule, status: NoticeContext["status"]) {
  if (status === "default") return createDefaultNoticeContext().summary;
  const parts = [`${formatNumber(rule.correctPoints)} ponto${rule.correctPoints === 1 ? "" : "s"} por acerto`];
  if (rule.incorrectPoints < 0) parts.push(`${formatNumber(Math.abs(rule.incorrectPoints))} ponto${Math.abs(rule.incorrectPoints) === 1 ? "" : "s"} de desconto por erro`);
  if (rule.maxScore !== null) parts.push(`nota máxima ${formatNumber(rule.maxScore)}`);
  if (rule.minimumScore !== null) parts.push(`mínimo de ${formatNumber(rule.minimumScore)} pontos`);
  if (rule.minimumPercentage !== null) parts.push(`mínimo de ${formatNumber(rule.minimumPercentage)}%`);
  return `${status === "confirmed" ? "Regras identificadas no edital" : "Regra parcial identificada no edital"}: ${parts.join("; ")}.`;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value);
}
