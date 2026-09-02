"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { createDefaultNoticeContext } from "@/features/processing/notice-extractor";
import {
  provalabDb,
  prepareOfflineWorkspaceForUser,
  type OfflineAnnotationPage,
  type OfflineAnswerKey,
  type OfflineAnswerKeyItem,
  type OfflineAttempt,
  type OfflineExam,
  type OfflineExamFile,
  type OfflineExamResult,
  type OfflineErrorNotebookItem,
  type OfflineNotebook,
  type OfflineNotebookElement,
  type OfflineNotebookFile,
  type OfflineNotebookPage,
  type OfflineNotebookSection,
  type OfflineQuestionAnalysis,
  type OfflineQuestionResult,
  type OfflineUserAnswer
} from "@/features/offline/local-db";

export interface SyncReport {
  pushed: number;
  failed: number;
  skipped: number;
}

export interface CloudSyncReport extends SyncReport {
  pulled: number;
  downloadedFiles: number;
}

async function runCloudTransaction(tables: unknown[], scope: () => Promise<void>) {
  const transaction = provalabDb.transaction.bind(provalabDb) as unknown as (
    mode: "rw",
    tableList: unknown[],
    transactionScope: () => Promise<void>
  ) => Promise<void>;

  await transaction("rw", tables, scope);
}

const ENTITY_SYNC_ORDER: Record<string, number> = {
  exam: 0,
  exam_file: 1,
  exam_version: 2,
  answer_key: 3,
  answer_key_item: 4,
  exam_question: 5,
  attempt: 6,
  answer: 7,
  annotation: 8,
  result: 9,
  error_notebook_item: 10,
  notebook: 11,
  notebook_section: 12,
  notebook_page: 13,
  notebook_file: 14,
  notebook_element: 15
};

export async function flushSyncQueue(): Promise<SyncReport> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase || !navigator.onLine) return { pushed: 0, failed: 0, skipped: 0 };

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) return { pushed: 0, failed: 0, skipped: 0 };

  await prepareOfflineWorkspaceForUser(user.id);

  const items = (await provalabDb.syncQueue.where("status").anyOf("queued", "failed").toArray())
    .sort((a, b) => {
      const entityOrder = (ENTITY_SYNC_ORDER[a.entity] ?? 99) - (ENTITY_SYNC_ORDER[b.entity] ?? 99);
      if (entityOrder !== 0) return entityOrder;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    })
    .slice(0, 50);
  let pushed = 0;
  let failed = 0;
  let skipped = 0;

  for (const item of items) {
    await provalabDb.syncQueue.update(item.id, {
      status: "processing",
      attempts: item.attempts + 1,
      updatedAt: new Date().toISOString()
    });

    try {
      const didPush = await pushItem(item.entity, item.payload, user.id);

      if (didPush) {
        pushed += 1;
        await provalabDb.syncQueue.delete(item.id);
      } else {
        skipped += 1;
        await provalabDb.syncQueue.update(item.id, {
          status: "queued",
          updatedAt: new Date().toISOString()
        });
      }
    } catch {
      failed += 1;
      await provalabDb.syncQueue.update(item.id, {
        status: "failed",
        updatedAt: new Date().toISOString()
      });
    }
  }

  return { pushed, failed, skipped };
}

/**
 * Mantém a cópia offline alinhada com a conta logada. A fila local sempre é
 * enviada primeiro; em seguida, provas e PDFs criados em outro dispositivo
 * são baixados para que possam ser abertos sem uma nova importação.
 */
export async function synchronizeCloudState(): Promise<CloudSyncReport> {
  const pushed = await flushSyncQueue();
  const [pulled, notebookPull] = await Promise.all([pullCloudState(), pullNotebookCloudState()]);

  return {
    ...pushed,
    pulled: pulled.pulled + notebookPull.pulled,
    downloadedFiles: pulled.downloadedFiles + notebookPull.downloadedFiles
  };
}

async function pullCloudState(): Promise<{ pulled: number; downloadedFiles: number }> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase || !navigator.onLine) return { pulled: 0, downloadedFiles: 0 };

  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { pulled: 0, downloadedFiles: 0 };

  const { data: examRows, error: examsError } = await supabase
    .from("exams")
    .select("*")
    .eq("user_id", user.id);
  if (examsError) throw examsError;

  const examIds = (examRows ?? []).map((exam) => exam.id);
  if (!examIds.length) return { pulled: 0, downloadedFiles: 0 };

  const [
    filesResult,
    versionsResult,
    answerKeysResult,
    questionsResult,
    attemptsResult,
    annotationsResult,
    resultsResult,
    errorNotebookResult
  ] = await Promise.all([
    supabase.from("exam_files").select("*").in("exam_id", examIds),
    supabase.from("exam_versions").select("*").in("exam_id", examIds),
    supabase.from("answer_keys").select("*").in("exam_id", examIds),
    supabase.from("exam_questions").select("*").in("exam_id", examIds),
    supabase.from("exam_attempts").select("*").eq("user_id", user.id).in("exam_id", examIds),
    supabase.from("annotations").select("*").eq("user_id", user.id).in("exam_id", examIds),
    supabase.from("exam_results").select("*").eq("user_id", user.id).in("exam_id", examIds),
    supabase.from("error_notebook_items").select("*").eq("user_id", user.id)
  ]);

  const initialResults = [filesResult, versionsResult, answerKeysResult, questionsResult, attemptsResult, annotationsResult, resultsResult, errorNotebookResult];
  const initialError = initialResults.find((result) => result.error)?.error;
  if (initialError) throw initialError;

  const answerKeyIds = (answerKeysResult.data ?? []).map((answerKey) => answerKey.id);
  const attemptIds = (attemptsResult.data ?? []).map((attempt) => attempt.id);
  const resultIds = (resultsResult.data ?? []).map((result) => result.id);
  const [answerKeyItemsResult, answersResult, questionResultsResult] = await Promise.all([
    answerKeyIds.length ? supabase.from("answer_key_items").select("*").in("answer_key_id", answerKeyIds) : Promise.resolve({ data: [], error: null }),
    attemptIds.length ? supabase.from("user_answers").select("*").in("attempt_id", attemptIds) : Promise.resolve({ data: [], error: null }),
    resultIds.length ? supabase.from("question_results").select("*").in("exam_result_id", resultIds) : Promise.resolve({ data: [], error: null })
  ]);
  const dependentError = [answerKeyItemsResult, answersResult, questionResultsResult].find((result) => result.error)?.error;
  if (dependentError) throw dependentError;

  const queuedIds = new Set((await provalabDb.syncQueue.toArray()).map((item) => item.id));
  const fileRecords = await Promise.all((filesResult.data ?? []).map(async (file) => {
    const localFile = await provalabDb.examFiles.get(file.id);
    const needsDownload = !localFile?.blob || localFile.checksum !== file.checksum || localFile.storagePath !== file.storage_path;
    let blob = localFile?.blob;

    if (needsDownload) {
      const download = await supabase.storage.from(file.storage_bucket).download(file.storage_path);
      if (download.error || !download.data) return localFile ?? null;
      blob = download.data;
    }

    if (!blob) return null;
    return {
      id: file.id,
      examId: file.exam_id,
      userId: file.user_id,
      fileType: file.file_type,
      storageBucket: file.storage_bucket,
      storagePath: file.storage_path,
      originalName: file.original_name,
      mimeType: file.mime_type,
      sizeBytes: Number(file.size_bytes),
      checksum: file.checksum,
      createdAt: file.created_at,
      blob,
      syncStatus: "synced" as const
    } satisfies OfflineExamFile;
  }));

  const shouldWrite = (entity: string, entityId: string) => !queuedIds.has(`${entity}:${entityId}`);
  const syncedExams = (examRows ?? []).filter((exam) => shouldWrite("exam", exam.id)).map((exam) => ({
    id: exam.id,
    userId: exam.user_id,
    title: exam.title,
    organization: exam.organization,
    contestName: exam.contest_name,
    positionName: exam.position_name,
    year: exam.year,
    examBoardId: exam.exam_board_id,
    questionCount: exam.question_count,
    discursiveQuestionCount: exam.discursive_question_count ?? 0,
    noticeContext: normalizeNoticeContext(exam.notice_context),
    status: exam.status,
    createdAt: exam.created_at,
    updatedAt: exam.updated_at,
    startedAt: exam.started_at,
    finishedAt: exam.finished_at,
    deletedAt: exam.deleted_at,
    syncStatus: "synced" as const
  })) as OfflineExam[];
  const syncedFiles = fileRecords
    .filter((file): file is OfflineExamFile => file !== null)
    .filter((file) => shouldWrite("exam_file", file.id));
  const syncedVersions = (versionsResult.data ?? []).filter((version) => shouldWrite("exam_version", version.id)).map((version) => ({
    id: version.id, examId: version.exam_id, name: version.name, code: version.code, color: version.color,
    isSelected: version.is_selected, confidence: version.confidence, createdAt: version.created_at, syncStatus: "synced" as const
  }));
  const syncedAnswerKeys = (answerKeysResult.data ?? []).filter((answerKey) => shouldWrite("answer_key", answerKey.id)).map((answerKey) => ({
    id: answerKey.id, examId: answerKey.exam_id, examVersionId: answerKey.exam_version_id, status: answerKey.status,
    source: answerKey.source, confidence: answerKey.confidence, createdAt: answerKey.created_at, updatedAt: answerKey.updated_at, syncStatus: "synced" as const
  })) as OfflineAnswerKey[];
  const syncedAnswerKeyItems = (answerKeyItemsResult.data ?? []).filter((item) => shouldWrite("answer_key_item", item.id)).map((item) => {
    const answerKey = (answerKeysResult.data ?? []).find((key) => key.id === item.answer_key_id);
    return {
      id: item.id, answerKeyId: item.answer_key_id, examId: answerKey?.exam_id ?? "", questionNumber: item.question_number,
      correctAnswer: item.correct_answer, status: item.status, createdAt: item.created_at, syncStatus: "synced" as const
    };
  }).filter((item) => Boolean(item.examId)) as OfflineAnswerKeyItem[];
  const syncedAttempts = (attemptsResult.data ?? []).filter((attempt) => shouldWrite("attempt", attempt.id)).map((attempt) => ({
    id: attempt.id, examId: attempt.exam_id, userId: attempt.user_id, status: attempt.status, startedAt: attempt.started_at,
    pausedAt: attempt.paused_at, finishedAt: attempt.finished_at, elapsedSeconds: attempt.elapsed_seconds, currentPage: attempt.current_page,
    currentQuestion: attempt.current_question, createdAt: attempt.created_at, updatedAt: attempt.updated_at, syncStatus: "synced" as const
  })) as OfflineAttempt[];
  const syncedAnswers = (answersResult.data ?? []).map((answer) => ({
    id: `${answer.attempt_id}:${answer.question_number}`,
    attemptId: answer.attempt_id,
    examId: (attemptsResult.data ?? []).find((attempt) => attempt.id === answer.attempt_id)?.exam_id ?? "",
    questionNumber: answer.question_number,
    selectedAnswer: answer.selected_answer,
    flagged: answer.flagged,
    answeredAt: answer.answered_at,
    updatedAt: answer.updated_at,
    syncStatus: "synced" as const
  })).filter((answer) => Boolean(answer.examId) && shouldWrite("answer", answer.id)) as OfflineUserAnswer[];
  const syncedAnnotations = (annotationsResult.data ?? []).map((annotation) => ({
    id: `${annotation.attempt_id}:${annotation.page_number}`,
    attemptId: annotation.attempt_id, examId: annotation.exam_id, userId: annotation.user_id, pageNumber: annotation.page_number,
    strokes: Array.isArray(annotation.payload?.strokes) ? annotation.payload.strokes : [], createdAt: annotation.created_at,
    updatedAt: annotation.updated_at, syncStatus: "synced" as const
  })).filter((annotation) => shouldWrite("annotation", annotation.id)) as OfflineAnnotationPage[];
  const syncedResults = (resultsResult.data ?? []).filter((result) => shouldWrite("result", result.id)).map((result) => ({
    id: result.id, attemptId: result.attempt_id, examId: result.exam_id, userId: result.user_id, correctCount: result.correct_count,
    incorrectCount: result.incorrect_count, blankCount: result.blank_count, cancelledCount: result.cancelled_count,
    scorePercentage: Number(result.score_percentage),
    scoreValue: result.score_value === null || result.score_value === undefined ? undefined : Number(result.score_value),
    scoreMaximum: result.score_maximum === null || result.score_maximum === undefined ? null : Number(result.score_maximum),
    minimumScore: result.minimum_score === null || result.minimum_score === undefined ? null : Number(result.minimum_score),
    approvalStatus: result.approval_status ?? undefined,
    createdAt: result.created_at,
    syncStatus: "synced" as const
  })) as OfflineExamResult[];
  const syncedQuestionResults = (questionResultsResult.data ?? []).map((result) => {
    const examResult = (resultsResult.data ?? []).find((entry) => entry.id === result.exam_result_id);
    return {
      id: result.id, examResultId: result.exam_result_id, attemptId: examResult?.attempt_id ?? "", examId: examResult?.exam_id ?? "",
      questionNumber: result.question_number, userAnswer: result.user_answer, correctAnswer: result.correct_answer,
      result: result.result, createdAt: result.created_at, syncStatus: "synced" as const
    };
  }).filter((result) => Boolean(result.attemptId) && shouldWrite("result", result.examResultId)) as OfflineQuestionResult[];
  const syncedAnalyses = (questionsResult.data ?? []).map((question) => ({
    id: question.id, examId: question.exam_id, questionNumber: question.number, pageStart: question.page_start, pageEnd: question.page_end,
    textContent: question.text_content ?? "", discipline: question.classification_discipline ?? null,
    topic: question.classification_topic ?? null, subtopic: question.classification_subtopic ?? null,
    classificationConfidence: question.classification_confidence,
    classificationSource: question.classification_source === "ai" ? ("ai" as const) : ("local" as const),
    createdAt: question.created_at, syncStatus: "synced" as const
  })) as OfflineQuestionAnalysis[];
  const syncedErrorNotebookItems = (errorNotebookResult.data ?? []).filter((item) => shouldWrite("error_notebook_item", item.id)).map((item) => ({
    id: item.id, userId: item.user_id, examId: item.exam_id, attemptId: item.attempt_id, questionId: item.question_id,
    questionNumber: item.question_number, userAnswer: item.user_answer, correctAnswer: item.correct_answer, status: item.status,
    notes: item.notes, disciplineId: item.discipline_id, topicId: item.topic_id, subtopicId: item.subtopic_id,
    createdAt: item.created_at, updatedAt: item.updated_at, syncStatus: "synced" as const
  })) as OfflineErrorNotebookItem[];

  await runCloudTransaction(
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
      provalabDb.questionAnalyses,
      provalabDb.errorNotebookItems,
      provalabDb.deviceState
    ],
    async () => {
      await Promise.all([
        provalabDb.exams.bulkPut(syncedExams),
        provalabDb.examFiles.bulkPut(syncedFiles),
        provalabDb.examVersions.bulkPut(syncedVersions),
        provalabDb.answerKeys.bulkPut(syncedAnswerKeys),
        provalabDb.answerKeyItems.bulkPut(syncedAnswerKeyItems),
        provalabDb.attempts.bulkPut(syncedAttempts),
        provalabDb.answers.bulkPut(syncedAnswers),
        provalabDb.annotations.bulkPut(syncedAnnotations),
        provalabDb.results.bulkPut(syncedResults),
        provalabDb.questionResults.bulkPut(syncedQuestionResults),
        provalabDb.questionAnalyses.bulkPut(syncedAnalyses),
        provalabDb.errorNotebookItems.bulkPut(syncedErrorNotebookItems),
        provalabDb.deviceState.put({ key: "localOwnerId", value: user.id, updatedAt: new Date().toISOString() })
      ]);
    }
  );

  return {
    pulled: syncedExams.length,
    downloadedFiles: syncedFiles.filter((file) => !queuedIds.has(`exam_file:${file.id}`)).length
  };
}

async function pullNotebookCloudState(): Promise<{ pulled: number; downloadedFiles: number }> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase || !navigator.onLine) return { pulled: 0, downloadedFiles: 0 };

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { pulled: 0, downloadedFiles: 0 };

  const { data: notebookRows, error: notebookError } = await supabase
    .from("notebooks")
    .select("*")
    .eq("user_id", user.id)
    .is("deleted_at", null);
  if (notebookError) throw notebookError;
  const notebookIds = (notebookRows ?? []).map((notebook) => notebook.id);
  if (!notebookIds.length) return { pulled: 0, downloadedFiles: 0 };

  const [sectionsResult, pagesResult, elementsResult, filesResult] = await Promise.all([
    supabase.from("notebook_sections").select("*").in("notebook_id", notebookIds),
    supabase.from("notebook_pages").select("*").in("notebook_id", notebookIds),
    supabase.from("page_elements").select("*").in("notebook_id", notebookIds),
    supabase.from("notebook_files").select("*").in("notebook_id", notebookIds)
  ]);
  const error = [sectionsResult, pagesResult, elementsResult, filesResult].find((result) => result.error)?.error;
  if (error) throw error;

  const queuedIds = new Set((await provalabDb.syncQueue.toArray()).map((item) => item.id));
  const shouldWrite = (entity: string, id: string) => !queuedIds.has(`${entity}:${id}`);
  const remoteFiles: Array<OfflineNotebookFile | null> = await Promise.all((filesResult.data ?? []).map(async (file) => {
    const local = await provalabDb.notebookFiles.get(file.id);
    let blob = local?.blob;
    if (!blob || local?.storagePath !== file.storage_path || local?.checksum !== file.checksum) {
      const download = await supabase.storage.from(file.storage_bucket).download(file.storage_path);
      if (download.error || !download.data) return null;
      blob = download.data;
    }
    if (!blob) return null;
    return {
      id: file.id,
      notebookId: file.notebook_id,
      userId: file.user_id,
      storageBucket: file.storage_bucket,
      storagePath: file.storage_path,
      fileType: file.file_type,
      mimeType: file.mime_type,
      originalName: file.original_name,
      sizeBytes: Number(file.size_bytes),
      checksum: file.checksum,
      createdAt: file.created_at,
      blob,
      syncStatus: "synced" as const
    } satisfies OfflineNotebookFile;
  }));

  const notebooks = (notebookRows ?? []).filter((row) => shouldWrite("notebook", row.id)).map((row) => ({
    id: row.id, userId: row.user_id, title: row.title, description: row.description, category: row.category,
    coverType: row.cover_type, coverValue: row.cover_value, icon: row.icon, isFavorite: row.is_favorite,
    createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at, syncStatus: "synced" as const
  })) as OfflineNotebook[];
  const sections = (sectionsResult.data ?? []).filter((row) => shouldWrite("notebook_section", row.id)).map((row) => ({
    id: row.id, notebookId: row.notebook_id, userId: row.user_id, title: row.title, position: row.position,
    createdAt: row.created_at, updatedAt: row.updated_at, syncStatus: "synced" as const
  })) as OfflineNotebookSection[];
  const pages = (pagesResult.data ?? []).filter((row) => shouldWrite("notebook_page", row.id)).map((row) => ({
    id: row.id, notebookId: row.notebook_id, sectionId: row.section_id, userId: row.user_id, title: row.title,
    pageType: row.page_type, width: row.width, height: row.height, unit: row.unit, orientation: row.orientation,
    backgroundType: row.background_type, position: row.position, sourceType: row.source_type,
    sourceFileId: row.source_file_id, sourcePdfPage: row.source_pdf_page, viewportX: Number(row.viewport_x),
    viewportY: Number(row.viewport_y), viewportZoom: Number(row.viewport_zoom), createdAt: row.created_at,
    updatedAt: row.updated_at, deletedAt: row.deleted_at, syncStatus: "synced" as const
  })) as OfflineNotebookPage[];
  const elements = (elementsResult.data ?? []).filter((row) => shouldWrite("notebook_element", row.id)).map((row) => ({
    id: row.id, pageId: row.page_id, notebookId: row.notebook_id, userId: row.user_id, elementType: row.element_type,
    x: Number(row.x), y: Number(row.y), width: row.width === null ? null : Number(row.width),
    height: row.height === null ? null : Number(row.height), rotation: Number(row.rotation), zIndex: row.z_index,
    payload: row.payload ?? {}, createdAt: row.created_at, updatedAt: row.updated_at, deletedAt: row.deleted_at,
    syncStatus: "synced" as const
  })) as OfflineNotebookElement[];
  const files = remoteFiles
    .filter((file): file is OfflineNotebookFile => file !== null)
    .filter((file) => shouldWrite("notebook_file", file.id));

  await runCloudTransaction(
    [provalabDb.notebooks, provalabDb.notebookSections, provalabDb.notebookPages, provalabDb.notebookElements, provalabDb.notebookFiles],
    async () => {
      await Promise.all([
        provalabDb.notebooks.bulkPut(notebooks),
        provalabDb.notebookSections.bulkPut(sections),
        provalabDb.notebookPages.bulkPut(pages),
        provalabDb.notebookElements.bulkPut(elements),
        provalabDb.notebookFiles.bulkPut(files)
      ]);
    }
  );

  return { pulled: notebooks.length + pages.length + elements.length, downloadedFiles: files.length };
}

async function pushItem(entity: string, payload: unknown, userId: string) {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) return false;

  if (entity === "exam") {
    const exam = payload as OfflineExam;
    const { error } = await supabase.from("exams").upsert({
      id: exam.id,
      user_id: userId,
      title: exam.title,
      organization: exam.organization,
      contest_name: exam.contestName,
      position_name: exam.positionName,
      year: exam.year,
      question_count: exam.questionCount,
      discursive_question_count: exam.discursiveQuestionCount ?? 0,
      notice_context: normalizeNoticeContext(exam.noticeContext),
      status: exam.status,
      started_at: exam.startedAt,
      finished_at: exam.finishedAt,
      deleted_at: exam.deletedAt,
      created_at: exam.createdAt,
      updated_at: exam.updatedAt
    });

    if (error) throw error;
    return true;
  }

  if (entity === "exam_file") {
    const queuedFile = payload as OfflineExamFile;
    const file = await provalabDb.examFiles.get(queuedFile.id);
    if (!file?.blob) return false;

    const storagePath = `${userId}/${file.examId}/${storageFileName(file.fileType)}`;
    const upload = await supabase.storage.from(file.storageBucket).upload(storagePath, file.blob, {
      contentType: file.mimeType,
      upsert: true
    });

    if (upload.error) throw upload.error;

    const { error } = await supabase.from("exam_files").upsert({
      id: file.id,
      exam_id: file.examId,
      user_id: userId,
      file_type: file.fileType,
      storage_bucket: file.storageBucket,
      storage_path: storagePath,
      original_name: file.originalName,
      mime_type: file.mimeType,
      size_bytes: file.sizeBytes,
      checksum: file.checksum,
      created_at: file.createdAt
    });

    if (error) throw error;
    await provalabDb.examFiles.update(file.id, { userId, storagePath, syncStatus: "synced" });
    return true;
  }

  if (entity === "exam_version") {
    const version = payload as {
      id: string;
      examId: string;
      name: string;
      code: string | null;
      color: string | null;
      isSelected: boolean;
      confidence: number | null;
      createdAt: string;
    };
    const { error } = await supabase.from("exam_versions").upsert({
      id: version.id,
      exam_id: version.examId,
      name: version.name,
      code: version.code,
      color: version.color,
      is_selected: version.isSelected,
      confidence: version.confidence,
      created_at: version.createdAt
    });

    if (error) throw error;
    return true;
  }

  if (entity === "answer_key") {
    const answerKey = payload as OfflineAnswerKey;
    const { error } = await supabase.from("answer_keys").upsert({
      id: answerKey.id,
      exam_id: answerKey.examId,
      exam_version_id: answerKey.examVersionId,
      status: answerKey.status,
      source: answerKey.source,
      confidence: answerKey.confidence,
      created_at: answerKey.createdAt,
      updated_at: answerKey.updatedAt
    });

    if (error) throw error;
    return true;
  }

  if (entity === "answer_key_item") {
    const item = payload as OfflineAnswerKeyItem;
    const { error } = await supabase.from("answer_key_items").upsert({
      id: item.id,
      answer_key_id: item.answerKeyId,
      question_number: item.questionNumber,
      correct_answer: item.correctAnswer,
      status: item.status,
      created_at: item.createdAt
    });

    if (error) throw error;
    return true;
  }

  if (entity === "exam_question") {
    const question = payload as OfflineQuestionAnalysis;
    const { error } = await supabase.from("exam_questions").upsert({
      id: question.id,
      exam_id: question.examId,
      number: question.questionNumber,
      page_start: question.pageStart,
      page_end: question.pageEnd,
      text_content: question.textContent,
      classification_discipline: question.discipline,
      classification_topic: question.topic,
      classification_subtopic: question.subtopic,
      classification_confidence: question.classificationConfidence,
      classification_source: question.classificationSource,
      created_at: question.createdAt
    });

    if (error) throw error;
    return true;
  }

  if (entity === "answer") {
    const answer = payload as OfflineUserAnswer;
    const { error } = await supabase.from("user_answers").upsert(
      {
        attempt_id: answer.attemptId,
        question_number: answer.questionNumber,
        selected_answer: answer.selectedAnswer,
        flagged: answer.flagged,
        answered_at: answer.answeredAt,
        updated_at: answer.updatedAt
      },
      { onConflict: "attempt_id,question_number" }
    );

    if (error) throw error;
    return true;
  }

  if (entity === "annotation") {
    const page = payload as OfflineAnnotationPage;
    const { error } = await supabase.from("annotations").upsert(
      {
        attempt_id: page.attemptId,
        exam_id: page.examId,
        user_id: userId,
        page_number: page.pageNumber,
        type: "page_strokes",
        payload: { strokes: page.strokes },
        updated_at: page.updatedAt
      },
      { onConflict: "attempt_id,page_number,type" }
    );

    if (error) throw error;
    return true;
  }

  if (entity === "attempt") {
    const attempt = payload as OfflineAttempt;
    const { error } = await supabase.from("exam_attempts").upsert({
      id: attempt.id,
      exam_id: attempt.examId,
      user_id: userId,
      status: attempt.status,
      started_at: attempt.startedAt,
      paused_at: attempt.pausedAt,
      finished_at: attempt.finishedAt,
      elapsed_seconds: attempt.elapsedSeconds,
      current_page: attempt.currentPage,
      current_question: attempt.currentQuestion,
      updated_at: attempt.updatedAt
    });

    if (error) throw error;
    return true;
  }

  if (entity === "result") {
    const payloadShape = payload as {
      result: OfflineExamResult;
      questionResults: OfflineQuestionResult[];
    };

    const { error: resultError } = await supabase.from("exam_results").upsert(
      {
        id: payloadShape.result.id,
        attempt_id: payloadShape.result.attemptId,
        exam_id: payloadShape.result.examId,
        user_id: userId,
        correct_count: payloadShape.result.correctCount,
        incorrect_count: payloadShape.result.incorrectCount,
        blank_count: payloadShape.result.blankCount,
        cancelled_count: payloadShape.result.cancelledCount,
        score_percentage: payloadShape.result.scorePercentage,
        score_value: payloadShape.result.scoreValue ?? null,
        score_maximum: payloadShape.result.scoreMaximum ?? null,
        minimum_score: payloadShape.result.minimumScore ?? null,
        approval_status: payloadShape.result.approvalStatus ?? null
      },
      { onConflict: "attempt_id" }
    );

    if (resultError) throw resultError;

    const { error: questionError } = await supabase.from("question_results").upsert(
      payloadShape.questionResults.map((question) => ({
        id: question.id,
        exam_result_id: payloadShape.result.id,
        question_number: question.questionNumber,
        user_answer: question.userAnswer,
        correct_answer: question.correctAnswer,
        result: question.result
      })),
      { onConflict: "exam_result_id,question_number" }
    );

    if (questionError) throw questionError;
    return true;
  }

  if (entity === "error_notebook_item") {
    const payloadItem = payload as {
      id: string;
      examId: string;
      attemptId: string;
      questionId: string | null;
      questionNumber: number;
      userAnswer: string | null;
      correctAnswer: string | null;
      status: string;
      notes: string | null;
      disciplineId: string | null;
      topicId: string | null;
      subtopicId: string | null;
      createdAt: string;
      updatedAt: string;
      deleted?: boolean;
    };

    if (payloadItem.deleted) {
      const { error } = await supabase.from("error_notebook_items").delete().eq("id", payloadItem.id);
      if (error) throw error;
      return true;
    }

    const { error } = await supabase.from("error_notebook_items").upsert(
      {
        id: payloadItem.id,
        user_id: userId,
        exam_id: payloadItem.examId,
        attempt_id: payloadItem.attemptId,
        question_id: payloadItem.questionId,
        question_number: payloadItem.questionNumber,
        user_answer: payloadItem.userAnswer,
        correct_answer: payloadItem.correctAnswer,
        status: payloadItem.status,
        notes: payloadItem.notes,
        discipline_id: payloadItem.disciplineId,
        topic_id: payloadItem.topicId,
        subtopic_id: payloadItem.subtopicId,
        created_at: payloadItem.createdAt,
        updated_at: payloadItem.updatedAt
      },
      { onConflict: "attempt_id,question_number" }
    );

    if (error) throw error;
    return true;
  }

  if (entity === "notebook") {
    const notebook = payload as OfflineNotebook & { deleted?: boolean };
    if (notebook.deleted) {
      const { error } = await supabase.from("notebooks").update({ deleted_at: notebook.deletedAt }).eq("id", notebook.id);
      if (error) throw error;
      return true;
    }
    const { error } = await supabase.from("notebooks").upsert({
      id: notebook.id, user_id: userId, title: notebook.title, description: notebook.description, category: notebook.category,
      cover_type: notebook.coverType, cover_value: notebook.coverValue, icon: notebook.icon, is_favorite: notebook.isFavorite,
      created_at: notebook.createdAt, updated_at: notebook.updatedAt, deleted_at: notebook.deletedAt
    });
    if (error) throw error;
    await provalabDb.notebooks.update(notebook.id, { userId, syncStatus: "synced" });
    return true;
  }

  if (entity === "notebook_section") {
    const section = payload as OfflineNotebookSection;
    const { error } = await supabase.from("notebook_sections").upsert({
      id: section.id, notebook_id: section.notebookId, user_id: userId, title: section.title, position: section.position,
      created_at: section.createdAt, updated_at: section.updatedAt
    });
    if (error) throw error;
    return true;
  }

  if (entity === "notebook_page") {
    const page = payload as OfflineNotebookPage & { deleted?: boolean };
    if (page.deleted) {
      const { error } = await supabase.from("notebook_pages").update({ deleted_at: page.deletedAt, updated_at: page.updatedAt }).eq("id", page.id);
      if (error) throw error;
      return true;
    }
    const { error } = await supabase.from("notebook_pages").upsert({
      id: page.id, notebook_id: page.notebookId, section_id: page.sectionId, user_id: userId, title: page.title,
      page_type: page.pageType, width: page.width, height: page.height, unit: page.unit, orientation: page.orientation,
      background_type: page.backgroundType, position: page.position, source_type: page.sourceType,
      source_file_id: page.sourceFileId, source_pdf_page: page.sourcePdfPage, viewport_x: page.viewportX,
      viewport_y: page.viewportY, viewport_zoom: page.viewportZoom, created_at: page.createdAt,
      updated_at: page.updatedAt, deleted_at: page.deletedAt
    });
    if (error) throw error;
    return true;
  }

  if (entity === "notebook_file") {
    const queuedFile = payload as OfflineNotebookFile;
    const file = await provalabDb.notebookFiles.get(queuedFile.id);
    if (!file?.blob) return false;
    const upload = await supabase.storage.from(file.storageBucket).upload(file.storagePath, file.blob, {
      contentType: file.mimeType,
      upsert: true
    });
    if (upload.error) throw upload.error;
    const { error } = await supabase.from("notebook_files").upsert({
      id: file.id, notebook_id: file.notebookId, user_id: userId, storage_bucket: file.storageBucket,
      storage_path: file.storagePath, file_type: file.fileType, mime_type: file.mimeType, original_name: file.originalName,
      size_bytes: file.sizeBytes, checksum: file.checksum, created_at: file.createdAt
    });
    if (error) throw error;
    await provalabDb.notebookFiles.update(file.id, { userId, syncStatus: "synced" });
    return true;
  }

  if (entity === "notebook_element") {
    const element = payload as OfflineNotebookElement & { deleted?: boolean };
    if (element.deleted) {
      const { error } = await supabase.from("page_elements").update({ deleted_at: element.deletedAt, updated_at: element.updatedAt }).eq("id", element.id);
      if (error) throw error;
      return true;
    }
    const { error } = await supabase.from("page_elements").upsert({
      id: element.id, page_id: element.pageId, notebook_id: element.notebookId, user_id: userId,
      element_type: element.elementType, x: element.x, y: element.y, width: element.width, height: element.height,
      rotation: element.rotation, z_index: element.zIndex, payload: element.payload, created_at: element.createdAt,
      updated_at: element.updatedAt, deleted_at: element.deletedAt
    });
    if (error) throw error;
    return true;
  }

  return false;
}

function storageFileName(fileType: OfflineExamFile["fileType"]) {
  if (fileType === "exam_pdf") return "exam.pdf";
  if (fileType === "answer_key_pdf") return "answer-key.pdf";
  if (fileType === "notice_pdf") return "edital.pdf";
  return `${fileType}.bin`;
}

function normalizeNoticeContext(value: unknown) {
  if (!value || typeof value !== "object" || !("scoreRule" in value)) {
    return createDefaultNoticeContext();
  }
  return value as NonNullable<OfflineExam["noticeContext"]>;
}
