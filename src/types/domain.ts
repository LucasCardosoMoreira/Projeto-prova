export type UUID = string;

export const ANSWER_OPTIONS = ["A", "B", "C", "D", "E"] as const;
export type AnswerOption = (typeof ANSWER_OPTIONS)[number] | string;

export type AnswerFormat = "A-E" | "A-D" | "C/E" | "V/F";
export const FORMAT_OPTIONS: Record<AnswerFormat, readonly string[]> = {
  "A-E": ["A", "B", "C", "D", "E"],
  "A-D": ["A", "B", "C", "D"],
  "C/E": ["C", "E"],
  "V/F": ["V", "F"]
};

export const EXAM_STATUSES = [
  "uploading",
  "processing",
  "needs_review",
  "ready",
  "in_progress",
  "paused",
  "completed",
  "corrected",
  "archived",
  "error"
] as const;

export type ExamStatus = (typeof EXAM_STATUSES)[number];

export const PROCESSING_STEPS = [
  "upload",
  "extracting_text",
  "detecting_metadata",
  "detecting_questions",
  "detecting_version",
  "extracting_answer_key",
  "classifying_questions",
  "completed"
] as const;

export type ProcessingStep = (typeof PROCESSING_STEPS)[number];
export type ProcessingJobStatus = "queued" | "processing" | "completed" | "failed";
export type ProcessingJobType = "exam_import" | "answer_key_import" | "classification";
export type ExamFileType = "exam_pdf" | "answer_key_pdf" | "notice_pdf" | "thumbnail" | "export";
export type AttemptStatus = "not_started" | "in_progress" | "paused" | "submitted" | "corrected";
export type AnswerKeyStatus = "draft" | "needs_review" | "confirmed";
export type AnswerKeyItemStatus = "valid" | "cancelled" | "changed" | "multiple" | "unknown";
export type AnnotationTool = "pen" | "highlighter" | "eraser" | "selection";
export type QuestionResultStatus = "correct" | "incorrect" | "blank" | "cancelled";

export type NotebookCoverType = "color" | "image" | "template";
export type NotebookPageType = "a4" | "a3" | "a5" | "letter" | "legal" | "square" | "16_9" | "4_3" | "custom" | "infinite" | "pdf";
export type NotebookOrientation = "portrait" | "landscape";
export type NotebookPageBackground = "blank" | "ruled" | "grid" | "dotted" | "dark";
export type NotebookPageSource = "blank" | "pdf_page" | "template";
export type NotebookElementType = "stroke" | "highlight" | "text" | "image" | "pdf_page" | "youtube" | "shape" | "sticky_note" | "link";
export type NotebookFileType = "image" | "pdf" | "thumbnail" | "export";

export interface ExamBoard {
  id: UUID;
  name: string;
  normalizedName: string;
  aliases: string[];
  createdAt: string;
}

export interface Exam {
  id: UUID;
  userId: UUID;
  title: string;
  organization: string | null;
  contestName: string | null;
  positionName: string | null;
  year: number | null;
  examBoardId: UUID | null;
  questionCount: number;
  discursiveQuestionCount?: number;
  noticeContext?: NoticeContext;
  status: ExamStatus;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  deletedAt: string | null;
}

export interface NoticeScoreRule {
  correctPoints: number;
  incorrectPoints: number;
  blankPoints: number;
  maxScore: number | null;
  minimumScore: number | null;
  minimumPercentage: number | null;
  cancelledMode: "exclude_from_denominator" | "count_as_correct";
}

export interface NoticeContext {
  status: "confirmed" | "partial" | "default";
  summary: string;
  classificationHints: string[];
  evidence: string[];
  scoreRule: NoticeScoreRule;
}

export interface ExamFile {
  id: UUID;
  examId: UUID;
  userId: UUID;
  fileType: ExamFileType;
  storageBucket: string;
  storagePath: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string | null;
  createdAt: string;
  blob?: Blob;
}

export interface ExamVersion {
  id: UUID;
  examId: UUID;
  name: string;
  code: string | null;
  color: string | null;
  isSelected: boolean;
  confidence: number | null;
  createdAt: string;
}

export interface AnswerKey {
  id: UUID;
  examId: UUID;
  examVersionId: UUID | null;
  status: AnswerKeyStatus;
  source: "manual" | "pdf_extract" | "import";
  confidence: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnswerKeyItem {
  id: UUID;
  answerKeyId: UUID;
  questionNumber: number;
  correctAnswer: AnswerOption | null;
  status: AnswerKeyItemStatus;
  createdAt: string;
}

export interface QuestionAnalysis {
  id: UUID;
  examId: UUID;
  questionNumber: number;
  pageStart: number | null;
  pageEnd: number | null;
  textContent: string;
  discipline: string | null;
  topic: string | null;
  subtopic: string | null;
  classificationConfidence: number | null;
  classificationSource: "ai" | "local";
  createdAt: string;
}

export interface ExamAttempt {
  id: UUID;
  examId: UUID;
  userId: UUID;
  status: AttemptStatus;
  startedAt: string;
  pausedAt: string | null;
  finishedAt: string | null;
  elapsedSeconds: number;
  currentPage: number;
  currentQuestion: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserAnswer {
  id: UUID;
  attemptId: UUID;
  examId: UUID;
  questionNumber: number;
  selectedAnswer: AnswerOption | null;
  flagged: boolean;
  answeredAt: string | null;
  updatedAt: string;
}

export interface AnnotationPoint {
  x: number;
  y: number;
  pressure?: number;
  t: number;
}

export interface AnnotationStroke {
  id: UUID;
  pageNumber: number;
  tool: Exclude<AnnotationTool, "eraser" | "selection">;
  color: string;
  width: number;
  opacity: number;
  points: AnnotationPoint[];
  createdAt: string;
}

export interface AnnotationPage {
  id: UUID;
  attemptId: UUID;
  examId: UUID;
  userId: UUID;
  pageNumber: number;
  strokes: AnnotationStroke[];
  createdAt: string;
  updatedAt: string;
}

export interface ExamResult {
  id: UUID;
  attemptId: UUID;
  examId: UUID;
  userId: UUID;
  correctCount: number;
  incorrectCount: number;
  blankCount: number;
  cancelledCount: number;
  scorePercentage: number;
  scoreValue?: number;
  scoreMaximum?: number | null;
  minimumScore?: number | null;
  approvalStatus?: "approved" | "below_cutoff" | "not_applicable";
  createdAt: string;
}

export interface QuestionResult {
  id: UUID;
  examResultId: UUID;
  questionNumber: number;
  userAnswer: AnswerOption | null;
  correctAnswer: AnswerOption | null;
  result: QuestionResultStatus;
  createdAt: string;
}

export interface ProcessingJob {
  id: UUID;
  examId: UUID;
  userId: UUID;
  jobType: ProcessingJobType;
  status: ProcessingJobStatus;
  progress: number;
  currentStep: ProcessingStep;
  errorMessage: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export type ErrorNotebookStatus = "pending_review" | "reviewed" | "mastered";

export interface ErrorNotebookItem {
  id: UUID;
  userId: UUID;
  examId: UUID;
  attemptId: UUID;
  questionId: UUID | null;
  questionNumber: number;
  userAnswer: AnswerOption | null;
  correctAnswer: AnswerOption | null;
  status: ErrorNotebookStatus;
  notes: string | null;
  disciplineId: UUID | null;
  topicId: UUID | null;
  subtopicId: UUID | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExamMetadataDraft {
  title: string;
  organization: string | null;
  contestName: string | null;
  positionName: string | null;
  year: number | null;
  boardName: string | null;
  questionCount: number;
  discursiveQuestionCount?: number;
  answerFormat?: AnswerFormat;
  versionName: string;
  versionCode: string | null;
  metadataConfidence: number;
  versionConfidence: number;
  answerKeyConfidence: number;
}

export interface Notebook {
  id: UUID;
  userId: UUID;
  title: string;
  description: string | null;
  category: string | null;
  coverType: NotebookCoverType;
  coverValue: string;
  icon: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface NotebookSection {
  id: UUID;
  notebookId: UUID;
  userId: UUID;
  title: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookPage {
  id: UUID;
  notebookId: UUID;
  sectionId: UUID | null;
  userId: UUID;
  title: string;
  pageType: NotebookPageType;
  width: number | null;
  height: number | null;
  unit: "mm" | "px" | "world";
  orientation: NotebookOrientation | null;
  backgroundType: NotebookPageBackground;
  position: number;
  sourceType: NotebookPageSource;
  sourceFileId: UUID | null;
  sourcePdfPage: number | null;
  viewportX: number;
  viewportY: number;
  viewportZoom: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface NotebookElement {
  id: UUID;
  pageId: UUID;
  notebookId: UUID;
  userId: UUID;
  elementType: NotebookElementType;
  x: number;
  y: number;
  width: number | null;
  height: number | null;
  rotation: number;
  zIndex: number;
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface NotebookFile {
  id: UUID;
  notebookId: UUID;
  userId: UUID;
  storageBucket: string;
  storagePath: string;
  fileType: NotebookFileType;
  mimeType: string;
  originalName: string;
  sizeBytes: number;
  checksum: string | null;
  createdAt: string;
  blob?: Blob;
}
