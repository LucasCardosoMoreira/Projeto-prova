import { describe, expect, it } from "vitest";
import { detectExamFromPdf } from "./exam-detector";
import { extractAnswerKeyFromPdf } from "./answer-key-extractor";
import type { ExtractedPdfDocument } from "./pdf-extractor";

describe("Exam & Answer Key Automatic Identification", () => {
  it("deve identificar banca, órgão, cargo, ano e quantidade de questões a partir do texto do PDF da prova", () => {
    const mockExamDoc: ExtractedPdfDocument = {
      numPages: 12,
      pages: [
        {
          pageNumber: 1,
          text: `INSTITUTO VERBENA - UNIVERSIDADE FEDERAL DE GOIÁS
CONCURSO PÚBLICO IFG - 2024
Cargo: Técnico de Tecnologia da Informação
Caderno de Questões - Tipo A
Esta prova contém 60 questões numeradas de 01 a 60.`
        },
        {
          pageNumber: 2,
          text: "QUESTÃO 01\nSobre arquitetura de computadores, assinale a alternativa correta.\n(A) CPU\n(B) RAM\n(C) ROM\n(D) SSD\n(E) Cache"
        },
        {
          pageNumber: 12,
          text: "QUESTÃO 60\nEm relação ao protocolo HTTPS, é correto afirmar:\n(A) Não usa SSL\n(B) Opera na porta 443\n(C) É inseguro\n(D) Usa UDP\n(E) N.D.A"
        }
      ],
      fullText: `INSTITUTO VERBENA - UNIVERSIDADE FEDERAL DE GOIÁS
CONCURSO PÚBLICO IFG - 2024
Cargo: Técnico de Tecnologia da Informação
Caderno de Questões - Tipo A
Esta prova contém 60 questões numeradas de 01 a 60.
QUESTÃO 01
QUESTÃO 02
QUESTÃO 10
QUESTÃO 30
QUESTÃO 50
QUESTÃO 60`
    };

    const result = detectExamFromPdf(mockExamDoc, "meu_arquivo_sem_nome_especifico.pdf");

    expect(result.detectedBoard).toBe("CS-UFG / Instituto Verbena");
    expect(result.detectedOrganization).toBe("IFG");
    expect(result.detectedPosition).toBe("Técnico de Tecnologia da Informação");
    expect(result.detectedYear).toBe(2024);
    expect(result.detectedQuestionsCount).toBe(60);
    expect(result.metadata.versionName).toBe("Tipo A");
    expect(result.answerFormat).toBe("A-E");
  });

  it("deve detectar Cebraspe e formato C/E (Certo/Errado)", () => {
    const mockCebraspeDoc: ExtractedPdfDocument = {
      numPages: 8,
      pages: [
        {
          pageNumber: 1,
          text: `CEBRASPE - POLÍCIA FEDERAL - 2021
Cargo: Agente de Polícia Federal
Nas questões a seguir, julgue os itens em CERTO (C) ou ERRADO (E).
( ) C ( ) E
( ) C ( ) E
( ) C ( ) E
( ) C ( ) E
( ) C ( ) E
( ) C ( ) E`
        }
      ],
      fullText: `CEBRASPE - POLÍCIA FEDERAL - 2021
Cargo: Agente de Polícia Federal
QUESTÃO 1
QUESTÃO 50
QUESTÃO 100
QUESTÃO 120
( ) C ( ) E
( ) C ( ) E
( ) C ( ) E
( ) C ( ) E
( ) C ( ) E
( ) C ( ) E`
    };

    const result = detectExamFromPdf(mockCebraspeDoc, "prova_qualquer.pdf");

    expect(result.detectedBoard).toBe("Cebraspe");
    expect(result.detectedOrganization).toBe("Polícia Federal");
    expect(result.detectedYear).toBe(2021);
    expect(result.detectedQuestionsCount).toBe(120);
    expect(result.answerFormat).toBe("C/E");
  });

  it("deve extrair e estruturar as respostas do PDF do gabarito oficial automaticamente", () => {
    const mockAnswerKeyDoc: ExtractedPdfDocument = {
      numPages: 1,
      pages: [
        {
          pageNumber: 1,
          text: `GABARITO OFICIAL DEFINITIVO
01 - C
02 - A
03 - D
04 - ANULADA
05 - B
06 - E
07 - C
08 - A
09 - B
10 - D`
        }
      ],
      fullText: `GABARITO OFICIAL DEFINITIVO
01 - C
02 - A
03 - D
04 - ANULADA
05 - B
06 - E
07 - C
08 - A
09 - B
10 - D`
    };

    const extracted = extractAnswerKeyFromPdf(mockAnswerKeyDoc, 10);

    expect(extracted.items).toHaveLength(10);
    expect(extracted.items[0].correctAnswer).toBe("C");
    expect(extracted.items[0].status).toBe("valid");

    expect(extracted.items[1].correctAnswer).toBe("A");
    expect(extracted.items[2].correctAnswer).toBe("D");

    // Questão 4 anulada
    expect(extracted.items[3].status).toBe("cancelled");
    expect(extracted.items[3].correctAnswer).toBeNull();

    expect(extracted.items[4].correctAnswer).toBe("B");
    expect(extracted.items[9].correctAnswer).toBe("D");
    expect(extracted.confidence).toBe(1);
  });
});
