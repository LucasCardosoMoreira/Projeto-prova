import type { AnswerKeyItem, QuestionResult, UserAnswer } from "@/types/domain";

export interface CorrectionPolicy {
  cancelledMode: "exclude_from_denominator" | "count_as_correct";
}

export interface ScoreSummary {
  correctCount: number;
  incorrectCount: number;
  blankCount: number;
  cancelledCount: number;
  denominator: number;
  scorePercentage: number;
  questionResults: Omit<QuestionResult, "id" | "examResultId" | "createdAt">[];
}

export const DEFAULT_CORRECTION_POLICY: CorrectionPolicy = {
  cancelledMode: "exclude_from_denominator"
};

export function scoreAttempt(
  answers: Pick<UserAnswer, "questionNumber" | "selectedAnswer">[],
  answerKeyItems: Pick<AnswerKeyItem, "questionNumber" | "correctAnswer" | "status">[],
  policy: CorrectionPolicy = DEFAULT_CORRECTION_POLICY
): ScoreSummary {
  const answerByQuestion = new Map(answers.map((answer) => [answer.questionNumber, answer]));
  const orderedKeys = [...answerKeyItems].sort((a, b) => a.questionNumber - b.questionNumber);
  const gradableKeys = orderedKeys.filter((key) => key.status !== "unknown");

  let correctCount = 0;
  let incorrectCount = 0;
  let blankCount = 0;
  let cancelledCount = 0;

  const questionResults = gradableKeys.map((key) => {
    const userAnswer = normalizeAnswer(answerByQuestion.get(key.questionNumber)?.selectedAnswer ?? null);
    const correctAnswer = normalizeAnswer(key.correctAnswer);

    if (key.status === "cancelled") {
      cancelledCount += 1;
      if (policy.cancelledMode === "count_as_correct") correctCount += 1;

      return {
        questionNumber: key.questionNumber,
        userAnswer,
        correctAnswer,
        result: "cancelled" as const
      };
    }

    if (!userAnswer) {
      blankCount += 1;
      return {
        questionNumber: key.questionNumber,
        userAnswer: null,
        correctAnswer,
        result: "blank" as const
      };
    }

    const acceptedAnswers = parseAcceptedAnswers(correctAnswer);
    const isCorrect = acceptedAnswers.includes(userAnswer);

    if (isCorrect) correctCount += 1;
    else incorrectCount += 1;

    return {
      questionNumber: key.questionNumber,
      userAnswer,
      correctAnswer,
      result: isCorrect ? ("correct" as const) : ("incorrect" as const)
    };
  });

  const denominator =
    gradableKeys.length -
    (policy.cancelledMode === "exclude_from_denominator" ? cancelledCount : 0);

  return {
    correctCount,
    incorrectCount,
    blankCount,
    cancelledCount,
    denominator,
    scorePercentage: denominator > 0 ? Math.round((correctCount / denominator) * 10000) / 100 : 0,
    questionResults
  };
}

function normalizeAnswer(answer: string | null | undefined) {
  if (!answer) return null;
  return answer.trim().toUpperCase();
}

function parseAcceptedAnswers(answer: string | null) {
  if (!answer) return [];
  return answer
    .split(/[;,/|]/)
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);
}
