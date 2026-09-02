import type { AnswerKeyItem, NoticeScoreRule, QuestionResult, UserAnswer } from "@/types/domain";

export interface CorrectionPolicy extends Partial<NoticeScoreRule> {}

export interface ScoreSummary {
  correctCount: number;
  incorrectCount: number;
  blankCount: number;
  cancelledCount: number;
  denominator: number;
  scorePercentage: number;
  scoreValue: number;
  scoreMaximum: number | null;
  minimumScore: number | null;
  approvalStatus: "approved" | "below_cutoff" | "not_applicable";
  questionResults: Omit<QuestionResult, "id" | "examResultId" | "createdAt">[];
}

export const DEFAULT_CORRECTION_POLICY: Required<CorrectionPolicy> = {
  cancelledMode: "exclude_from_denominator",
  correctPoints: 1,
  incorrectPoints: 0,
  blankPoints: 0,
  maxScore: null,
  minimumScore: null,
  minimumPercentage: null
};

export function scoreAttempt(
  answers: Pick<UserAnswer, "questionNumber" | "selectedAnswer">[],
  answerKeyItems: Pick<AnswerKeyItem, "questionNumber" | "correctAnswer" | "status">[],
  policy: CorrectionPolicy = DEFAULT_CORRECTION_POLICY
): ScoreSummary {
  const effectivePolicy: Required<CorrectionPolicy> = {
    cancelledMode: policy.cancelledMode ?? DEFAULT_CORRECTION_POLICY.cancelledMode,
    correctPoints: policy.correctPoints ?? DEFAULT_CORRECTION_POLICY.correctPoints,
    incorrectPoints: policy.incorrectPoints ?? DEFAULT_CORRECTION_POLICY.incorrectPoints,
    blankPoints: policy.blankPoints ?? DEFAULT_CORRECTION_POLICY.blankPoints,
    maxScore: policy.maxScore ?? DEFAULT_CORRECTION_POLICY.maxScore,
    minimumScore: policy.minimumScore ?? DEFAULT_CORRECTION_POLICY.minimumScore,
    minimumPercentage: policy.minimumPercentage ?? DEFAULT_CORRECTION_POLICY.minimumPercentage
  };
  const answerByQuestion = new Map(answers.map((answer) => [answer.questionNumber, answer]));
  const orderedKeys = [...answerKeyItems].sort((a, b) => a.questionNumber - b.questionNumber);
  const gradableKeys = orderedKeys.filter((key) => key.status !== "unknown");

  let correctCount = 0;
  let incorrectCount = 0;
  let blankCount = 0;
  let cancelledCount = 0;
  let scoreValue = 0;

  const questionResults = gradableKeys.map((key) => {
    const userAnswer = normalizeAnswer(answerByQuestion.get(key.questionNumber)?.selectedAnswer ?? null);
    const correctAnswer = normalizeAnswer(key.correctAnswer);

    if (key.status === "cancelled") {
      cancelledCount += 1;
      if (effectivePolicy.cancelledMode === "count_as_correct") {
        correctCount += 1;
        scoreValue += effectivePolicy.correctPoints;
      }

      return {
        questionNumber: key.questionNumber,
        userAnswer,
        correctAnswer,
        result: "cancelled" as const
      };
    }

    if (!userAnswer) {
      blankCount += 1;
      scoreValue += effectivePolicy.blankPoints;
      return {
        questionNumber: key.questionNumber,
        userAnswer: null,
        correctAnswer,
        result: "blank" as const
      };
    }

    const acceptedAnswers = parseAcceptedAnswers(correctAnswer);
    const isCorrect = acceptedAnswers.includes(userAnswer);

    if (isCorrect) {
      correctCount += 1;
      scoreValue += effectivePolicy.correctPoints;
    } else {
      incorrectCount += 1;
      scoreValue += effectivePolicy.incorrectPoints;
    }

    return {
      questionNumber: key.questionNumber,
      userAnswer,
      correctAnswer,
      result: isCorrect ? ("correct" as const) : ("incorrect" as const)
    };
  });

  const denominator =
    gradableKeys.length -
    (effectivePolicy.cancelledMode === "exclude_from_denominator" ? cancelledCount : 0);
  const scoreMaximum = effectivePolicy.maxScore ?? (denominator * effectivePolicy.correctPoints);
  const minimumScore = effectivePolicy.minimumScore ?? (
    effectivePolicy.minimumPercentage !== null && scoreMaximum !== null
      ? (scoreMaximum * effectivePolicy.minimumPercentage) / 100
      : null
  );
  const approvalStatus = minimumScore === null
    ? "not_applicable"
    : scoreValue >= minimumScore ? "approved" : "below_cutoff";

  return {
    correctCount,
    incorrectCount,
    blankCount,
    cancelledCount,
    denominator,
    scorePercentage: scoreMaximum && scoreMaximum > 0
      ? Math.round((Math.max(0, scoreValue) / scoreMaximum) * 10000) / 100
      : 0,
    scoreValue: Math.round(scoreValue * 100) / 100,
    scoreMaximum: scoreMaximum === null ? null : Math.round(scoreMaximum * 100) / 100,
    minimumScore: minimumScore === null ? null : Math.round(minimumScore * 100) / 100,
    approvalStatus,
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
