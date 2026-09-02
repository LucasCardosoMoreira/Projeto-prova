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
  Notebook,
  NotebookElement,
  NotebookFile,
  NotebookPage,
  NotebookSection,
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

export interface OfflineNotebook extends Notebook {
  syncStatus: SyncStatus;
}

export interface OfflineNotebookSection extends NotebookSection {
  syncStatus: SyncStatus;
}

export interface OfflineNotebookPage extends NotebookPage {
  syncStatus: SyncStatus;
}

export interface OfflineNotebookElement extends NotebookElement {
  syncStatus: SyncStatus;
}

export interface OfflineNotebookFile extends NotebookFile {
  blob: Blob;
  syncStatus: SyncStatus;
}

export interface SyncQueueItem {
  id: string;
  entity: "exam" | "exam_file" | "exam_version" | "answer_key" | "answer_key_item" | "exam_question" | "attempt" | "answer" | "annotation" | "result" | "error_notebook_item" | "notebook" | "notebook_section" | "notebook_page" | "notebook_element" | "notebook_file";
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

export interface NotebookBundle {
  notebook: OfflineNotebook;
  sections: OfflineNotebookSection[];
  pages: OfflineNotebookPage[];
  elements: OfflineNotebookElement[];
  files: OfflineNotebookFile[];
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
  notebooks!: Table<OfflineNotebook, string>;
  notebookSections!: Table<OfflineNotebookSection, string>;
  notebookPages!: Table<OfflineNotebookPage, string>;
  notebookElements!: Table<OfflineNotebookElement, string>;
  notebookFiles!: Table<OfflineNotebookFile, string>;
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

    this.version(6).stores({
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
      notebooks: "id,userId,isFavorite,updatedAt,deletedAt,syncStatus",
      notebookSections: "id,notebookId,userId,position,updatedAt,syncStatus",
      notebookPages: "id,notebookId,sectionId,userId,position,updatedAt,deletedAt,syncStatus",
      notebookElements: "id,pageId,notebookId,userId,elementType,zIndex,updatedAt,deletedAt,syncStatus",
      notebookFiles: "id,notebookId,userId,fileType,createdAt,syncStatus",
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

export async function clearOfflineStudyData() {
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
      provalabDb.notebooks,
      provalabDb.notebookSections,
      provalabDb.notebookPages,
      provalabDb.notebookElements,
      provalabDb.notebookFiles,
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
        provalabDb.notebooks.clear(),
        provalabDb.notebookSections.clear(),
        provalabDb.notebookPages.clear(),
        provalabDb.notebookElements.clear(),
        provalabDb.notebookFiles.clear(),
        provalabDb.syncQueue.clear()
      ]);
    }
  );
}

export async function clearOfflineHistory() {
  await clearOfflineStudyData();
}

export async function prepareOfflineWorkspaceForUser(userId: string) {
  const currentOwner = await provalabDb.deviceState.get(LOCAL_OWNER_KEY);
  const previousOwnerId = currentOwner?.value;

  // Dados já vinculados a outra conta não podem aparecer na nova sessão deste dispositivo.
  if (previousOwnerId && previousOwnerId !== userId && !previousOwnerId.startsWith("local-")) {
    await clearOfflineStudyData();
  }

  await provalabDb.deviceState.put({
    key: LOCAL_OWNER_KEY,
    value: userId,
    updatedAt: new Date().toISOString()
  });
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
  const currentOwner = await provalabDb.deviceState.get(LOCAL_OWNER_KEY);
  const exams = (await provalabDb.exams.orderBy("updatedAt").reverse().toArray())
    .filter((exam) => !currentOwner || exam.userId === currentOwner.value);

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

export async function createOfflineNotebook(input: {
  title: string;
  description?: string | null;
  category?: string | null;
  coverType?: OfflineNotebook["coverType"];
  coverValue?: string;
  icon?: string;
  isFavorite?: boolean;
}) {
  const now = new Date().toISOString();
  const userId = await getLocalOwnerId();
  const notebook: OfflineNotebook = {
    id: crypto.randomUUID(),
    userId,
    title: input.title.trim() || "Caderno sem título",
    description: input.description?.trim() || null,
    category: input.category?.trim() || null,
    coverType: input.coverType ?? "color",
    coverValue: input.coverValue || "#4f46e5",
    icon: input.icon || "BookOpen",
    isFavorite: Boolean(input.isFavorite),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: "queued"
  };

  await provalabDb.transaction("rw", provalabDb.notebooks, provalabDb.syncQueue, async () => {
    await provalabDb.notebooks.put(notebook);
    await queueSync("notebook", notebook.id, notebook);
  });

  return notebook;
}

export async function loadLocalNotebooks() {
  const currentOwner = await provalabDb.deviceState.get(LOCAL_OWNER_KEY);
  return (await provalabDb.notebooks.orderBy("updatedAt").reverse().toArray())
    .filter((notebook) => !notebook.deletedAt && (!currentOwner || notebook.userId === currentOwner.value));
}

export async function updateOfflineNotebook(notebookId: string, patch: Partial<Pick<OfflineNotebook, "title" | "description" | "category" | "coverType" | "coverValue" | "icon" | "isFavorite">>) {
  const current = await provalabDb.notebooks.get(notebookId);
  if (!current || current.deletedAt) return null;
  const updated = { ...current, ...patch, updatedAt: new Date().toISOString(), syncStatus: "queued" as const };
  await provalabDb.transaction("rw", provalabDb.notebooks, provalabDb.syncQueue, async () => {
    await provalabDb.notebooks.put(updated);
    await queueSync("notebook", updated.id, updated);
  });
  return updated;
}

export async function deleteOfflineNotebook(notebookId: string) {
  const current = await provalabDb.notebooks.get(notebookId);
  if (!current || current.deletedAt) return;
  const now = new Date().toISOString();
  const deleted = { ...current, deletedAt: now, updatedAt: now, syncStatus: "queued" as const };
  await provalabDb.transaction("rw", provalabDb.notebooks, provalabDb.syncQueue, async () => {
    await provalabDb.notebooks.put(deleted);
    await queueSync("notebook", deleted.id, { ...deleted, deleted: true });
  });
}

export async function loadNotebookBundle(notebookId: string): Promise<NotebookBundle | null> {
  const notebook = await provalabDb.notebooks.get(notebookId);
  const currentOwner = await provalabDb.deviceState.get(LOCAL_OWNER_KEY);
  if (!notebook || notebook.deletedAt || (currentOwner && notebook.userId !== currentOwner.value)) return null;

  const [sections, pages, elements, files] = await Promise.all([
    provalabDb.notebookSections.where("notebookId").equals(notebookId).toArray(),
    provalabDb.notebookPages.where("notebookId").equals(notebookId).toArray(),
    provalabDb.notebookElements.where("notebookId").equals(notebookId).toArray(),
    provalabDb.notebookFiles.where("notebookId").equals(notebookId).toArray()
  ]);

  return {
    notebook,
    sections: sections.sort((a, b) => a.position - b.position),
    pages: pages.filter((page) => !page.deletedAt).sort((a, b) => a.position - b.position),
    elements: elements.filter((element) => !element.deletedAt).sort((a, b) => a.zIndex - b.zIndex),
    files
  };
}

export async function createOfflineNotebookPage(input: {
  notebookId: string;
  title?: string;
  pageType: OfflineNotebookPage["pageType"];
  width: number | null;
  height: number | null;
  unit: OfflineNotebookPage["unit"];
  orientation: OfflineNotebookPage["orientation"];
  backgroundType: OfflineNotebookPage["backgroundType"];
  sectionId?: string | null;
  sourceType?: OfflineNotebookPage["sourceType"];
  sourceFileId?: string | null;
  sourcePdfPage?: number | null;
}) {
  const now = new Date().toISOString();
  const notebook = await provalabDb.notebooks.get(input.notebookId);
  if (!notebook || notebook.deletedAt) throw new Error("Caderno não encontrado neste dispositivo.");
  const pages = await provalabDb.notebookPages.where("notebookId").equals(input.notebookId).toArray();
  const position = pages.filter((page) => !page.deletedAt).reduce((max, page) => Math.max(max, page.position), 0) + 1;
  const page: OfflineNotebookPage = {
    id: crypto.randomUUID(),
    notebookId: input.notebookId,
    sectionId: input.sectionId ?? null,
    userId: notebook.userId,
    title: input.title?.trim() || `Página ${position}`,
    pageType: input.pageType,
    width: input.width,
    height: input.height,
    unit: input.unit,
    orientation: input.orientation,
    backgroundType: input.pageType === "infinite" ? "blank" : input.backgroundType,
    position,
    sourceType: input.sourceType ?? "blank",
    sourceFileId: input.sourceFileId ?? null,
    sourcePdfPage: input.sourcePdfPage ?? null,
    viewportX: 0,
    viewportY: 0,
    viewportZoom: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: "queued"
  };
  const updatedNotebook = { ...notebook, updatedAt: now, syncStatus: "queued" as const };

  await runOfflineTransaction([provalabDb.notebookPages, provalabDb.notebooks, provalabDb.syncQueue], async () => {
    await provalabDb.notebookPages.put(page);
    await provalabDb.notebooks.put(updatedNotebook);
    await queueSync("notebook_page", page.id, page);
    await queueSync("notebook", updatedNotebook.id, updatedNotebook);
  });
  return page;
}

export async function updateOfflineNotebookPage(pageId: string, patch: Partial<Pick<OfflineNotebookPage, "title" | "position" | "viewportX" | "viewportY" | "viewportZoom" | "backgroundType">>) {
  const current = await provalabDb.notebookPages.get(pageId);
  if (!current || current.deletedAt) return null;
  const updated = { ...current, ...patch, backgroundType: current.pageType === "infinite" ? "blank" : patch.backgroundType ?? current.backgroundType, updatedAt: new Date().toISOString(), syncStatus: "queued" as const };
  await provalabDb.transaction("rw", provalabDb.notebookPages, provalabDb.syncQueue, async () => {
    await provalabDb.notebookPages.put(updated);
    await queueSync("notebook_page", updated.id, updated);
  });
  return updated;
}

export async function reorderOfflineNotebookPages(notebookId: string, orderedPageIds: string[]) {
  const pages = await provalabDb.notebookPages.where("notebookId").equals(notebookId).toArray();
  const byId = new Map(pages.map((page) => [page.id, page]));
  const now = new Date().toISOString();
  const updated = orderedPageIds.flatMap((id, index) => {
    const page = byId.get(id);
    return page && !page.deletedAt ? [{ ...page, position: index + 1, updatedAt: now, syncStatus: "queued" as const }] : [];
  });
  if (!updated.length) return;
  await runOfflineTransaction([provalabDb.notebookPages, provalabDb.syncQueue], async () => {
    await provalabDb.notebookPages.bulkPut(updated);
    await Promise.all(updated.map((page) => queueSync("notebook_page", page.id, page)));
  });
}

export async function duplicateOfflineNotebookPage(pageId: string) {
  const source = await provalabDb.notebookPages.get(pageId);
  if (!source || source.deletedAt) return null;
  const copy = await createOfflineNotebookPage({
    notebookId: source.notebookId,
    title: `${source.title} (cópia)`,
    pageType: source.pageType,
    width: source.width,
    height: source.height,
    unit: source.unit,
    orientation: source.orientation,
    backgroundType: source.backgroundType,
    sectionId: source.sectionId,
    sourceType: source.sourceType,
    sourceFileId: source.sourceFileId,
    sourcePdfPage: source.sourcePdfPage
  });
  const sourceElements = await provalabDb.notebookElements.where("pageId").equals(source.id).toArray();
  await Promise.all(sourceElements.filter((element) => !element.deletedAt).map((element) => saveOfflineNotebookElement({
    ...element,
    id: crypto.randomUUID(),
    pageId: copy.id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  })));
  return copy;
}

export async function deleteOfflineNotebookPage(pageId: string) {
  const page = await provalabDb.notebookPages.get(pageId);
  if (!page || page.deletedAt) return;
  const now = new Date().toISOString();
  const deleted = { ...page, deletedAt: now, updatedAt: now, syncStatus: "queued" as const };
  await provalabDb.transaction("rw", provalabDb.notebookPages, provalabDb.syncQueue, async () => {
    await provalabDb.notebookPages.put(deleted);
    await queueSync("notebook_page", page.id, { ...deleted, deleted: true });
  });
}

export async function saveOfflineNotebookElement(input: Omit<OfflineNotebookElement, "syncStatus">) {
  const existing = await provalabDb.notebookElements.get(input.id);
  const element: OfflineNotebookElement = {
    ...input,
    createdAt: existing?.createdAt ?? input.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deletedAt: null,
    syncStatus: "queued"
  };
  await provalabDb.transaction("rw", provalabDb.notebookElements, provalabDb.syncQueue, async () => {
    await provalabDb.notebookElements.put(element);
    await queueSync("notebook_element", element.id, element);
  });
  return element;
}

export async function deleteOfflineNotebookElement(id: string) {
  const current = await provalabDb.notebookElements.get(id);
  if (!current || current.deletedAt) return;
  const deleted = { ...current, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), syncStatus: "queued" as const };
  await provalabDb.transaction("rw", provalabDb.notebookElements, provalabDb.syncQueue, async () => {
    await provalabDb.notebookElements.put(deleted);
    await queueSync("notebook_element", id, { ...deleted, deleted: true });
  });
}

export async function saveOfflineNotebookFile(input: { notebookId: string; file: File; fileType: OfflineNotebookFile["fileType"] }) {
  const notebook = await provalabDb.notebooks.get(input.notebookId);
  if (!notebook || notebook.deletedAt) throw new Error("Caderno não encontrado neste dispositivo.");
  const now = new Date().toISOString();
  const extension = input.file.name.includes(".") ? input.file.name.split(".").pop() : "bin";
  const file: OfflineNotebookFile = {
    id: crypto.randomUUID(),
    notebookId: notebook.id,
    userId: notebook.userId,
    storageBucket: "notebook-files",
    storagePath: `${notebook.userId}/${notebook.id}/${input.fileType}s/${crypto.randomUUID()}.${extension}`,
    fileType: input.fileType,
    mimeType: input.file.type || "application/octet-stream",
    originalName: input.file.name,
    sizeBytes: input.file.size,
    checksum: await calculateSha256(input.file),
    createdAt: now,
    blob: input.file,
    syncStatus: "queued"
  };
  await provalabDb.transaction("rw", provalabDb.notebookFiles, provalabDb.syncQueue, async () => {
    await provalabDb.notebookFiles.put(file);
    await queueSync("notebook_file", file.id, { ...file, blob: undefined });
  });
  return file;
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
