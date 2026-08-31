"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  provalabDb,
  type OfflineAnnotationPage,
  type OfflineAnswerKey,
  type OfflineAnswerKeyItem,
  type OfflineAttempt,
  type OfflineExam,
  type OfflineExamFile,
  type OfflineExamResult,
  type OfflineQuestionResult,
  type OfflineUserAnswer
} from "@/features/offline/local-db";

export interface SyncReport {
  pushed: number;
  failed: number;
  skipped: number;
}

const ENTITY_SYNC_ORDER: Record<string, number> = {
  exam: 0,
  exam_file: 1,
  exam_version: 2,
  answer_key: 3,
  answer_key_item: 4,
  attempt: 5,
  answer: 6,
  annotation: 7,
  result: 8,
  error_notebook_item: 9
};

export async function flushSyncQueue(): Promise<SyncReport> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase || !navigator.onLine) return { pushed: 0, failed: 0, skipped: 0 };

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) return { pushed: 0, failed: 0, skipped: 0 };

  const items = (await provalabDb.syncQueue.where("status").equals("queued").toArray())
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

    const storagePath = `${userId}/${file.examId}/${file.fileType === "exam_pdf" ? "exam.pdf" : "answer-key.pdf"}`;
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
        score_percentage: payloadShape.result.scorePercentage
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

  return false;
}
