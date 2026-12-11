"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { ActivityKind } from "../activity-kinds";
import { lessonActivitySchema, lessonQuizSchema } from "../form-validation";
import { addActivity, type ActivityUnit, type ApiError } from "../lessons-api";
import { estimatePdfReview, generatePdfReview, renderPdfReviewPage, type PdfEstimate, type PdfPracticeDraft, type PdfReviewProgress, type PdfReviewSources } from "./pdf-review-api";
import type { ChallengeQuestion } from "../challenges-api";
import { KaZhenMascot } from "../mascot/kazhen-mascot";
import { PdfImageCrop } from "./pdf-image-crop";
import { PdfReviewLoading, PdfReviewLog, type StageProgress } from "./pdf-review-loading";
import { useUi } from "../ui-provider";
import { TeacherScreen, useTeacherLeaveGuard } from "../teacher/workspace-route";
import { generationError } from "./pdf-review-error";
import { fieldClass, hasDistinctOptions, labelClass, type ReviewQuestion } from "./review-fields";
import { ReviewQuestionFields } from "./review-question-fields";
import { PracticeReviewFields, type ReviewAudioContext, type ReviewPracticeUnit } from "./practice-review-fields";
import { PdfCreditSummary, ReviewUploadFields, type GenerationOptions } from "./review-upload-fields";

const MAX_QUESTIONS = 50;
type Props = { onClose: () => void } & (
  | { lessonId: string; draftVersionId: string; order: number; media: ReviewAudioContext; onSaved: (publish: boolean) => void; allowPublish?: boolean }
  | { classId: string; capacity: number; onApply: (questions: ChallengeQuestion[]) => void }
);
type ReviewDraft = PdfReviewSources & ({ questions: ReviewQuestion[] } | { activity: Omit<PdfPracticeDraft, "units"> & { units: ReviewPracticeUnit[] } });

export function TeacherPdfReview(props: Props) {
  const { onClose } = props;
  const isChallenge = "classId" in props;
  const maxQuestions = isChallenge ? props.capacity : MAX_QUESTIONS;
  const { getToken } = useAuth();
  const { locale, t, pdfCredits: entitlement, creditError, refreshCredits, updatePdfCredits } = useUi();
  const [activityType, setActivityType] = useState<ActivityKind>("quiz");
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [estimate, setEstimate] = useState<PdfEstimate>();
  const [creditApproved, setCreditApproved] = useState(false);
  const requestKey = useRef<string | undefined>(undefined);
  const [options, setOptions] = useState<GenerationOptions>(() => ({
    pageMode: "all", startPage: "", endPage: "", requirements: "", count: Math.min(3, maxQuestions),
  }));
  const { count, requirements, pageMode, startPage, endPage } = options;
  const [review, setReview] = useState<ReviewDraft>();
  const [revision, setRevision] = useState<{ index?: number; instructions: string }>();
  const [stage, setStage] = useState<StageProgress | null>(null);
  const [events, setEvents] = useState<PdfReviewProgress[]>([]);
  const [verified, setVerified] = useState(0);
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  const [title, setTitle] = useState(t("Ôn đọc từ PDF", "Reading review from PDF"));
  const [readingText, setReadingText] = useState("");
  const [status, setStatus] = useState<"idle" | "generating" | "saving">("idle");
  const [generationFailed, setGenerationFailed] = useState(false);
  const [error, setError] = useState("");
  useTeacherLeaveGuard(files.length > 0 || !!review, status !== "idle" || uploadingAudio);
  const pending = useRef<AbortController | null>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const sourceUrls = useRef<string[]>([]);
  const pageUrls = useRef(new Map<string, string>());
  const fileNames = files.map(file => file.name);
  const quiz = review && "questions" in review ? review : undefined;
  const practice = review && "activity" in review ? review.activity : undefined;
  const kept = practice?.units.filter(unit => unit.keep) ?? [];
  const canSave = practice ? kept.length >= (practice.type === "matching" ? 2 : 1) &&
    (!uploadingAudio && (practice.type !== "dictation" || kept.every(unit => unit.audioAssetId))) :
    Boolean(quiz?.questions.some(question => question.keep));
  const cropFileIndex = cropIndex === null ? 0 : quiz?.questions[cropIndex]?.sourceFileIndex ?? 0;

  useEffect(() => { setEstimate(undefined); setCreditApproved(false); requestKey.current = undefined; }, [files, options, activityType, revision]);

  useEffect(() => () => {
    pending.current?.abort();
    for (const url of sourceUrls.current) URL.revokeObjectURL(url);
    for (const url of pageUrls.current.values()) URL.revokeObjectURL(url);
    pageUrls.current.clear();
  }, []);

  function addFiles(selected: File[]) {
    setError("");
    setGenerationFailed(false);
    const nextFiles = [...files];
    for (const file of selected) {
      if (!nextFiles.some(existing => existing.name === file.name && existing.size === file.size && existing.lastModified === file.lastModified)) {
        nextFiles.push(file);
      }
    }
    if (!entitlement || nextFiles.length > entitlement.limits.maxFiles) {
      setError(generationError({ code: "PDF_REVIEW_FILES" }, t, locale));
      return;
    }
    if (nextFiles.length > maxQuestions) {
      setError(t("Thử thách cần ít nhất một chỗ trống cho mỗi PDF.", "The challenge needs at least one remaining question slot per PDF."));
      return;
    }
    if (nextFiles.some(file => file.size > entitlement.limits.maxBytesPerFile)) {
      setError(generationError({ code: "PDF_REVIEW_SIZE" }, t, locale));
      return;
    }
    setOptions(current => ({ ...current, count: Math.max(current.count, nextFiles.length),
      pageMode: nextFiles.length > 1 ? "all" : current.pageMode }));
    setFiles(nextFiles);
  }

  function removeFile(index: number) {
    setFiles(current => current.filter((_, position) => position !== index));
    setError("");
    setGenerationFailed(false);
  }

  async function generate(event: FormEvent) {
    event.preventDefault();
    if (!files.length || pending.current || status !== "idle" || uploadingAudio) return;
    const questionIndex = revision?.index;
    const question = questionIndex === undefined ? undefined : quiz?.questions[questionIndex];
    const fileIndex = question?.sourceFileIndex ?? 0;
    const inputFiles = question ? [files[fileIndex]!] : files;
    setError("");
    setGenerationFailed(false);
    const request = new AbortController();
    pending.current = request;
    setStage(null);
    setEvents([]);
    setVerified(0);
    setStatus("generating");
    let started = false;
    try {
      const token = await getToken();
      request.signal.throwIfAborted();
      const requestOptions = {
        language: locale, count: question ? 1 : count, requirements: revision?.instructions || requirements, ...(!isChallenge ? { activityType } : {}),
        ...(files.length === 1 && pageMode === "range" ? { startPage, endPage } : {}),
        ...(revision ? { revision: question ? "question" as const : "review" as const } : {}),
        ...(question ? { startPage: String(question.sourcePage), endPage: String(question.sourcePage),
          requirements: `Revise this question: ${question.prompt.slice(0, 350)}\n${revision?.instructions ?? ""}`.slice(0, 1000) } : {}),
      };
      const preview = estimate ?? await estimatePdfReview(token ?? "", props, inputFiles, requestOptions, request.signal);
      setEstimate(preview);
      if (!estimate) updatePdfCredits(preview.balance);
      if (!preview.enabled || !creditApproved || (!requestKey.current && !preview.canReserve)) return;
      requestKey.current ??= crypto.randomUUID();
      started = true;
      const result = await generatePdfReview(token ?? "", props, inputFiles, { ...requestOptions,
        operationKey: requestKey.current, maxCredits: preview.estimate.maximum,
      }, request.signal, progress => {
        if (request.signal.aborted) return;
        if (progress.type === "reservation") { updatePdfCredits(progress.balance); return; }
        setEvents(current => [...current.slice(-149), progress]);
        if (progress.type === "question") setVerified(progress.index);
        else setStage(progress);
      });
      if (request.signal.aborted) return;
      if (question && questionIndex !== undefined) {
        if (!("questions" in result) || result.questions.length !== 1) throw { code: "PDF_REVIEW_STREAM_INTERRUPTED", statusCode: 502 };
        const { correctAnswer, ...updated } = result.questions[0]!;
        setReview(current => current && "questions" in current ? { ...current, credits: result.credits,
          questions: current.questions.map((item, index) => index === questionIndex ? { ...updated, sourceFileIndex: fileIndex,
            answerIndex: updated.options.indexOf(correctAnswer), keep: item.keep,
            ...(updated.sourcePage === item.sourcePage ? { pdfImage: item.pdfImage } : {}) } : item) } : current);
        setRevision(undefined);
        return;
      }
      if ("activity" in result) {
        if (isChallenge || result.activity.type !== activityType) throw { code: "PDF_REVIEW_STREAM_INTERRUPTED", statusCode: 502 };
        if (!sourceUrls.current.length) sourceUrls.current = files.map(file => URL.createObjectURL(file.slice(0, file.size, "application/pdf")));
        setTitle(result.activity.title);
        setReview({ ...result, activity: { ...result.activity, units: result.activity.units.map(unit => ({ ...unit, keep: true })) } });
        setRevision(undefined);
        return;
      }
      if (activityType !== "quiz") throw { code: "PDF_REVIEW_STREAM_INTERRUPTED", statusCode: 502 };
      const questionsByFile = files.map((_, index) => result.questions.filter(question => (question.sourceFileIndex ?? 0) === index).length);
      if (result.questions.length !== count || questionsByFile.some((total, index) =>
        total !== Math.floor(count / files.length) + Number(index < count % files.length))) {
        throw { code: "PDF_REVIEW_INCOMPLETE", statusCode: 422 };
      }
      if (!sourceUrls.current.length) sourceUrls.current = files.map(file => URL.createObjectURL(file.slice(0, file.size, "application/pdf")));
      const { readingText, questions, ...sourceDetails } = result;
      setReadingText(readingText);
      setReview({ ...sourceDetails, questions: questions.map(({ correctAnswer, ...question }) => ({
        ...question, answerIndex: question.options.indexOf(correctAnswer), keep: true,
      })) });
      setRevision(undefined);
    } catch (cause) {
      if (!request.signal.aborted) {
        setError(generationError(cause as ApiError, t, locale));
        setGenerationFailed(true);
        const code = (cause as ApiError).code;
        if (code?.startsWith("PDF_REVIEW_") && !["PDF_REVIEW_STREAM_INTERRUPTED", "PDF_REVIEW_JOB_EXISTS", "PDF_REVIEW_BUSY", "PDF_REVIEW_INCOMPLETE"].includes(code)) {
          requestKey.current = undefined;
          setEstimate(undefined);
          setCreditApproved(false);
        }
      }
    } finally {
      if (started) refreshCredits();
      if (pending.current === request) {
        pending.current = null;
        if (!request.signal.aborted) setStatus("idle");
      }
    }
  }

  function cancelGeneration() {
    pending.current?.abort();
    pending.current = null;
    setStatus("idle");
    requestAnimationFrame(() => submitButton.current?.focus({ preventScroll: true }));
  }

  const loadCropPage = useCallback(async (page: number, signal: AbortSignal) => {
    const key = `${cropFileIndex}:${page}`;
    const cached = pageUrls.current.get(key);
    if (cached) return cached;
    const file = files[cropFileIndex];
    if (!file || !("lessonId" in props)) throw new Error("PDF unavailable");
    const token = await getToken();
    signal.throwIfAborted();
    const image = await renderPdfReviewPage(token ?? "", props.lessonId, props.draftVersionId, file, page, signal);
    signal.throwIfAborted();
    const url = URL.createObjectURL(image);
    pageUrls.current.set(key, url);
    return url;
  }, [props, files, cropFileIndex, getToken]);

  function updateQuestion(index: number, patch: Partial<ReviewQuestion>) {
    setReview(current => current && "questions" in current ? { ...current,
      questions: current.questions.map((question, position) => position === index ? { ...question, ...patch } : question),
    } : current);
  }

  async function save(publish: boolean) {
    if (!review || !canSave || status !== "idle") return;
    setError("");
    if ("classId" in props) {
      if (!quiz) return;
      const questions: ChallengeQuestion[] = [];
      for (const question of quiz.questions.filter(item => item.keep)) {
        const options = question.options.map(option => option.trim());
        const prompt = question.prompt.trim();
        const explanation = question.explanation.trim();
        if (!prompt || prompt.length > 500 || !explanation || !options[question.answerIndex] || !hasDistinctOptions(options)) {
          setError(t("Kiểm tra câu hỏi (tối đa 500 ký tự), bốn phương án khác nhau, đáp án và giải thích.", "Check the prompt (up to 500 characters), four distinct options, answer and explanation."));
          return;
        }
        questions.push({ questionId: "", prompt, options, correctIndex: question.answerIndex, explanation, audioAssetId: null });
      }
      if (questions.length) props.onApply(questions);
      return;
    }
    const activity = lessonActivitySchema(t).safeParse({ title, instructions: "" });
    if (!activity.success) {
      setError(activity.error.issues[0].message);
      return;
    }
    const units: (ActivityUnit & { pdfImage?: string })[] = [];
    if (practice) {
      for (const { keep: _keep, sourcePage: _page, sourceFileIndex: _file, ...unit } of kept) {
        const options = unit.options?.map(tile => tile.trim()).filter(Boolean);
        const words = practice.type === "matching" || practice.type === "flashcard";
        if (!words && !unit.explanation?.trim()) {
          setError(t("Bổ sung lời giải thích cho các mục đã chọn trước khi lưu.", "Add explanations for the selected items before saving."));
          return;
        }
        if (!unit.prompt.trim() || !unit.correctAnswer.trim() ||
            (practice.type === "flashcard" && !unit.pinyin?.trim()) ||
            (practice.type === "sentence_order" && (!options || new Set(options).size < 2))) {
          setError(t("Kiểm tra chữ Hán, đáp án và thẻ trong các mục đã chọn.", "Check the Chinese text, answers and tiles in the selected items."));
          return;
        }
        units.push({ ...unit, options, ...(words ? { translation: unit.correctAnswer.trim() } : {}) });
      }
    }
    for (const [index, question] of (quiz?.questions ?? []).entries()) {
      if (!question.keep) continue;
      const options = question.options.map(option => option.trim());
      if (!hasDistinctOptions(options)) {
        setError(t(`Câu ${index + 1} cần bốn lựa chọn khác nhau.`, `Question ${index + 1} needs four distinct choices.`));
        return;
      }
      const parsed = lessonQuizSchema(t).safeParse({ ...question, options, correctAnswer: options[question.answerIndex], requiresAudio: false, audioAssetId: "" });
      if (!parsed.success) {
        setError(`${t(`Câu ${index + 1}`, `Question ${index + 1}`)}. ${parsed.error.issues[0].message}`);
        return;
      }
      units.push({ ...parsed.data, ...(question.knowledgeId ? { knowledgeId: question.knowledgeId } : {}), audioAssetId: undefined, id: `u_pdf_${Date.now()}_${index}`, ...(question.pdfImage ? { pdfImage: question.pdfImage } : {}) });
    }
    if (!units.length) return;
    setStatus("saving");
    try {
      const token = await getToken();
      await addActivity(token ?? "", props.lessonId, {
        type: practice?.type ?? "quiz", readingText: quiz ? readingText.trim() || undefined : undefined,
        title: activity.data.title, order: props.order, units, expectedDraftVersionId: props.draftVersionId,
      }, files);
      props.onSaved(publish);
    } catch (cause) {
      setError(generationError(cause as ApiError, t, locale));
      setStatus("idle");
    }
  }

  return (
    <TeacherScreen open onOpenChange={open => { if (!open && status === "idle" && !uploadingAudio) onClose(); }}
      title={isChallenge ? t("Tạo câu hỏi thử thách từ PDF", "Generate challenge questions from PDF") : t("Tạo bài ôn từ PDF", "Create a review from PDF")} closeLabel={t("Đóng", "Close")} wide closeOnly>
      <div className="grid min-w-0">
        <form onSubmit={event => {
          if (!review || revision) return void generate(event);
          event.preventDefault();
          void save(false);
        }}
          className={`col-start-1 row-start-1 min-w-0 space-y-4${status === "generating" ? " invisible" : ""}`}
          inert={status === "generating"}>
          {review ? (
            <>
              <div className="flex items-center gap-3" role="status">
                <KaZhenMascot state="pdf-review-success" size={112} />
                <div>
                  <h3 className="font-semibold text-ink">{t("Đề đã sẵn sàng để duyệt", "Review ready to check")}</h3>
                  <p className="mt-1 text-sm text-ink-muted">{practice ? t(
                    `AI tạo được ${practice.units.length}/${count} mục từ PDF. Kiểm tra rồi chọn các mục muốn lưu.`,
                    `AI generated ${practice.units.length}/${count} items from the PDF. Review and select what to save.`,
                  ) : t(`AI tạo được ${quiz?.questions.length}/${count} câu có nguồn đối chiếu. Kiểm tra đáp án rồi chọn câu muốn lưu.`, `AI generated ${quiz?.questions.length}/${count} questions with matching sources. Check the answers and select what to save.`)}</p>
                </div>
              </div>
              {(review.documents ?? [{ fileIndex: 0, skippedPages: review.skippedPages, unreadVisualPages: review.unreadVisualPages ?? [] }]).map(document => (
                (document.skippedPages.length > 0 || document.unreadVisualPages.length > 0) && <div key={document.fileIndex} role="status" className="space-y-1 rounded-lg bg-peach p-3 text-sm text-ink">
                  {files.length > 1 && <p className="font-semibold">{fileNames[document.fileIndex]}</p>}
                  {!!document.skippedPages.length && <p>{t(`Các trang chưa có nội dung dùng để soạn câu: ${document.skippedPages.join(", ")}.`, `Pages with no usable source: ${document.skippedPages.join(", ")}.`)}</p>}
                  {!!document.unreadVisualPages.length && <p>{t(`Chưa đọc được hình ở trang ${document.unreadVisualPages.join(", ")}.`, `Visuals could not be read on pages ${document.unreadVisualPages.join(", ")}.`)}</p>}
                </div>
              ))}
              {review.interrupted && <p role="status" className="rounded-lg bg-peach p-3 text-sm text-ink">
                {t("Một nhóm bị gián đoạn. Các câu đã đối chiếu vẫn có thể chỉnh sửa và lưu.", "A batch was interrupted. You can still edit and save the verified questions.")}
              </p>}
              {!isChallenge && <>
                <label className={labelClass}>
                  {t("Tên hoạt động", "Activity title")}
                  <input className={fieldClass} maxLength={200} value={title} onChange={event => setTitle(event.target.value)} disabled={status === "saving"} required />
                </label>
                {quiz && <label className={labelClass}>
                  {t("Đoạn đọc AI soạn lại (tùy chọn)", "Rewritten passage (optional)")}
                  <textarea className={fieldClass} rows={5} maxLength={18000} value={readingText} onChange={event => setReadingText(event.target.value)} disabled={status === "saving"} />
                </label>}
              </>}
              {practice?.type === "dictation" && <p className="text-sm text-ink-muted">{t("Đính kèm bản thu đọc đúng từng câu đã chọn trước khi lưu.", "Attach a recording of each selected sentence before saving.")}</p>}
              {practice && !isChallenge && practice.units.map((unit, index) => <PracticeReviewFields key={unit.id} unit={unit}
                type={practice.type} index={index} media={props.media} getToken={getToken} onBusyChange={setUploadingAudio}
                sourceUrl={sourceUrls.current[unit.sourceFileIndex]} fileName={files.length > 1 ? fileNames[unit.sourceFileIndex] : undefined}
                disabled={status === "saving" || uploadingAudio} onChange={patch => setReview(current => current && "activity" in current ? { ...current,
                  activity: { ...current.activity, units: current.activity.units.map(item => item.id === unit.id ? { ...item, ...patch } : item) },
                } : current)} />)}
              {quiz?.questions.map((question, index) => {
                const fileIndex = question.sourceFileIndex ?? 0;
                const source = review.documents?.find(document => document.fileIndex === fileIndex) ?? review;
                return <ReviewQuestionFields key={index} question={question} index={index}
                  sourceUrl={sourceUrls.current[fileIndex]} fileName={files.length > 1 ? fileNames[fileIndex] : undefined}
                  isOcrSource={source.ocrPages.includes(question.sourcePage)} promptLimit={isChallenge ? 500 : 600}
                  disabled={status === "saving"} onChange={patch => updateQuestion(index, patch)}>
                  {!isChallenge && <>
                    {question.pdfImage && <img src={question.pdfImage} className="max-h-64 max-w-full rounded-lg object-contain" alt={t(`Ảnh cắt từ trang ${question.sourcePage}`, `Crop from page ${question.sourcePage}`)} />}
                    <div className="flex flex-wrap gap-2 text-sm">
                      {!revision && <button type="button" className="secondary" disabled={status !== "idle"} onClick={() => setRevision({ index, instructions: "" })}>
                        {t("Chỉnh câu bằng AI", "Revise question with AI")}
                      </button>}
                      <button type="button" className="secondary" onClick={() => setCropIndex(index)}>{t(question.pdfImage ? "Cắt lại ảnh" : "Xem và cắt ảnh từ PDF", question.pdfImage ? "Crop again" : "Preview and crop image from PDF")}</button>
                      {question.pdfImage && <button type="button" className="secondary" onClick={() => updateQuestion(index, { pdfImage: undefined })}>{t("Bỏ ảnh", "Remove image")}</button>}
                    </div>
                    {cropIndex === index && <PdfImageCrop key={index} page={question.sourcePage} loadPage={loadCropPage} onClose={() => setCropIndex(null)}
                      onCrop={pdfImage => { updateQuestion(index, { pdfImage }); setCropIndex(null); }} />}
                  </>}
                </ReviewQuestionFields>;
              })}
            </>
          ) : (
            <ReviewUploadFields files={files} maxQuestions={maxQuestions} maxFiles={entitlement?.limits.maxFiles ?? 0} maxPages={entitlement?.limits.maxPages ?? 0} disabled={status !== "idle" || !entitlement}
              activityType={isChallenge ? undefined : activityType} onActivityTypeChange={type => {
                setActivityType(type);
                if (type === "matching" && count < 2) setOptions(current => ({ ...current, count: 2 }));
              }}
              options={options} onChange={setOptions} onAddFiles={addFiles} onRemoveFile={removeFile} />
          )}
          {revision && <label className={labelClass}>
            {revision.index === undefined ? t("Yêu cầu soạn lại bài", "Instructions for the new review") : t(`Yêu cầu chỉnh câu ${revision.index + 1}`, `Instructions for question ${revision.index + 1}`)}
            <textarea className={fieldClass} rows={2} maxLength={600} value={revision.instructions}
              onChange={event => setRevision({ ...revision, instructions: event.target.value })} />
          </label>}
          {!entitlement && <p role="status" className="text-sm text-ink-muted">{creditError ? <button type="button" className="secondary" onClick={refreshCredits}>{t("Tải lại hạn mức", "Retry loading plan limits")}</button> : t("Đang tải hạn mức gói…", "Loading plan limits…")}</p>}
          <PdfCreditSummary estimate={!review || revision ? estimate : undefined} balance={entitlement} credits={revision ? undefined : review?.credits} approved={creditApproved} onApprove={setCreditApproved} />
          {status !== "generating" && events.length > 0 && <details className="rounded-lg border border-line bg-canvas/60" open={generationFailed ? true : undefined}>
            <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">{t("Nhật ký tạo đề", "Review activity")}</summary>
            <PdfReviewLog events={events} fileNames={fileNames} practice={activityType !== "quiz"} />
          </details>}
          {error && (
            <div className="flex items-center gap-3">
              {generationFailed && <KaZhenMascot state="pdf-review-error" size={112} />}
              <p role="alert" className="min-w-0 flex-1 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>
            </div>
          )}
          {review && !isChallenge && <p className="text-sm text-ink-muted">
            {t("Người học có quyền vào bài sẽ mở được các tệp PDF gốc để ôn lại.", "Learners with access to this activity can open the original PDFs to review the material.")}
          </p>}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-lavender pt-4">
            {status === "idle" && !review && !generationFailed && <KaZhenMascot size={64} className="mr-auto" />}
            {review && !revision && <button type="button" className="secondary" disabled={status !== "idle" || uploadingAudio} onClick={() => setRevision({ instructions: "" })}>{t("Soạn lại bằng AI", "Regenerate with AI")}</button>}
            {revision && <button type="button" className="secondary" onClick={() => { setRevision(undefined); setError(""); }}>{t("Hủy chỉnh sửa AI", "Cancel AI revision")}</button>}
            <button ref={submitButton} type="submit" className={!revision && review && !isChallenge && props.allowPublish ? "secondary min-h-11" : "primary min-h-11"}
              disabled={status !== "idle" || (review && !revision ? !canSave : !files.length || !entitlement?.enabled ||
                !!estimate && (!creditApproved || (!requestKey.current && (!estimate.canReserve || entitlement.frozen || entitlement.available < estimate.estimate.maximum))))}>
              {status === "saving" ? t("Đang lưu…", "Saving…") : review && !revision
                ? (isChallenge ? t("Thêm vào thử thách", "Add to challenge") : t("Lưu bản nháp", "Save draft"))
                : !estimate ? t("Ước tính AI Credits", "Estimate AI Credits") : revision ? t("Thực hiện với AI", "Continue with AI")
                  : activityType === "quiz" ? t("AI tạo câu hỏi", "Generate questions") : t("AI tạo bài ôn", "Generate review")}
            </button>
            {review && !revision && !isChallenge && props.allowPublish && <button type="button" className="primary min-h-11" disabled={status !== "idle" || !canSave} onClick={() => void save(true)}>{t("Lưu và xuất bản", "Save and publish")}</button>}
          </div>
        </form>
        {status === "generating" && <PdfReviewLoading stage={stage} events={events} verified={verified} count={revision?.index === undefined ? count : 1}
          fileNames={revision?.index === undefined ? fileNames : [fileNames[quiz?.questions[revision.index]?.sourceFileIndex ?? 0]!]}
          onCancel={cancelGeneration} practice={activityType !== "quiz"} />}
      </div>
    </TeacherScreen>
  );
}
