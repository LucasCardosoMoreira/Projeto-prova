import type { AnswerFormat, ExamMetadataDraft } from "@/types/domain";
import { inferExamMetadataFromFileName } from "@/utils/files";
import { getExpectedAnswerFormat } from "./board-profiles";
import type { ExtractedPdfDocument } from "./pdf-extractor";
import { findNumberedObjectiveQuestionMarkers } from "./question-extractor";

export interface DetectionResult {
  metadata: ExamMetadataDraft;
  detectedQuestionsCount: number;
  detectedVersion: string;
  detectedBoard: string | null;
  detectedOrganization: string | null;
  detectedPosition: string | null;
  detectedYear: number | null;
  detectedDiscursiveCount: number;
  answerFormat: AnswerFormat;
  confidence: {
    board: number;
    metadata: number;
    questions: number;
    version: number;
  };
}

/**
 * Analisa o texto extraído do PDF da prova e infere os metadados do concurso.
 */
export function detectExamFromPdf(
  examDoc: ExtractedPdfDocument,
  examFileName: string,
  answerKeyFileName?: string
): DetectionResult {
  const fullText = examDoc.fullText;
  const firstPagesText = examDoc.pages
    .slice(0, 4)
    .map((p) => p.text)
    .join("\n");
  const metadataText = (examDoc.textQuality?.reliable ?? true) ? (firstPagesText || fullText) : "";

  // Fallback baseado no nome do arquivo
  const fallback = inferExamMetadataFromFileName(examFileName, answerKeyFileName);

  // 1. Detectar Banca
  const boardDetection = detectBoard(metadataText) ?? detectBoard(examFileName) ?? {
    name: fallback.boardName,
    confidence: fallback.boardName ? 0.4 : 0.1
  };

  // 2. Detectar Órgão / Concurso
  const orgDetection = detectOrganization(metadataText) ?? {
    name: fallback.organization,
    confidence: fallback.organization ? 0.5 : 0.1
  };

  // 3. Detectar Cargo
  const positionDetection = detectPosition(metadataText) ?? {
    name: fallback.positionName,
    confidence: fallback.positionName ? 0.5 : 0.1
  };

  // 4. Detectar Ano
  const yearDetection = detectYear(metadataText) ?? {
    year: fallback.year,
    confidence: fallback.year ? 0.6 : 0.1
  };

  // 5. Detectar Questões (mapeamento no texto completo)
  const questionCountDetection = detectQuestionCount(examDoc);
  const discursiveDetection = detectDiscursiveQuestions(fullText);

  // 6. Detectar Versão / Caderno / Tipo
  const versionDetection = detectVersion(metadataText) ?? {
    name: fallback.versionName || "Tipo A",
    code: fallback.versionCode || "A",
    confidence: 0.3
  };

  // 7. Detectar Formato de Respostas (A-E, A-D, C/E)
  const answerFormat = detectAnswerFormat(fullText, boardDetection.name);

  // Montar título amigável
  const titleParts = [
    boardDetection.name,
    orgDetection.name,
    yearDetection.year,
    positionDetection.name
  ].filter(Boolean);

  const title = titleParts.length >= 2 ? titleParts.join(" - ") : fallback.title;

  const metadataConfidence = Math.min(
    1,
    (boardDetection.confidence * 0.35) +
    (orgDetection.confidence * 0.3) +
    (positionDetection.confidence * 0.2) +
    (yearDetection.confidence * 0.15)
  );

  return {
    metadata: {
      title,
      organization: orgDetection.name,
      contestName: orgDetection.name,
      positionName: positionDetection.name,
      year: yearDetection.year,
      boardName: boardDetection.name,
      questionCount: questionCountDetection.count || fallback.questionCount || 50,
      discursiveQuestionCount: discursiveDetection.count,
      versionName: versionDetection.name,
      versionCode: versionDetection.code,
      answerFormat,
      metadataConfidence: Math.round(metadataConfidence * 100) / 100,
      versionConfidence: Math.round(versionDetection.confidence * 100) / 100,
      answerKeyConfidence: 0.8
    },
    detectedQuestionsCount: questionCountDetection.count,
    detectedVersion: versionDetection.name,
    detectedBoard: boardDetection.name,
    detectedOrganization: orgDetection.name,
    detectedPosition: positionDetection.name,
    detectedYear: yearDetection.year,
    detectedDiscursiveCount: discursiveDetection.count,
    answerFormat,
    confidence: {
      board: boardDetection.confidence,
      metadata: metadataConfidence,
      questions: questionCountDetection.confidence,
      version: versionDetection.confidence
    }
  };
}

// -------------------------------------------------------------
// Detectores Auxiliares
// -------------------------------------------------------------

function detectBoard(text: string): { name: string; confidence: number } | null {
  const normalized = normalizeText(text);

  const boardPatterns: Array<{ name: string; regex: RegExp; confidence: number }> = [
    { name: "Cebraspe", regex: /\b(cebraspe|cespe\b|centro brasileiro de pesquisa em avalia|cespe\/unb)\b/i, confidence: 0.95 },
    { name: "FGV", regex: /\b(fgv\b|fundacao getulio vargas|fgv conhecimento)\b/i, confidence: 0.95 },
    { name: "FCC", regex: /\b(fundacao carlos chagas|fcc\b)\b/i, confidence: 0.95 },
    { name: "Vunesp", regex: /\b(vunesp\b|fundacao para o vestibular da unesp)\b/i, confidence: 0.95 },
    { name: "Instituto Verbena / UFG", regex: /\b(instituto verbena|iv\s*\/\s*ufg)\b/i, confidence: 0.95 },
    { name: "Centro de Seleção UFG", regex: /\b(centro de selecao.*ufg|cs\s*-\s*ufg|ufg\s*-\s*tae|universidade federal de goias)\b/i, confidence: 0.95 },
    { name: "IBFC", regex: /\b(ibfc\b|instituto brasileiro de formacao e capacitacao)\b/i, confidence: 0.95 },
    { name: "Quadrix", regex: /\b(quadrix|instituto quadrix)\b/i, confidence: 0.95 },
    { name: "Cesgranrio", regex: /\b(cesgranrio|fundacao cesgranrio)\b/i, confidence: 0.95 },
    { name: "AOCP", regex: /\b(instituto aocp|aocp\b|assessoria em organizacao de concursos)\b/i, confidence: 0.95 },
    { name: "Idecan", regex: /\b(idecan|instituto de desenvolvimento educacional)\b/i, confidence: 0.9 },
    { name: "Consulplan", regex: /\b(consulplan|instituto consulplan)\b/i, confidence: 0.9 },
    { name: "Fundatec", regex: /\b(fundatec)\b/i, confidence: 0.9 },
    { name: "Fepese", regex: /\b(fepese)\b/i, confidence: 0.9 },
    { name: "Selecon", regex: /\b(instituto selecon|selecon)\b/i, confidence: 0.9 }
  ];

  for (const item of boardPatterns) {
    if (item.regex.test(normalized)) {
      return { name: item.name, confidence: item.confidence };
    }
  }

  return null;
}

function detectOrganization(text: string): { name: string; confidence: number } | null {
  const normalized = normalizeText(text);

  // Padrões de Órgãos Conhecidos
  const patterns: Array<{ name: string; regex: RegExp; confidence: number }> = [
    { name: "Município de Senador Canedo-GO", regex: /\bmunic.?pio de senador canedo(?:\s*-?\s*go)?\b/i, confidence: 0.98 },
    { name: "Polícia Federal", regex: /\b(policia federal|departamento de policia federal)\b/i, confidence: 0.95 },
    { name: "Polícia Rodoviária Federal", regex: /\b(policia rodoviaria federal|prf\b)\b/i, confidence: 0.95 },
    { name: "Receita Federal", regex: /\b(receita federal do brasil|secretaria da receita federal)\b/i, confidence: 0.95 },
    { name: "INSS", regex: /\b(instituto nacional do seguro social|inss\b)\b/i, confidence: 0.95 },
    { name: "Banco do Brasil", regex: /\b(banco do brasil|bb\b)\b/i, confidence: 0.95 },
    { name: "Caixa Econômica Federal", regex: /\b(caixa economica federal|cef\b)\b/i, confidence: 0.95 },
    { name: "Petrobras", regex: /\b(petrobras|petroleo brasileiro)\b/i, confidence: 0.95 },
    { name: "TCU", regex: /\b(tribunal de contas da uniao|tcu\b)\b/i, confidence: 0.95 },
    { name: "CGU", regex: /\b(controladoria-geral da uniao|cgu\b)\b/i, confidence: 0.95 },
    { name: "IFG", regex: /\b(instituto federal de goias|instituto federal de educacao.*goias|ifg\b)\b/i, confidence: 0.95 },
    { name: "IFSP", regex: /\b(instituto federal de sao paulo|ifsp\b)\b/i, confidence: 0.95 },
    { name: "TCE-SP", regex: /\b(tribunal de contas do estado de sao paulo|tce-sp|tcesp)\b/i, confidence: 0.95 },
    { name: "TJ-SP", regex: /\b(tribunal de justica do estado de sao paulo|tj-sp|tjsp)\b/i, confidence: 0.95 },
    { name: "TJ-RJ", regex: /\b(tribunal de justica do estado do rio de janeiro|tj-rj|tjrj)\b/i, confidence: 0.95 }
  ];

  for (const item of patterns) {
    if (item.regex.test(normalized)) {
      return { name: item.name, confidence: item.confidence };
    }
  }

  // Regex genérica para Tribunais, Secretarias, Prefeituras ou Institutos
  const genericMatch = text.match(
    /\b(Tribunal\s+(?:Regional\s+(?:Eleitoral|Federal|do\s+Trabalho)|de\s+Justiça|de\s+Contas)[^\n\.\,\–\-]{2,35}|Prefeitura\s+(?:Municipal\s+)?de\s+[A-Z\u00C0-\u00DC][a-zA-Z\u00C0-\u00FA\s]{2,25}|Câmara\s+Municipal\s+de\s+[A-Z\u00C0-\u00DC][a-zA-Z\u00C0-\u00FA\s]{2,25}|Instituto\s+Federal[^\n\.\,]{2,30}|Secretaria\s+(?:de\s+Estado\s+)?(?:de\s+)?(?:Educação|Saúde|Fazenda|Segurança)[^\n\.\,]{0,25})/i
  );

  if (genericMatch) {
    return { name: genericMatch[1].trim(), confidence: 0.75 };
  }

  return null;
}

function detectPosition(text: string): { name: string; confidence: number } | null {
  // Padrões com label "Cargo:" ou "Função:"
  const labelMatch = text.match(
    /\b(?:CARGO|Cargo|FUNÇÃO|Função|OPÇÃO|Opção|ESPECIALIDADE|Especialidade)\s*[:\–\-]?\s*([A-Z\u00C0-\u00DC][a-zA-Z\u00C0-\u00FA\s\/\–\-]{3,45})/
  );

  if (labelMatch) {
    const candidate = labelMatch[1].split(/\n|\t|;|\(|\.|\d{2,}/)[0].trim();
    if (
      candidate.length > 5 &&
      !/concurso|prova|caderno|instru|\bdo quadro\b/i.test(candidate) &&
      !/^.{1}\s+do\b/i.test(candidate) &&
      (candidate.match(/[A-Za-z\u00c0-\u024f]{2,}/g) ?? []).length >= 2
    ) {
      return { name: candidate, confidence: 0.88 };
    }
  }

  const normalized = normalizeText(text);

  if (normalized.includes("tecnico de tecnologia da informacao") || normalized.includes("tecnico em ti") || normalized.includes("tecnico de ti")) {
    return { name: "Técnico de Tecnologia da Informação", confidence: 0.85 };
  }
  if (normalized.includes("analista de sistemas") || normalized.includes("analista de tecnologia")) {
    return { name: "Analista de Tecnologia da Informação", confidence: 0.85 };
  }
  if (normalized.includes("auditor fiscal")) {
    return { name: "Auditor Fiscal", confidence: 0.85 };
  }
  if (normalized.includes("agente administrativo") || normalized.includes("assistente em administracao")) {
    return { name: "Assistente em Administração", confidence: 0.85 };
  }
  if (normalized.includes("agente educacional")) {
    return { name: "Agente Educacional", confidence: 0.95 };
  }
  if (normalized.includes("escrivao de policia") || normalized.includes("agente de policia")) {
    return { name: "Agente de Polícia", confidence: 0.85 };
  }
  if (normalized.includes("escrevente tecnico judiciario")) {
    return { name: "Escrevente Técnico Judiciário", confidence: 0.85 };
  }

  return null;
}

function detectYear(text: string): { year: number; confidence: number } | null {
  // Procura anos de 1995 até 2030
  const matches = text.match(/\b(20[0-2][0-9]|199[5-9])\b/g);
  if (matches && matches.length > 0) {
    // Pega o ano mais recente ou frequente
    const years = matches.map(Number).filter((y) => y >= 1995 && y <= 2030);
    if (years.length > 0) {
      // Contagem de frequência
      const freq = new Map<number, number>();
      for (const y of years) {
        freq.set(y, (freq.get(y) || 0) + 1);
      }
      let bestYear = years[0];
      let maxCount = 0;
      for (const [y, count] of freq.entries()) {
        if (count > maxCount) {
          maxCount = count;
          bestYear = y;
        }
      }
      return { year: bestYear, confidence: 0.85 };
    }
  }

  return null;
}

function detectQuestionCount(doc: ExtractedPdfDocument): { count: number; confidence: number } {
  const fullText = doc.fullText;
  const declaredCount = detectDeclaredObjectiveCount(fullText);

  if (declaredCount) {
    return { count: declaredCount, confidence: 0.99 };
  }

  // 1. Procurar marcadores explícitos de questão: "QUESTÃO 50", "Questão 60", "Questão 120"
  const questionMatches = Array.from(fullText.matchAll(/\b(?:QUEST(?:[ÃA\uFFFD])O|QUEST(?:[Õ\uFFFD])ES)\s+(\d{1,3})\b/gi));

  const numbers = questionMatches.map((m) => Number(m[1])).filter((n) => n > 0 && n <= 300);

  if (numbers.length > 5) {
    const maxNumber = Math.max(...numbers);
    // Valida se os números estão distribuídos sequencialmente
    if (maxNumber >= 10 && maxNumber <= 240) {
      return { count: maxNumber, confidence: 0.95 };
    }
  }

  const numberedObjectiveQuestions = findNumberedObjectiveQuestionMarkers(fullText);
  if (numberedObjectiveQuestions.length > 5) {
    const uniqueNumbers = Array.from(new Set(numberedObjectiveQuestions.map((item) => item.number)));
    const maxNumber = Math.max(...uniqueNumbers);
    const sequenceCoverage = uniqueNumbers.filter((number) => number <= maxNumber).length / maxNumber;
    if (maxNumber >= 10 && sequenceCoverage >= 0.7) {
      return { count: maxNumber, confidence: 0.96 };
    }
  }

  // Cebraspe costuma numerar itens diretamente no início do parágrafo, sem
  // usar a palavra "Questão". O formato é validado pelo vocabulário C/E.
  const normalized = normalizeText(fullText);
  if (normalized.includes("cebraspe") || (normalized.includes("julgue") && normalized.includes("certo") && normalized.includes("errado"))) {
    const itemMatches = Array.from(fullText.matchAll(/(?:^|\n)\s*(\d{1,3})\s+(?=[A-Z\u00C0-\u00DC])/gm));
    const itemNumbers = itemMatches.map((match) => Number(match[1])).filter((number) => number > 0 && number <= 240);
    if (itemNumbers.length > 5) {
      return { count: Math.max(...itemNumbers), confidence: 0.94 };
    }
  }

  // 2. Procurar numerações estilo início de parágrafo: "50." ou "50 -" seguido de alternativa
  const itemMatches = Array.from(fullText.matchAll(/(?:^|\n)\s*(\d{1,3})\s*[\.\-\)]\s+[A-Z\u00C0-\u00DC]/g));
  const itemNumbers = itemMatches.map((m) => Number(m[1])).filter((n) => n > 0 && n <= 240);

  if (itemNumbers.length > 10) {
    const maxItem = Math.max(...itemNumbers);
    return { count: maxItem, confidence: 0.85 };
  }

  // 3. Fallback: buscar menções de contagem no cabeçalho/instruções
  const totalMention = fullText.match(/\b(cont[eé]m|total de|composta por)\s+(\d{1,3})\s+(?:quest[õo]es|itens)\b/i);
  if (totalMention) {
    const count = Number(totalMention[2]);
    if (count > 0 && count <= 240) {
      return { count, confidence: 0.9 };
    }
  }

  // Padrão default
  return { count: 50, confidence: 0.4 };
}

function detectDeclaredObjectiveCount(text: string) {
  const flattened = text.replace(/\s+/g, " ");
  const match = flattened.match(
    /\b(?:com|cont[eé]m|compost[oa]\s+por)\s+([\wÀ-ÿ]+(?:\s+e\s+[\wÀ-ÿ]+)?)\s+quest[õo]es\s+objetivas?\b/i
  );
  return match ? parsePortugueseNumber(match[1]) : null;
}

function detectDiscursiveQuestions(text: string) {
  const flattened = text.replace(/\s+/g, " ");
  const explicit = flattened.match(
    /\b(?:e|com)\s+(\d{1,2}|uma?|duas|dois)\s+(?:provas?\s+|quest[õo]es?\s+)?(?:discursivas?|reda[cç][aã]o)\b/i
  );
  const explicitCount = explicit ? parsePortugueseNumber(explicit[1]) : null;

  if (explicitCount) return { count: explicitCount, confidence: 0.99 };
  if (/\bprova\s+discursiva(?:\s+de\s+reda[cç][aã]o)?\b/i.test(flattened) && /\bredija\s+um\s+texto\b/i.test(flattened)) {
    return { count: 1, confidence: 0.95 };
  }
  return { count: 0, confidence: 0.9 };
}

function parsePortugueseNumber(value: string) {
  const normalized = normalizeText(value).trim();
  const numeric = Number(normalized);
  if (Number.isInteger(numeric) && numeric > 0) return numeric;

  const numbers: Record<string, number> = {
    um: 1,
    uma: 1,
    dois: 2,
    duas: 2,
    dez: 10,
    vinte: 20,
    trinta: 30,
    quarenta: 40,
    cinquenta: 50,
    sessenta: 60,
    setenta: 70,
    oitenta: 80,
    noventa: 90,
    cem: 100,
    "cento e vinte": 120
  };
  return numbers[normalized] ?? null;
}

function detectVersion(text: string): { name: string; code: string; confidence: number } | null {
  const normalized = normalizeText(text);

  // Tipo 1 / Tipo 2 / Tipo A / Tipo B / etc.
  const tipoMatch = text.match(/\b(?:TIPO|Tipo|PROVA|Prova|CADERNO|Caderno)\s*([A-D]|1|2|3|4|5|01|02|03|04)\b/);
  if (tipoMatch) {
    const val = tipoMatch[1].toUpperCase();
    const code = val === "1" || val === "01" ? "A" :
                 val === "2" || val === "02" ? "B" :
                 val === "3" || val === "03" ? "C" :
                 val === "4" || val === "04" ? "D" : val;
    return {
      name: `Tipo ${code}`,
      code,
      confidence: 0.92
    };
  }

  // Cores
  const colorMatches = [
    { name: "Azul", code: "A" },
    { name: "Branca", code: "B" },
    { name: "Amarela", code: "C" },
    { name: "Rosa", code: "D" },
    { name: "Verde", code: "E" }
  ];

  for (const color of colorMatches) {
    if (normalized.includes(`prova ${color.name.toLowerCase()}`) || normalized.includes(`caderno ${color.name.toLowerCase()}`)) {
      return {
        name: color.name,
        code: color.code,
        confidence: 0.9
      };
    }
  }

  return null;
}

function detectAnswerFormat(text: string, boardName: string | null): AnswerFormat {
  const normalized = normalizeText(text);
  const profileFormat = getExpectedAnswerFormat(boardName, text);

  // Cebraspe C/E
  const cebraspePatterns = normalized.includes("certo") && normalized.includes("errado") && normalized.includes("julgue");
  const cebraspeCount = (text.match(/\(\s*C\s*\)\s*\(\s*E\s*\)/g) || []).length;

  if (cebraspePatterns || cebraspeCount > 5) {
    return "C/E";
  }

  // Formato A-D
  const hasOptionE = text.match(/\b\([E]\)|\b[E]\)\s+/g);
  if (!hasOptionE || hasOptionE.length < 3) {
    const hasOptionD = text.match(/\b\([D]\)|\b[D]\)\s+/g);
    if (hasOptionD && hasOptionD.length > 10) {
      return "A-D";
    }
  }

  return profileFormat ?? "A-E";
}

function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\uFFFD/g, "")
    .toLowerCase()
    .replace(/[_-]+/g, " ");
}
