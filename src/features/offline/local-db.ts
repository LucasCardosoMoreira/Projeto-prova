"use client";

import Dexie, { type Table } from "dexie";
import type {
  AnnotationPage,
  AnnotationStroke,
  AnswerKey,
  AnswerKeyItem,
  AnswerOption,
  ErrorNotebookItem,
  ErrorNotebookStatus,
  Exam,
  ExamAttempt,
  ExamFile,
  ExamFileType,
  ExamMetadataDraft,
  ExamResult,
  QuestionAnalysis,
  QuestionResult,
  UserAnswer
} from "@/types/domain";
import { calculateSha256 } from "@/utils/files";
import { scoreAttempt } from "@/features/scoring/scoring";
import { buildQuestionAnalysisText, inferQuestionClassification } from "@/features/processing/question-content";
import { createDefaultNoticeContext } from "@/features/processing/notice-extractor";

const LOCAL_OWNER_KEY = "localOwnerId";

type SyncStatus = "local" | "queued" | "synced" | "failed";

export interface OfflineExam extends Exam {
  syncStatus: SyncStatus;
}

export interface OfflineExamFile extends ExamFile {
  blob: Blob;
  syncStatus: SyncStatus;
}

export interface OfflineAnswerKey extends AnswerKey {
  syncStatus: SyncStatus;
}

export interface OfflineAnswerKeyItem extends AnswerKeyItem {
  examId: string;
  syncStatus: SyncStatus;
}

export interface OfflineAttempt extends ExamAttempt {
  syncStatus: SyncStatus;
}

export interface OfflineUserAnswer extends UserAnswer {
  syncStatus: SyncStatus;
}

export interface OfflineAnnotationPage extends AnnotationPage {
  syncStatus: SyncStatus;
}

export interface OfflineExamResult extends ExamResult {
  syncStatus: SyncStatus;
}

export interface OfflineQuestionResult extends QuestionResult {
  attemptId: string;
  examId: string;
  syncStatus: SyncStatus;
}

export interface OfflineErrorNotebookItem extends ErrorNotebookItem {
  syncStatus: SyncStatus;
}

export interface OfflineQuestionAnalysis extends QuestionAnalysis {
  syncStatus: SyncStatus;
}

export interface SyncQueueItem {
  id: string;
  entity: "exam" | "exam_file" | "exam_version" | "answer_key" | "answer_key_item" | "exam_question" | "attempt" | "answer" | "annotation" | "result" | "error_notebook_item";
  entityId: string;
  operation: "upsert" | "delete";
  payload: unknown;
  status: "queued" | "processing" | "failed";
  attempts: number;
  createdAt: string;
  updatedAt: string;
}

interface DeviceState {
  key: string;
  value: string;
  updatedAt: string;
}

export interface AttemptBundle {
  exam: OfflineExam;
  attempt: OfflineAttempt;
  examFile: OfflineExamFile | null;
  answerKey: OfflineAnswerKey | null;
  answerKeyItems: OfflineAnswerKeyItem[];
  answers: OfflineUserAnswer[];
  annotationPages: OfflineAnnotationPage[];
  result: OfflineExamResult | null;
  questionResults: OfflineQuestionResult[];
}

export interface ExamSummary {
  exam: OfflineExam;
  attempt: OfflineAttempt | null;
  result: OfflineExamResult | null;
  answeredCount: number;
}

export interface LatestResultBundle {
  exam: OfflineExam;
  attempt: OfflineAttempt | null;
  result: OfflineExamResult;
  questionResults: OfflineQuestionResult[];
  questionAnalyses: OfflineQuestionAnalysis[];
}

export interface ExamDocumentFiles {
  examFile: OfflineExamFile | null;
  answerKeyFile: OfflineExamFile | null;
  noticeFile: OfflineExamFile | null;
}

export interface PerformanceDataset {
  exams: OfflineExam[];
  results: OfflineExamResult[];
  questionResults: OfflineQuestionResult[];
  questionAnalyses: OfflineQuestionAnalysis[];
}

class ProvaLabDatabase extends Dexie {
  exams!: Table<OfflineExam, string>;
  examFiles!: Table<OfflineExamFile, string>;
  examVersions!: Table<{
    id: string;
    examId: string;
    name: string;
    code: string | null;
    color: string | null;
    isSelected: boolean;
    confidence: number | null;
    createdAt: string;
    syncStatus: SyncStatus;
  }, string>;
  answerKeys!: Table<OfflineAnswerKey, string>;
  answerKeyItems!: Table<OfflineAnswerKeyItem, string>;
  attempts!: Table<OfflineAttempt, string>;
  answers!: Table<OfflineUserAnswer, string>;
  annotations!: Table<OfflineAnnotationPage, string>;
  results!: Table<OfflineExamResult, string>;
  questionResults!: Table<OfflineQuestionResult, string>;
  errorNotebookItems!: Table<OfflineErrorNotebookItem, string>;
  questionAnalyses!: Table<OfflineQuestionAnalysis, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  deviceState!: Table<DeviceState, string>;

  constructor() {
    super("ProvaLabOffline");

    this.version(1).stores({
      exams: "id,userId,status,createdAt,updatedAt,deletedAt,syncStatus",
      examFiles: "id,examId,userId,fileType,createdAt,syncStatus",
      examVersions: "id,examId,isSelected,syncStatus",
      answerKeys: "id,examId,status,syncStatus",
      answerKeyItems: "id,examId,answerKeyId,questionNumber,status,syncStatus",
      attempts: "id,examId,userId,status,updatedAt,syncStatus",
      answers: "id,attemptId,examId,questionNumber,flagged,updatedAt,syncStatus",
      annotations: "id,attemptId,examId,pageNumber,updatedAt,syncStatus",
      results: "id,attemptId,examId,userId,createdAt,syncStatus",
      questionResults: "id,examResultId,attemptId,examId,questionNumber,result,syncStatus",
      syncQueue: "id,entity,entityId,status,createdAt,updatedAt"
    });

    this.version(2).stores({
      exams: "id,userId,status,createdAt,updatedAt,deletedAt,syncStatus",
      examFiles: "id,examId,userId,fileType,createdAt,syncStatus",
      examVersions: "id,examId,isSelected,syncStatus",
      answerKeys: "id,examId,status,syncStatus",
      answerKeyItems: "id,examId,answerKeyId,questionNumber,status,syncStatus",
      attempts: "id,examId,userId,status,updatedAt,syncStatus",
      answers: "id,attemptId,examId,questionNumber,flagged,updatedAt,syncStatus",
      annotations: "id,attemptId,examId,pageNumber,updatedAt,syncStatus",
      results: "id,attemptId,examId,userId,createdAt,syncStatus",
      questionResults: "id,examResultId,attemptId,examId,questionNumber,result,syncStatus",
      syncQueue: "id,entity,entityId,status,createdAt,updatedAt",
      deviceState: "key"
    });

    this.version(3).stores({
      exams: "id,userId,status,createdAt,updatedAt,deletedAt,syncStatus",
      examFiles: "id,examId,userId,fileType,createdAt,syncStatus",
      examVersions: "id,examId,isSelected,syncStatus",
      answerKeys: "id,examId,status,syncStatus",
      answerKeyItems: "id,examId,answerKeyId,questionNumber,status,syncStatus",
      attempts: "id,examId,userId,status,updatedAt,syncStatus",
      answers: "id,attemptId,examId,questionNumber,flagged,updatedAt,syncStatus",
      annotations: "id,attemptId,examId,pageNumber,updatedAt,syncStatus",
      results: "id,attemptId,examId,userId,createdAt,syncStatus",
      questionResults: "id,examResultId,attemptId,examId,questionNumber,result,syncStatus",
      errorNotebookItems: "id,userId,examId,attemptId,questionNumber,status,createdAt,syncStatus",
      syncQueue: "id,entity,entityId,status,createdAt,updatedAt",
      deviceState: "key"
    });

    this.version(4).stores({
      exams: "id,userId,status,createdAt,updatedAt,deletedAt,syncStatus",
      examFiles: "id,examId,userId,fileType,createdAt,syncStatus",
      examVersions: "id,examId,isSelected,syncStatus",
      answerKeys: "id,examId,status,syncStatus",
      answerKeyItems: "id,examId,answerKeyId,questionNumber,status,syncStatus",
      attempts: "id,examId,userId,status,updatedAt,syncStatus",
      answers: "id,attemptId,examId,questionNumber,flagged,updatedAt,syncStatus",
      annotations: "id,attemptId,examId,pageNumber,updatedAt,syncStatus",
      results: "id,attemptId,examId,userId,createdAt,syncStatus",
      questionResults: "id,examResultId,attemptId,examId,questionNumber,result,syncStatus",
      errorNotebookItems: "id,userId,examId,attemptId,questionNumber,status,createdAt,syncStatus",
      questionAnalyses: "id,examId,questionNumber,discipline,topic,createdAt,syncStatus",
      syncQueue: "id,entity,entityId,status,createdAt,updatedAt",
      deviceState: "key"
    });

    this.version(5).stores({
      exams: "id,userId,status,createdAt,updatedAt,deletedAt,syncStatus",
      examFiles: "id,examId,userId,fileType,createdAt,syncStatus",
      examVersions: "id,examId,isSelected,syncStatus",
      answerKeys: "id,examId,status,syncStatus",
      answerKeyItems: "id,examId,answerKeyId,questionNumber,status,syncStatus",
      attempts: "id,examId,userId,status,updatedAt,syncStatus",
      answers: "id,attemptId,examId,questionNumber,flagged,updatedAt,syncStatus",
      annotations: "id,attemptId,examId,pageNumber,updatedAt,syncStatus",
      results: "id,attemptId,examId,userId,createdAt,syncStatus",
      questionResults: "id,examResultId,attemptId,examId,questionNumber,result,syncStatus",
      errorNotebookItems: "id,userId,examId,attemptId,questionNumber,status,createdAt,syncStatus",
      questionAnalyses: "id,examId,questionNumber,discipline,topic,createdAt,syncStatus",
      syncQueue: "id,entity,entityId,status,createdAt,updatedAt",
      deviceState: "key"
    });
  }
}

export const provalabDb = new ProvaLabDatabase();

async function runOfflineTransaction(tables: unknown[], scope: () => Promise<void>) {
  // Dexie supports arrays of tables at runtime; its overloads only type a limited table count.
  const transaction = provalabDb.transaction.bind(provalabDb) as unknown as (
    mode: "rw",
    tableList: unknown[],
    transactionScope: () => Promise<void>
  ) => Promise<void>;

  await transaction("rw", tables, scope);
}

export async function clearOfflineHistory() {
  await runOfflineTransaction(
    [
      provalabDb.exams,
      provalabDb.examFiles,
      provalabDb.examVersions,
      provalabDb.answerKeys,
      provalabDb.answerKeyItems,
      provalabDb.attempts,
      provalabDb.answers,
      provalabDb.annotations,
      provalabDb.results,
      provalabDb.questionResults,
      provalabDb.errorNotebookItems,
      provalabDb.questionAnalyses,
      provalabDb.syncQueue
    ],
    async () => {
      await Promise.all([
        provalabDb.exams.clear(),
        provalabDb.examFiles.clear(),
        provalabDb.examVersions.clear(),
        provalabDb.answerKeys.clear(),
        provalabDb.answerKeyItems.clear(),
        provalabDb.attempts.clear(),
        provalabDb.answers.clear(),
        provalabDb.annotations.clear(),
        provalabDb.results.clear(),
        provalabDb.questionResults.clear(),
        provalabDb.errorNotebookItems.clear(),
        provalabDb.questionAnalyses.clear(),
        provalabDb.syncQueue.clear()
      ]);
    }
  );
}

export async function deleteOfflineExam(examId: string) {
  const exam = await provalabDb.exams.get(examId);
  if (!exam) return;

  const staleQueueIds = (await provalabDb.syncQueue.toArray())
    .filter((item) => {
      const payload = item.payload as { examId?: string; result?: { examId?: string } };
      return item.entityId === examId || payload.examId === examId || payload.result?.examId === examId;
    })
    .map((item) => item.id);
  const now = new Date().toISOString();

  await runOfflineTransaction(
    [
      provalabDb.exams,
      provalabDb.examFiles,
      provalabDb.examVersions,
      provalabDb.answerKeys,
      provalabDb.answerKeyItems,
      provalabDb.attempts,
      provalabDb.answers,
      provalabDb.annotations,
      provalabDb.results,
      provalabDb.questionResults,
      provalabDb.errorNotebookItems,
      provalabDb.questionAnalyses,
      provalabDb.syncQueue
    ],
    async () => {
      await Promise.all([
        provalabDb.exams.delete(examId),
        provalabDb.examFiles.where("examId").equals(examId).delete(),
        provalabDb.examVersions.where("examId").equals(examId).delete(),
        provalabDb.answerKeys.where("examId").equals(examId).delete(),
        provalabDb.answerKeyItems.where("examId").equals(examId).delete(),
        provalabDb.attempts.where("examId").equals(examId).delete(),
        provalabDb.answers.where("examId").equals(examId).delete(),
        provalabDb.annotations.where("examId").equals(examId).delete(),
        provalabDb.results.where("examId").equals(examId).delete(),
        provalabDb.questionResults.where("examId").equals(examId).delete(),
        provalabDb.errorNotebookItems.where("examId").equals(examId).delete(),
        provalabDb.questionAnalyses.where("examId").equals(examId).delete(),
        provalabDb.syncQueue.bulkDelete(staleQueueIds)
      ]);

      await queueSync("exam", exam.id, {
        ...exam,
        deletedAt: now,
        updatedAt: now,
        syncStatus: "queued"
      });
    }
  );
}

export async function createOfflineExam(input: {
  examFile: File;
  answerKeyFile: File;
  noticeFile: File;
  metadata: ExamMetadataDraft;
  noticeContext: NonNullable<Exam["noticeContext"]>;
  answerKeyItems: AnswerKeyItem[];
  questionAnalyses?: QuestionAnalysis[];
  answerKeyStatus?: OfflineAnswerKey["status"];
}) {
  const now = new Date().toISOString();
  const examId = crypto.randomUUID();
  const attemptId = crypto.randomUUID();
  const answerKeyId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const userId = await getLocalOwnerId();

  const exam: OfflineExam = {
    id: examId,
    userId,
    title: input.metadata.title,
    organization: input.metadata.organization,
    contestName: input.metadata.contestName,
    positionName: input.metadata.positionName,
    year: input.metadata.year,
    examBoardId: null,
    questionCount: input.metadata.questionCount,
    discursiveQuestionCount: input.metadata.discursiveQuestionCount ?? 0,
    noticeContext: input.noticeContext,
    status: "ready",
    createdAt: now,
    updatedAt: now,
    startedAt: now,
    finishedAt: null,
    deletedAt: null,
    syncStatus: "queued"
  };

  const examFile = await makeOfflineFile({
    file: input.examFile,
    examId,
    userId,
    fileType: "exam_pdf",
    bucket: "exam-files",
    path: `${userId}/${examId}/exam.pdf`,
    now
  });

  const answerKeyFile = await makeOfflineFile({
    file: input.answerKeyFile,
    examId,
    userId,
    fileType: "answer_key_pdf",
    bucket: "exam-files",
    path: `${userId}/${examId}/answer-key.pdf`,
    now
  });

  const noticeFile = await makeOfflineFile({
    file: input.noticeFile,
    examId,
    userId,
    fileType: "notice_pdf",
    bucket: "exam-files",
    path: `${userId}/${examId}/edital.pdf`,
    now
  });

  const version = {
    id: versionId,
    examId,
    name: input.metadata.versionName,
    code: input.metadata.versionCode,
    color: null,
    isSelected: input.metadata.versionConfidence >= 0.55,
    confidence: input.metadata.versionConfidence,
    createdAt: now,
    syncStatus: "queued" as const
  };

  const answerKey: OfflineAnswerKey = {
    id: answerKeyId,
    examId,
    examVersionId: versionId,
    status: input.answerKeyStatus ?? "confirmed",
    source: "pdf_extract",
    confidence: input.metadata.answerKeyConfidence,
    createdAt: now,
    updatedAt: now,
    syncStatus: "queued"
  };

  const answerKeyItems: OfflineAnswerKeyItem[] = input.answerKeyItems.map((item) => ({
    ...item,
    id: item.id || crypto.randomUUID(),
    answerKeyId,
    examId,
    status: item.status,
    createdAt: now,
    syncStatus: "queued"
  }));

  const questionAnalyses: OfflineQuestionAnalysis[] = (input.questionAnalyses ?? []).map((analysis) => ({
    ...analysis,
    id: analysis.id || crypto.randomUUID(),
    examId,
    syncStatus: "queued"
  }));

  const attempt: OfflineAttempt = {
    id: attemptId,
    examId,
    userId,
    status: "in_progress",
    startedAt: now,
    pausedAt: null,
    finishedAt: null,
    elapsedSeconds: 0,
    currentPage: 1,
    currentQuestion: 1,
    createdAt: now,
    updatedAt: now,
    syncStatus: "queued"
  };

  await runOfflineTransaction(
    [
      provalabDb.exams,
      provalabDb.examFiles,
      provalabDb.examVersions,
      provalabDb.answerKeys,
      provalabDb.answerKeyItems,
      provalabDb.questionAnalyses,
      provalabDb.attempts,
      provalabDb.syncQueue
    ],
    async () => {
      await provalabDb.exams.put(exam);
      await provalabDb.examFiles.bulkPut([examFile, answerKeyFile, noticeFile]);
      await provalabDb.examVersions.put(version);
      await provalabDb.answerKeys.put(answerKey);
      await provalabDb.answerKeyItems.bulkPut(answerKeyItems);
      await provalabDb.questionAnalyses.bulkPut(questionAnalyses);
      await provalabDb.attempts.put(attempt);
      await queueSync("exam", exam.id, exam);
      await queueSync("exam_file", examFile.id, { ...examFile, blob: undefined });
      await queueSync("exam_file", answerKeyFile.id, { ...answerKeyFile, blob: undefined });
      await queueSync("exam_file", noticeFile.id, { ...noticeFile, blob: undefined });
      await queueSync("exam_version", version.id, version);
      await queueSync("answer_key", answerKey.id, answerKey);
      await Promise.all(answerKeyItems.map((item) => queueSync("answer_key_item", item.id, item)));
      await Promise.all(questionAnalyses.map((analysis) => queueSync("exam_question", analysis.id, analysis)));
      await queueSync("attempt", attempt.id, attempt);
    }
  );

  return { exam, attempt, examFile, answerKeyFile, noticeFile, version, answerKey, answerKeyItems, questionAnalyses };
}

/** Cria a primeira tentativa ao abrir uma prova sincronizada que ainda não possui uma. */
export async function createOfflineAttempt(examId: string) {
  const exam = await provalabDb.exams.get(examId);
  if (!exam) throw new Error("Prova não encontrada neste dispositivo.");

  const existing = await provalabDb.attempts.where("examId").equals(examId).last();
  if (existing) return existing;

  const now = new Date().toISOString();
  const attempt: OfflineAttempt = {
    id: crypto.randomUUID(),
    examId,
    userId: await getLocalOwnerId(),
    status: "in_progress",
    startedAt: now,
    pausedAt: null,
    finishedAt: null,
    elapsedSeconds: 0,
    currentPage: 1,
    currentQuestion: 1,
    createdAt: now,
    updatedAt: now,
    syncStatus: "queued"
  };

  await provalabDb.transaction("rw", provalabDb.attempts, provalabDb.syncQueue, async () => {
    await provalabDb.attempts.put(attempt);
    await queueSync("attempt", attempt.id, attempt);
  });

  return attempt;
}

export async function loadAttemptBundle(examId: string, attemptId: string): Promise<AttemptBundle | null> {
  const [exam, attempt] = await Promise.all([
    provalabDb.exams.get(examId),
    provalabDb.attempts.get(attemptId)
  ]);

  if (!exam || !attempt) return null;

  const [examFile, answerKey, answers, annotationPages, result] = await Promise.all([
    provalabDb.examFiles.where("examId").equals(examId).and((file) => file.fileType === "exam_pdf").first(),
    provalabDb.answerKeys.where("examId").equals(examId).first(),
    provalabDb.answers.where("attemptId").equals(attemptId).toArray(),
    provalabDb.annotations.where("attemptId").equals(attemptId).toArray(),
    provalabDb.results.where("attemptId").equals(attemptId).first()
  ]);

  const [answerKeyItems, questionResults] = await Promise.all([
    answerKey ? provalabDb.answerKeyItems.where("answerKeyId").equals(answerKey.id).toArray() : [],
    result ? provalabDb.questionResults.where("examResultId").equals(result.id).toArray() : []
  ]);

  return {
    exam,
    attempt,
    examFile: examFile ?? null,
    answerKey: answerKey ?? null,
    answerKeyItems: answerKeyItems.sort((a, b) => a.questionNumber - b.questionNumber),
    answers,
    annotationPages,
    result: result ?? null,
    questionResults
  };
}

export async function loadExamDocumentFiles(examId: string): Promise<ExamDocumentFiles> {
  const files = await provalabDb.examFiles.where("examId").equals(examId).toArray();
  return {
    examFile: files.find((file) => file.fileType === "exam_pdf") ?? null,
    answerKeyFile: files.find((file) => file.fileType === "answer_key_pdf") ?? null,
    noticeFile: files.find((file) => file.fileType === "notice_pdf") ?? null
  };
}

export async function loadLocalExamSummaries(): Promise<ExamSummary[]> {
  const exams = await provalabDb.exams.orderBy("updatedAt").reverse().toArray();

  return Promise.all(
    exams
      .filter((exam) => !exam.deletedAt)
      .map(async (exam) => {
        const [attempt, result, answers] = await Promise.all([
          provalabDb.attempts.where("examId").equals(exam.id).last(),
          provalabDb.results.where("examId").equals(exam.id).last(),
          provalabDb.answers.where("examId").equals(exam.id).toArray()
        ]);

        return {
          exam,
          attempt: attempt ?? null,
          result: result ?? null,
          answeredCount: answers.filter((answer) => answer.selectedAnswer).length
        };
      })
  );
}

export async function loadPerformanceDataset(): Promise<PerformanceDataset> {
  const [exams, results, questionResults, questionAnalyses] = await Promise.all([
    provalabDb.exams.toArray(),
    provalabDb.results.toArray(),
    provalabDb.questionResults.toArray(),
    provalabDb.questionAnalyses.toArray()
  ]);

  const activeExams = exams.filter((exam) => !exam.deletedAt);
  const activeExamIds = new Set(activeExams.map((exam) => exam.id));
  const activeResults = results
    .filter((result) => activeExamIds.has(result.examId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const activeResultIds = new Set(activeResults.map((result) => result.id));

  return {
    exams: activeExams,
    results: activeResults,
    questionResults: questionResults.filter((result) => activeResultIds.has(result.examResultId)),
    questionAnalyses: questionAnalyses.filter((analysis) => activeExamIds.has(analysis.examId))
  };
}

export async function loadLatestResultBundle(examId: string): Promise<LatestResultBundle | null> {
  const [exam, result] = await Promise.all([
    provalabDb.exams.get(examId),
    provalabDb.results.where("examId").equals(examId).last()
  ]);

  if (!exam || !result) return null;

  const [attempt, questionResults, questionAnalyses] = await Promise.all([
    provalabDb.attempts.get(result.attemptId),
    provalabDb.questionResults.where("examResultId").equals(result.id).toArray(),
    provalabDb.questionAnalyses.where("examId").equals(examId).toArray()
  ]);

  return {
    exam,
    attempt: attempt ?? null,
    result,
    questionResults: questionResults.sort((a, b) => a.questionNumber - b.questionNumber),
    questionAnalyses: questionAnalyses.sort((a, b) => a.questionNumber - b.questionNumber)
  };
}

export async function loadExamPdfForQuestionRepair(examId: string) {
  return provalabDb.examFiles
    .where("examId")
    .equals(examId)
    .and((file) => file.fileType === "exam_pdf")
    .first();
}

export async function saveDetectedExamStructure(
  examId: string,
  questionCount: number,
  discursiveQuestionCount: number
) {
  const exam = await provalabDb.exams.get(examId);
  if (!exam) return null;
  const normalizedQuestionCount = Math.max(1, Math.min(300, Math.round(questionCount)));
  const normalizedDiscursiveCount = Math.max(0, Math.min(20, Math.round(discursiveQuestionCount)));
  if (
    exam.questionCount === normalizedQuestionCount &&
    (exam.discursiveQuestionCount ?? 0) === normalizedDiscursiveCount
  ) return exam;

  const updated: OfflineExam = {
    ...exam,
    questionCount: normalizedQuestionCount,
    discursiveQuestionCount: normalizedDiscursiveCount,
    updatedAt: new Date().toISOString(),
    syncStatus: "queued"
  };

  await runOfflineTransaction([provalabDb.exams, provalabDb.syncQueue], async () => {
    await provalabDb.exams.put(updated);
    await queueSync("exam", updated.id, updated);
  });

  return updated;
}

export async function saveReprocessedQuestionTexts(
  examId: string,
  questions: Array<{ number: number; pageStart: number; pageEnd: number; text: string }>
) {
  const analyses = await provalabDb.questionAnalyses.where("examId").equals(examId).toArray();
  const existingByNumber = new Map(analyses.map((analysis) => [analysis.questionNumber, analysis]));
  const now = new Date().toISOString();
  const updated: OfflineQuestionAnalysis[] = questions.map((question) => {
    const existing = existingByNumber.get(question.number);
    const localClassification = inferQuestionClassification(
      question.number,
      buildQuestionAnalysisText(question.text)
    );
    const keepTrustedClassification = existing?.classificationSource === "ai" &&
      (existing.classificationConfidence ?? 0) >= 0.5;
    const trustedExisting = keepTrustedClassification ? existing : null;

    return {
      id: existing?.id ?? crypto.randomUUID(),
      examId,
      questionNumber: question.number,
      pageStart: question.pageStart,
      pageEnd: question.pageEnd,
      textContent: question.text,
      discipline: trustedExisting?.discipline ?? localClassification.discipline,
      topic: trustedExisting ? trustedExisting.topic : localClassification.topic,
      subtopic: trustedExisting ? trustedExisting.subtopic : localClassification.subtopic,
      classificationConfidence: trustedExisting
        ? trustedExisting.classificationConfidence
        : localClassification.confidence,
      classificationSource: trustedExisting ? "ai" : "local",
      createdAt: existing?.createdAt ?? now,
      syncStatus: "queued" as const
    };
  });

  if (!updated.length) return [];

  await runOfflineTransaction([provalabDb.questionAnalyses, provalabDb.syncQueue], async () => {
    await provalabDb.questionAnalyses.bulkPut(updated);
    await Promise.all(updated.map((analysis) => queueSync("exam_question", analysis.id, analysis)));
  });

  return updated;
}

export async function saveQuestionClassifications(
  examId: string,
  classifications: Array<{
    questionNumber: number;
    discipline: string;
    topic: string | null;
    subtopic: string | null;
    confidence: number;
    source?: "ai" | "local";
  }>
) {
  const classificationByQuestion = new Map(classifications.map((item) => [item.questionNumber, item]));
  const analyses = await provalabDb.questionAnalyses.where("examId").equals(examId).toArray();
  const updated = analyses.flatMap((analysis) => {
    const classification = classificationByQuestion.get(analysis.questionNumber);
    if (!classification) return [];

    return [{
      ...analysis,
      discipline: classification.discipline,
      topic: classification.topic,
      subtopic: classification.subtopic,
      classificationConfidence: classification.confidence,
      classificationSource: classification.source ?? "ai",
      syncStatus: "queued" as const
    }];
  });

  if (!updated.length) return [];

  await runOfflineTransaction([provalabDb.questionAnalyses, provalabDb.syncQueue], async () => {
    await provalabDb.questionAnalyses.bulkPut(updated);
    await Promise.all(updated.map((analysis) => queueSync("exam_question", analysis.id, analysis)));
  });

  return updated;
}

export async function saveAnswer(input: {
  attemptId: string;
  examId: string;
  questionNumber: number;
  selectedAnswer?: AnswerOption | null;
  flagged?: boolean;
}) {
  const now = new Date().toISOString();
  const id = `${input.attemptId}:${input.questionNumber}`;
  const current = await provalabDb.answers.get(id);
  const answer: OfflineUserAnswer = {
    id,
    attemptId: input.attemptId,
    examId: input.examId,
    questionNumber: input.questionNumber,
    selectedAnswer: input.selectedAnswer !== undefined ? input.selectedAnswer : current?.selectedAnswer ?? null,
    flagged: input.flagged !== undefined ? input.flagged : current?.flagged ?? false,
    answeredAt: input.selectedAnswer !== undefined ? (input.selectedAnswer ? now : null) : current?.answeredAt ?? null,
    updatedAt: now,
    syncStatus: "queued"
  };

  await provalabDb.transaction("rw", provalabDb.answers, provalabDb.attempts, provalabDb.syncQueue, async () => {
    await provalabDb.answers.put(answer);
    await provalabDb.attempts.update(input.attemptId, {
      currentQuestion: input.questionNumber,
      updatedAt: now,
      syncStatus: "queued"
    });
    await queueSync("answer", answer.id, answer);
  });

  return answer;
}

export async function savePageAnnotations(input: {
  attemptId: string;
  examId: string;
  pageNumber: number;
  strokes: AnnotationStroke[];
}) {
  const now = new Date().toISOString();
  const id = `${input.attemptId}:${input.pageNumber}`;
  const current = await provalabDb.annotations.get(id);
  const userId = await getLocalOwnerId();

  const page: OfflineAnnotationPage = {
    id,
    attemptId: input.attemptId,
    examId: input.examId,
    userId,
    pageNumber: input.pageNumber,
    strokes: input.strokes,
    createdAt: current?.createdAt ?? now,
    updatedAt: now,
    syncStatus: "queued"
  };

  await provalabDb.transaction("rw", provalabDb.annotations, provalabDb.syncQueue, async () => {
    await provalabDb.annotations.put(page);
    await queueSync("annotation", page.id, page);
  });

  return page;
}

export async function updateAttemptProgress(input: {
  attemptId: string;
  currentPage?: number;
  currentQuestion?: number;
  elapsedSeconds?: number;
  status?: OfflineAttempt["status"];
}) {
  const now = new Date().toISOString();
  const current = await provalabDb.attempts.get(input.attemptId);
  if (!current) return;

  const updated: OfflineAttempt = {
    ...current,
    ...input,
    updatedAt: now,
    syncStatus: "queued"
  };

  await provalabDb.transaction("rw", provalabDb.attempts, provalabDb.syncQueue, async () => {
    await provalabDb.attempts.put(updated);
    await queueSync("attempt", updated.id, updated);
  });
}

export async function finishAttempt(examId: string, attemptId: string) {
  const now = new Date().toISOString();
  const bundle = await loadAttemptBundle(examId, attemptId);
  if (!bundle || !bundle.answerKey) return null;

  const summary = scoreAttempt(
    bundle.answers.filter((answer) => answer.questionNumber <= bundle.exam.questionCount),
    bundle.answerKeyItems.filter((item) => item.questionNumber <= bundle.exam.questionCount),
    bundle.exam.noticeContext?.scoreRule
  );
  const resultId = crypto.randomUUID();
  const result: OfflineExamResult = {
    id: resultId,
    attemptId,
    examId,
    userId: bundle.exam.userId,
    correctCount: summary.correctCount,
    incorrectCount: summary.incorrectCount,
    blankCount: summary.blankCount,
    cancelledCount: summary.cancelledCount,
    scorePercentage: summary.scorePercentage,
    scoreValue: summary.scoreValue,
    scoreMaximum: summary.scoreMaximum,
    minimumScore: summary.minimumScore,
    approvalStatus: summary.approvalStatus,
    createdAt: now,
    syncStatus: "queued"
  };

  const questionResults: OfflineQuestionResult[] = summary.questionResults.map((questionResult) => ({
    id: crypto.randomUUID(),
    examResultId: resultId,
    attemptId,
    examId,
    questionNumber: questionResult.questionNumber,
    userAnswer: questionResult.userAnswer,
    correctAnswer: questionResult.correctAnswer,
    result: questionResult.result,
    createdAt: now,
    syncStatus: "queued"
  }));

  const errorItems: OfflineErrorNotebookItem[] = summary.questionResults
    .filter((questionResult) => questionResult.result === "incorrect")
    .map((questionResult) => ({
      id: crypto.randomUUID(),
      userId: bundle.exam.userId,
      examId,
      attemptId,
      questionId: null,
      questionNumber: questionResult.questionNumber,
      userAnswer: questionResult.userAnswer,
      correctAnswer: questionResult.correctAnswer,
      status: "pending_review" as const,
      notes: null,
      disciplineId: null,
      topicId: null,
      subtopicId: null,
      createdAt: now,
      updatedAt: now,
      syncStatus: "queued" as const
    }));

  await runOfflineTransaction(
    [
      provalabDb.results,
      provalabDb.questionResults,
      provalabDb.errorNotebookItems,
      provalabDb.attempts,
      provalabDb.exams,
      provalabDb.syncQueue
    ],
    async () => {
      await provalabDb.results.put(result);
      await provalabDb.questionResults.bulkPut(questionResults);
      if (errorItems.length > 0) {
        await provalabDb.errorNotebookItems.bulkPut(errorItems);
        for (const item of errorItems) {
          await queueSync("error_notebook_item", item.id, item);
        }
      }
      await provalabDb.attempts.update(attemptId, {
        status: "corrected",
        finishedAt: now,
        updatedAt: now,
        syncStatus: "queued"
      });
      await provalabDb.exams.update(examId, {
        status: "corrected",
        finishedAt: now,
        updatedAt: now,
        syncStatus: "queued"
      });
      await queueSync("result", result.id, { result, questionResults });
    }
  );

  return { result, questionResults, errorItems };
}

export async function loadErrorNotebookItems(filters?: {
  status?: ErrorNotebookStatus | "all";
  examId?: string;
}): Promise<Array<OfflineErrorNotebookItem & { examTitle?: string; organization?: string | null; year?: number | null }>> {
  let query = provalabDb.errorNotebookItems.orderBy("createdAt").reverse();

  let items = await query.toArray();

  if (filters?.status && filters.status !== "all") {
    items = items.filter((item) => item.status === filters.status);
  }

  if (filters?.examId) {
    items = items.filter((item) => item.examId === filters.examId);
  }

  const exams = await provalabDb.exams.toArray();
  const examMap = new Map(exams.map((e) => [e.id, e]));

  return items.map((item) => {
    const exam = examMap.get(item.examId);
    return {
      ...item,
      examTitle: exam?.title ?? "Prova",
      organization: exam?.organization ?? null,
      year: exam?.year ?? null
    };
  });
}

export async function updateErrorNotebookItem(
  id: string,
  updates: { status?: ErrorNotebookStatus; notes?: string | null }
) {
  const now = new Date().toISOString();
  const current = await provalabDb.errorNotebookItems.get(id);
  if (!current) return;

  const updated: OfflineErrorNotebookItem = {
    ...current,
    ...updates,
    updatedAt: now,
    syncStatus: "queued"
  };

  await provalabDb.transaction("rw", provalabDb.errorNotebookItems, provalabDb.syncQueue, async () => {
    await provalabDb.errorNotebookItems.put(updated);
    await queueSync("error_notebook_item", updated.id, updated);
  });

  return updated;
}

export async function deleteErrorNotebookItem(id: string) {
  const current = await provalabDb.errorNotebookItems.get(id);
  if (!current) return;

  await provalabDb.transaction("rw", provalabDb.errorNotebookItems, provalabDb.syncQueue, async () => {
    await provalabDb.errorNotebookItems.delete(id);
    await queueSync("error_notebook_item", id, { id, deleted: true });
  });
}

export async function seedStandalonePdfAttempt(file: File) {
  const metadata: ExamMetadataDraft = {
    title: file.name.replace(/\.pdf$/i, ""),
    organization: null,
    contestName: null,
    positionName: null,
    year: null,
    boardName: null,
    questionCount: 50,
    discursiveQuestionCount: 0,
    versionName: "Tipo A",
    versionCode: "A",
    metadataConfidence: 0.1,
    versionConfidence: 0.1,
    answerKeyConfidence: 0.1
  };

  const items = Array.from({ length: metadata.questionCount }, (_, index) => ({
    id: crypto.randomUUID(),
    answerKeyId: "",
    questionNumber: index + 1,
    correctAnswer: null,
    status: "unknown" as const,
    createdAt: new Date().toISOString()
  }));

  return createOfflineExam({
    examFile: file,
    answerKeyFile: file,
    noticeFile: file,
    noticeContext: createDefaultNoticeContext(),
    metadata,
    answerKeyItems: items,
    answerKeyStatus: "needs_review"
  });
}

async function makeOfflineFile(input: {
  file: File;
  examId: string;
  userId: string;
  fileType: ExamFileType;
  bucket: string;
  path: string;
  now: string;
}): Promise<OfflineExamFile> {
  return {
    id: crypto.randomUUID(),
    examId: input.examId,
    userId: input.userId,
    fileType: input.fileType,
    storageBucket: input.bucket,
    storagePath: input.path,
    originalName: input.file.name,
    mimeType: input.file.type || "application/pdf",
    sizeBytes: input.file.size,
    checksum: await calculateSha256(input.file),
    createdAt: input.now,
    blob: input.file,
    syncStatus: "queued"
  };
}

async function queueSync(entity: SyncQueueItem["entity"], entityId: string, payload: unknown) {
  const now = new Date().toISOString();

  await provalabDb.syncQueue.put({
    id: `${entity}:${entityId}`,
    entity,
    entityId,
    operation: "upsert",
    payload,
    status: "queued",
    attempts: 0,
    createdAt: now,
    updatedAt: now
  });
}

async function getLocalOwnerId() {
  const current = await provalabDb.deviceState.get(LOCAL_OWNER_KEY);
  if (current) return current.value;

  const now = new Date().toISOString();
  const value = `local-${crypto.randomUUID()}`;

  await provalabDb.deviceState.put({
    key: LOCAL_OWNER_KEY,
    value,
    updatedAt: now
  });

  return value;
}
