import { describe, expect, it } from "vitest";
import { scoreAttempt, type CorrectionPolicy } from "./scoring";

describe("Scoring Engine (Correção Determinística)", () => {
  it("deve pontuar corretamente respostas exatas A-E", () => {
    const answers = [
      { questionNumber: 1, selectedAnswer: "A" },
      { questionNumber: 2, selectedAnswer: "B" },
      { questionNumber: 3, selectedAnswer: "C" }
    ];

    const answerKey = [
      { questionNumber: 1, correctAnswer: "A", status: "valid" as const },
      { questionNumber: 2, correctAnswer: "B", status: "valid" as const },
      { questionNumber: 3, correctAnswer: "D", status: "valid" as const } // Errou a 3
    ];

    const result = scoreAttempt(answers, answerKey);

    expect(result.correctCount).toBe(2);
    expect(result.incorrectCount).toBe(1);
    expect(result.blankCount).toBe(0);
    expect(result.cancelledCount).toBe(0);
    expect(result.denominator).toBe(3);
    expect(result.scorePercentage).toBe(66.67);
  });

  it("deve identificar questões em branco", () => {
    const answers = [
      { questionNumber: 1, selectedAnswer: "A" },
      { questionNumber: 2, selectedAnswer: null } // Deixou em branco
    ];

    const answerKey = [
      { questionNumber: 1, correctAnswer: "A", status: "valid" as const },
      { questionNumber: 2, correctAnswer: "B", status: "valid" as const }
    ];

    const result = scoreAttempt(answers, answerKey);

    expect(result.correctCount).toBe(1);
    expect(result.incorrectCount).toBe(0);
    expect(result.blankCount).toBe(1);
    expect(result.scorePercentage).toBe(50);
  });

  it("deve tratar questões anuladas excluindo do denominador por padrão", () => {
    const answers = [
      { questionNumber: 1, selectedAnswer: "A" },
      { questionNumber: 2, selectedAnswer: "C" },
      { questionNumber: 3, selectedAnswer: "D" }
    ];

    const answerKey = [
      { questionNumber: 1, correctAnswer: "A", status: "valid" as const },
      { questionNumber: 2, correctAnswer: null, status: "cancelled" as const }, // Anulada
      { questionNumber: 3, correctAnswer: "B", status: "valid" as const }
    ];

    const result = scoreAttempt(answers, answerKey);

    expect(result.correctCount).toBe(1);
    expect(result.incorrectCount).toBe(1);
    expect(result.cancelledCount).toBe(1);
    expect(result.denominator).toBe(2); // 3 - 1 anulada = 2
    expect(result.scorePercentage).toBe(50);
  });

  it("deve suportar política de pontuar anulada como correta", () => {
    const answers = [
      { questionNumber: 1, selectedAnswer: "A" },
      { questionNumber: 2, selectedAnswer: "B" }
    ];

    const answerKey = [
      { questionNumber: 1, correctAnswer: "A", status: "valid" as const },
      { questionNumber: 2, correctAnswer: null, status: "cancelled" as const }
    ];

    const policy: CorrectionPolicy = { cancelledMode: "count_as_correct" };
    const result = scoreAttempt(answers, answerKey, policy);

    expect(result.correctCount).toBe(2);
    expect(result.cancelledCount).toBe(1);
    expect(result.denominator).toBe(2);
    expect(result.scorePercentage).toBe(100);
  });

  it("deve aceitar gabarito com múltiplas respostas válidas (ex: A/C ou B;D)", () => {
    const answers = [
      { questionNumber: 1, selectedAnswer: "C" },
      { questionNumber: 2, selectedAnswer: "B" }
    ];

    const answerKey = [
      { questionNumber: 1, correctAnswer: "A/C", status: "valid" as const },
      { questionNumber: 2, correctAnswer: "B;D", status: "valid" as const }
    ];

    const result = scoreAttempt(answers, answerKey);

    expect(result.correctCount).toBe(2);
    expect(result.incorrectCount).toBe(0);
    expect(result.scorePercentage).toBe(100);
  });

  it("deve normalizar maiúsculas/minúsculas e espaços em branco", () => {
    const answers = [
      { questionNumber: 1, selectedAnswer: " a " },
      { questionNumber: 2, selectedAnswer: "c" }
    ];

    const answerKey = [
      { questionNumber: 1, correctAnswer: "A", status: "valid" as const },
      { questionNumber: 2, correctAnswer: " C ", status: "valid" as const }
    ];

    const result = scoreAttempt(answers, answerKey);

    expect(result.correctCount).toBe(2);
    expect(result.scorePercentage).toBe(100);
  });
});
