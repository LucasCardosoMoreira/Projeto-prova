"use client";

import type { AnswerKeyItem, NoticeContext, QuestionAnalysis } from "@/types/domain";
import {
  ANSWER_KEY_PDF_MAX_BYTES,
  EXAM_PDF_MAX_BYTES,
  NOTICE_PDF_MAX_BYTES,
  validatePdfFileDeep
} from "@/utils/files";
import { createOfflineExam } from "@/features/offline/local-db";
import { extractMetadataDraft } from "@/features/processing/pipeline";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export interface ExamImportResult {
  examId: string;
  attemptId: string;
  synced: boolean;
  warning: string | null;
}

export async function importExam(input: {
  examFile: File;
  answerKeyFile: File;
  noticeFile: File;
  noticeContext: NoticeContext;
  answerKeyItems: AnswerKeyItem[];
  questionAnalyses?: QuestionAnalysis[];
  questionCount: number;
  metadata?: ReturnType<typeof extractMetadataDraft>;
}) {
  const examErrors = await validatePdfFileDeep(input.examFile, EXAM_PDF_MAX_BYTES);
  const answerKeyErrors = await validatePdfFileDeep(input.answerKeyFile, ANSWER_KEY_PDF_MAX_BYTES);
  const noticeErrors = await validatePdfFileDeep(input.noticeFile, NOTICE_PDF_MAX_BYTES);

  if (examErrors.length > 0 || answerKeyErrors.length > 0 || noticeErrors.length > 0) {
    throw new Error([...examErrors, ...answerKeyErrors, ...noticeErrors].join(" "));
  }

  const metadata = {
    ...(input.metadata ?? extractMetadataDraft(input.examFile, input.answerKeyFile)),
    questionCount: input.questionCount
  };

  const local = await createOfflineExam({
    examFile: input.examFile,
    answerKeyFile: input.answerKeyFile,
    noticeFile: input.noticeFile,
    noticeContext: input.noticeContext,
    metadata,
    answerKeyItems: input.answerKeyItems,
    questionAnalyses: input.questionAnalyses
  });

  const syncResult = await syncImportedExamToSupabase({
    examFile: input.examFile,
    answerKeyFile: input.answerKeyFile,
    noticeFile: input.noticeFile,
    local
  });

  return {
    examId: local.exam.id,
    attemptId: local.attempt.id,
    synced: syncResult.synced,
    warning: syncResult.warning
  } satisfies ExamImportResult;
}

async function syncImportedExamToSupabase(input: {
  examFile: File;
  answerKeyFile: File;
  noticeFile: File;
  local: Awaited<ReturnType<typeof createOfflineExam>>;
}) {
  const supabase = createSupabaseBrowserClient();

  if (!supabase) {
    return {
      synced: false,
      warning: "Supabase ainda não está configurado. A prova ficou salva offline neste dispositivo."
    };
  }

  const {
    data: { user },
    error: userError
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      synced: false,
      warning: "Entre na conta para sincronizar esta prova com o Supabase. Ela já está disponível offline."
    };
  }

  const examPath = `${user.id}/${input.local.exam.id}/exam.pdf`;
  const answerKeyPath = `${user.id}/${input.local.exam.id}/answer-key.pdf`;
  const noticePath = `${user.id}/${input.local.exam.id}/edital.pdf`;

  const { error: examInsertError } = await supabase.from("exams").insert({
    id: input.local.exam.id,
    user_id: user.id,
    title: input.local.exam.title,
    organization: input.local.exam.organization,
    contest_name: input.local.exam.contestName,
    position_name: input.local.exam.positionName,
    year: input.local.exam.year,
    question_count: input.local.exam.questionCount,
    discursive_question_count: input.local.exam.discursiveQuestionCount ?? 0,
    notice_context: input.local.exam.noticeContext,
    status: "uploading",
    started_at: input.local.exam.startedAt
  });

  if (examInsertError) return failedSync(examInsertError.message);

  const examUpload = await supabase.storage.from("exam-files").upload(examPath, input.examFile, {
    contentType: "application/pdf",
    upsert: false
  });
  if (examUpload.error) return failedSync(examUpload.error.message);

  const answerKeyUpload = await supabase.storage.from("exam-files").upload(answerKeyPath, input.answerKeyFile, {
    contentType: "application/pdf",
    upsert: false
  });
  if (answerKeyUpload.error) return failedSync(answerKeyUpload.error.message);

  const noticeUpload = await supabase.storage.from("exam-files").upload(noticePath, input.noticeFile, {
    contentType: "application/pdf",
    upsert: false
  });
  if (noticeUpload.error) return failedSync(noticeUpload.error.message);

  const { error: filesError } = await supabase.from("exam_files").insert([
    {
      id: input.local.examFile.id,
      exam_id: input.local.exam.id,
      user_id: user.id,
      file_type: "exam_pdf",
      storage_bucket: "exam-files",
      storage_path: examPath,
      original_name: input.local.examFile.originalName,
      mime_type: input.local.examFile.mimeType,
      size_bytes: input.local.examFile.sizeBytes,
      checksum: input.local.examFile.checksum
    },
    {
      id: input.local.answerKeyFile.id,
      exam_id: input.local.exam.id,
      user_id: user.id,
      file_type: "answer_key_pdf",
      storage_bucket: "exam-files",
      storage_path: answerKeyPath,
      original_name: input.local.answerKeyFile.originalName,
      mime_type: input.local.answerKeyFile.mimeType,
      size_bytes: input.local.answerKeyFile.sizeBytes,
      checksum: input.local.answerKeyFile.checksum
    },
    {
      id: input.local.noticeFile.id,
      exam_id: input.local.exam.id,
      user_id: user.id,
      file_type: "notice_pdf",
      storage_bucket: "exam-files",
      storage_path: noticePath,
      original_name: input.local.noticeFile.originalName,
      mime_type: input.local.noticeFile.mimeType,
      size_bytes: input.local.noticeFile.sizeBytes,
      checksum: input.local.noticeFile.checksum
    }
  ]);
  if (filesError) return failedSync(filesError.message);

  const version = {
    id: input.local.version.id,
    exam_id: input.local.exam.id,
    name: input.local.version.name,
    code: input.local.version.code,
    color: input.local.version.color,
    is_selected: input.local.version.isSelected,
    confidence: input.local.version.confidence
  };

  if (version.id) {
    const { error: versionError } = await supabase.from("exam_versions").insert(version);
    if (versionError) return failedSync(versionError.message);
  }

  const { error: answerKeyError } = await supabase.from("answer_keys").insert({
    id: input.local.answerKey.id,
    exam_id: input.local.exam.id,
    exam_version_id: input.local.answerKey.examVersionId,
    status: input.local.answerKey.status,
    source: input.local.answerKey.source,
    confidence: input.local.answerKey.confidence
  });
  if (answerKeyError) return failedSync(answerKeyError.message);

  const { error: itemsError } = await supabase.from("answer_key_items").insert(
    input.local.answerKeyItems.map((item) => ({
      id: item.id,
      answer_key_id: input.local.answerKey.id,
      question_number: item.questionNumber,
      correct_answer: item.correctAnswer,
      status: item.status
    }))
  );
  if (itemsError) return failedSync(itemsError.message);

  if (input.local.questionAnalyses.length > 0) {
    const { error: questionsError } = await supabase.from("exam_questions").insert(
      input.local.questionAnalyses.map((question) => ({
        id: question.id,
        exam_id: input.local.exam.id,
        number: question.questionNumber,
        page_start: question.pageStart,
        page_end: question.pageEnd,
        text_content: question.textContent,
        classification_discipline: question.discipline,
        classification_topic: question.topic,
        classification_subtopic: question.subtopic,
        classification_confidence: question.classificationConfidence
      }))
    );
    if (questionsError) return failedSync(questionsError.message);
  }

  const { error: attemptError } = await supabase.from("exam_attempts").insert({
    id: input.local.attempt.id,
    exam_id: input.local.exam.id,
    user_id: user.id,
    status: "in_progress",
    started_at: input.local.attempt.startedAt,
    elapsed_seconds: 0,
    current_page: 1,
    current_question: 1
  });
  if (attemptError) return failedSync(attemptError.message);

  await supabase.from("processing_jobs").insert({
    exam_id: input.local.exam.id,
    user_id: user.id,
    job_type: "exam_import",
    status: "queued",
    progress: 0,
    current_step: "upload",
    metadata: {}
  });

  await supabase.from("exams").update({ status: "ready" }).eq("id", input.local.exam.id);

  return { synced: true, warning: null };
}

function failedSync(message: string) {
  return {
    synced: false,
    warning: `A prova foi salva offline, mas a sincronização com Supabase falhou: ${message}`
  };
}
