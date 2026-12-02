"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { lessonActivitySchema, lessonQuizSchema } from "./form-validation";
import { addActivity, formatLessonError, generatePdfReview, renderPdfReviewPage, type ApiError, type PdfReview, type PdfReviewProgress, type PdfReviewQuestion } from "./lessons-api";
import type { ChallengeQuestion } from "./challenges-api";
import { KaZhenMascot } from "./mascot/kazhen-mascot";
import { PdfImageCrop } from "./pdf-image-crop";
import { PdfReviewLoading, PdfReviewLog, type StageProgress } from "./pdf-review-loading";
import { useUi } from "./ui-provider";
import { Modal } from "./ui/modal";

const MAX_BYTES = 25 * 1024 * 1024;
const MAX_QUESTIONS = 50;
const fieldClass = "input authoring-field";

type ReviewQuestion = Omit<PdfReviewQuestion, "correctAnswer"> & { answerIndex: number; keep: boolean; pdfImage?: string };

type Props = { onClose: () => void } & (
  | { lessonId: string; draftVersionId: string; order: number; onSaved: (publish: boolean) => void; allowPublish?: boolean }
  | { classId: string; capacity: number; onApply: (questions: ChallengeQuestion[]) => void }
);

function generationError(error: Partial<ApiError>, t: (vi: string, en: string) => string, locale: "vi" | "en") {
  switch (error.code) {
    case "PDF_REVIEW_INVALID": return t("Không đọc được tệp. Hãy chọn một PDF hợp lệ.", "Choose a readable PDF file.");
    case "PDF_REVIEW_PASSWORD": return t("Hãy tải lên bản PDF đã gỡ mật khẩu.", "Upload a copy without password protection.");
    case "PDF_REVIEW_SIZE":
    case "PAYLOAD_TOO_LARGE": return t("PDF vượt quá 25 MiB.", "The PDF exceeds 25 MiB.");
    case "PDF_REVIEW_PAGE_RANGE": return t("Khoảng trang phải nằm trong PDF và đúng thứ tự.", "Enter an ordered range within the PDF.");
    case "PDF_REVIEW_IMAGE_INVALID": return t("Ảnh đính kèm không hợp lệ. Hãy cắt lại ảnh từ PDF.", "The attachment is invalid. Crop it again from the PDF.");
    case "PDF_REVIEW_IMAGE_STORAGE": return t("Chưa lưu được ảnh đính kèm. Hãy thử lưu lại.", "Could not store the attached image. Try saving again.");
    case "PDF_REVIEW_STREAM_INTERRUPTED": return t("Kết nối bị gián đoạn khi tạo đề. Hãy thử lại.", "The connection was interrupted during generation. Try again.");
    case "PDF_REVIEW_DRAFT_CHANGED": return t("Bản nháp đã thay đổi. Hãy mở lại bài để tiếp tục.", "This draft has changed. Reopen the lesson to continue.");
    case "PDF_REVIEW_OCR_REQUIRED": return t("Các trang này cần OCR. Hãy dùng bản PDF có thể chọn chữ hoặc bật OCR local.", "These pages need OCR. Use a PDF with selectable text or configure local OCR.");
    case "PDF_REVIEW_NO_TEXT": return t("OCR chưa đọc được các trang đã chọn. Hãy dùng bản scan rõ hơn.", "OCR could not read the selected pages. Try a clearer scan.");
    case "PDF_REVIEW_UNAVAILABLE": return t("Chưa kết nối được máy chủ AI local. Hãy kiểm tra dịch vụ rồi thử lại.", "Could not connect to local AI. Check the service and retry.");
    case "PDF_REVIEW_OCR_UNAVAILABLE": return t("Chưa kết nối được máy chủ OCR để đọc trang scan.", "Could not connect to local OCR to read the scanned pages.");
    case "PDF_REVIEW_UPSTREAM": return t("Máy AI local chưa trả được kết quả. Hãy kiểm tra dịch vụ rồi thử lại.", "The local model did not return a result. Check the service and retry.");
    case "PDF_REVIEW_TIMEOUT": return t("AI xử lý quá lâu. Hãy chọn ít trang hoặc ít câu hơn rồi thử lại.", "AI took too long. Choose fewer pages or questions and retry.");
    case "PDF_REVIEW_BUSY": return t("Máy AI đang xử lý một PDF khác. Hãy thử lại sau.", "The local model is processing another PDF. Try again shortly.");
    case "PDF_REVIEW_NO_QUESTIONS": return t("Các câu AI soạn chưa qua bước kiểm đáp án và đối chiếu nguồn. Xem nhật ký để biết tiến độ.", "The drafts did not pass the answer and source checks. See the activity log.");
    default:
      if (error.statusCode === 408 || error.statusCode === 504) return generationError({ code: "PDF_REVIEW_TIMEOUT" }, t, locale);
      if (error instanceof TypeError || error.statusCode === 502 || error.statusCode === 503) {
        return t("Mất kết nối khi xử lý PDF. Hãy thử lại.", "The connection was interrupted while processing the PDF. Try again.");
      }
      return formatLessonError(error.code ?? "ERROR", error.message ?? "", locale);
  }
}

export function TeacherPdfReview(props: Props) {
  const { onClose } = props;
  const isChallenge = "classId" in props;
  const maxQuestions = isChallenge ? props.capacity : MAX_QUESTIONS;
  const { getToken } = useAuth();
  const { locale, t } = useUi();
  const [file, setFile] = useState<File>();
  const [pageMode, setPageMode] = useState<"all" | "range">("all");
  const [range, setRange] = useState({ startPage: "", endPage: "" });
  const [count, setCount] = useState(() => Math.min(3, maxQuestions));
  const [review, setReview] = useState<Omit<PdfReview, "questions" | "readingText"> & { questions: ReviewQuestion[]; sourceUrl: string }>();
  const [stage, setStage] = useState<StageProgress | null>(null);
  const [events, setEvents] = useState<PdfReviewProgress[]>([]);
  const [verified, setVerified] = useState(0);
  const [requirements, setRequirements] = useState("");
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  const [title, setTitle] = useState(t("Ôn đọc từ PDF", "Reading review from PDF"));
  const [readingText, setReadingText] = useState("");
  const [status, setStatus] = useState<"idle" | "generating" | "saving">("idle");
  const [generationFailed, setGenerationFailed] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const sourceUrl = useRef("");
  const pageUrls = useRef(new Map<number, string>());

  useEffect(() => () => {
    pending.current?.abort();
    if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
    for (const url of pageUrls.current.values()) URL.revokeObjectURL(url);
    pageUrls.current.clear();
  }, []);

  async function generate(event: FormEvent) {
    event.preventDefault();
    if (!file || pending.current || status !== "idle") return;
    setError("");
    setGenerationFailed(false);
    if (file.size > MAX_BYTES) {
      setError(generationError({ code: "PDF_REVIEW_SIZE" }, t, locale));
      setGenerationFailed(true);
      return;
    }

    const request = new AbortController();
    pending.current = request;
    setStage(null);
    setEvents([]);
    setVerified(0);
    setStatus("generating");
    try {
      const token = await getToken();
      request.signal.throwIfAborted();
      const result = await generatePdfReview(token ?? "", props, file, {
        language: locale, count, requirements, ...(pageMode === "range" ? range : {}),
      }, request.signal, progress => {
        if (request.signal.aborted) return;
        setEvents(current => [...current.slice(-149), progress]);
        if (progress.type === "question") setVerified(progress.index);
        else setStage(progress);
      });
      if (request.signal.aborted) return;
      sourceUrl.current = URL.createObjectURL(new Blob([file], { type: "application/pdf" }));
      setReadingText(result.readingText);
      setReview({ ...result, sourceUrl: sourceUrl.current, questions: result.questions.map(question => ({ ...question, answerIndex: question.options.indexOf(question.correctAnswer), keep: true })) });
    } catch (cause) {
      if (!request.signal.aborted) {
        setError(generationError(cause as ApiError, t, locale));
        setGenerationFailed(true);
      }
    } finally {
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
    const cached = pageUrls.current.get(page);
    if (cached) return cached;
    if (!file || !("lessonId" in props)) throw new Error("PDF unavailable");
    const token = await getToken();
    signal.throwIfAborted();
    const image = await renderPdfReviewPage(token ?? "", props.lessonId, props.draftVersionId, file, page, signal);
    signal.throwIfAborted();
    const url = URL.createObjectURL(image);
    pageUrls.current.set(page, url);
    return url;
  }, [props, file, getToken]);

  function updateQuestion(index: number, patch: Partial<ReviewQuestion>) {
    setReview(current => current && ({ ...current, questions: current.questions.map((question, position) => position === index ? { ...question, ...patch } : question) }));
  }

  async function save(publish: boolean) {
    if (!review || status !== "idle") return;
    setError("");
    if ("classId" in props) {
      const questions: ChallengeQuestion[] = [];
      for (const question of review.questions.filter(item => item.keep)) {
        const options = question.options.map(option => option.trim());
        const prompt = question.prompt.trim();
        const explanation = question.explanation.trim();
        if (!prompt || prompt.length > 500 || !explanation || !options[question.answerIndex] || options.some(option => !option) || new Set(options.map(option => option.normalize("NFC").toLowerCase())).size !== options.length) {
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
    const units = [];
    for (const [index, question] of review.questions.entries()) {
      if (!question.keep) continue;
      const options = question.options.map(option => option.trim());
      if (options.some(option => !option) || new Set(options.map(option => option.normalize("NFC").toLowerCase())).size !== options.length) {
        setError(t(`Câu ${index + 1} cần bốn lựa chọn khác nhau.`, `Question ${index + 1} needs four distinct choices.`));
        return;
      }
      const parsed = lessonQuizSchema(t).safeParse({ ...question, options, correctAnswer: options[question.answerIndex], requiresAudio: false, audioAssetId: "" });
      if (!parsed.success) {
        setError(`${t(`Câu ${index + 1}`, `Question ${index + 1}`)}. ${parsed.error.issues[0].message}`);
        return;
      }
      units.push({ ...parsed.data, audioAssetId: undefined, id: `u_pdf_${Date.now()}_${index}`, ...(question.pdfImage ? { pdfImage: question.pdfImage } : {}) });
    }
    if (!units.length) return;
    setStatus("saving");
    try {
      const token = await getToken();
      await addActivity(token ?? "", props.lessonId, { type: "quiz", readingText: readingText.trim() || undefined, title: activity.data.title, order: props.order, units, expectedDraftVersionId: props.draftVersionId });
      props.onSaved(publish);
    } catch (cause) {
      setError(generationError(cause as ApiError, t, locale));
      setStatus("idle");
    }
  }

  return (
    <Modal open onOpenChange={open => { if (!open && status !== "saving") onClose(); }}
      title={isChallenge ? t("Tạo câu hỏi thử thách từ PDF", "Generate challenge questions from PDF") : t("Tạo bài ôn từ PDF", "Create a review from PDF")} closeLabel={t("Đóng", "Close")} wide closeOnly>
      <div className="grid min-w-0">
      <form onSubmit={event => {
        if (!review) return void generate(event);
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
                <p className="mt-1 text-sm text-ink-muted">{t(`AI tạo được ${review.questions.length}/${count} câu có nguồn đối chiếu. Kiểm tra đáp án rồi chọn câu muốn lưu.`, `AI generated ${review.questions.length}/${count} questions with matching sources. Check the answers and select what to save.`)}</p>
              </div>
            </div>
            {review.skippedPages.length > 0 && <p role="status" className="rounded-lg bg-peach p-3 text-sm text-ink">
              {t(`Các trang chưa đọc được và đã bỏ qua: ${review.skippedPages.join(", ")}.`, `Unreadable pages skipped: ${review.skippedPages.join(", ")}.`)}
            </p>}
            {review.interrupted && <p role="status" className="rounded-lg bg-peach p-3 text-sm text-ink">
              {t("Một nhóm bị gián đoạn. Các câu đã đối chiếu vẫn có thể chỉnh sửa và lưu.", "A batch was interrupted. You can still edit and save the verified questions.")}
            </p>}
            {!!review.unreadVisualPages?.length && <p role="status" className="rounded-lg bg-peach p-3 text-sm">{t("Chưa đọc được hình ở trang ", "Visuals could not be read on pages ") + review.unreadVisualPages.join(", ")}</p>}
            {!isChallenge && <>
            <label className="block space-y-1 text-sm font-semibold">
              {t("Tên hoạt động", "Activity title")}
              <input className={fieldClass} maxLength={200} value={title} onChange={event => setTitle(event.target.value)} disabled={status === "saving"} required />
            </label>
            <label className="block space-y-1 text-sm font-semibold">
              {t("Đoạn đọc AI soạn lại (tùy chọn)", "Rewritten passage (optional)")}
              <textarea className={fieldClass} rows={5} maxLength={18000} value={readingText} onChange={event => setReadingText(event.target.value)} disabled={status === "saving"} />
            </label>
            </>}
            {review.questions.map((question, index) => (
              <fieldset key={index} className="min-w-0 space-y-3 rounded-lg border border-lavender p-3" disabled={status === "saving"}>
                <legend className="px-1 text-sm font-semibold">{t(`Câu ${index + 1}`, `Question ${index + 1}`)}</legend>
                <label className="inline-flex min-h-9 items-center gap-2 text-sm">
                  <input type="checkbox" checked={question.keep} onChange={event => updateQuestion(index, { keep: event.target.checked })} />
                  {t("Giữ câu này", "Keep this question")}
                </label>
                <div className="rounded-lg bg-canvas p-3 text-sm">
                  <a className="font-semibold underline" target="_blank" rel="noopener noreferrer" href={`${review.sourceUrl}#page=${question.sourcePage}`}>
                    {t(`Mở PDF ở trang ${question.sourcePage}`, `Open PDF at page ${question.sourcePage}`)}
                  </a>
                  {question.sourceImage && <span className="ml-2 text-xs font-semibold">{t("Nguồn hình ảnh", "Image evidence")}</span>}
                  {review.ocrPages.includes(question.sourcePage) && <span className="ml-2 text-xs text-ink-muted">{t("Nguồn OCR", "OCR source")}</span>}
                  <blockquote className="mt-1 break-words text-ink-muted">{question.sourceQuote}</blockquote>
                </div>
                {!isChallenge && <>
                {question.pdfImage && <img src={question.pdfImage} className="max-h-64 max-w-full rounded-lg object-contain" alt={t(`Ảnh cắt từ trang ${question.sourcePage}`, `Crop from page ${question.sourcePage}`)} />}
                <div className="flex flex-wrap gap-2 text-sm">
                  <button type="button" className="secondary" onClick={() => setCropIndex(index)}>{t(question.pdfImage ? "Cắt lại ảnh" : "Xem và cắt ảnh từ PDF", question.pdfImage ? "Crop again" : "Preview and crop image from PDF")}</button>
                  {question.pdfImage && <button type="button" className="secondary" onClick={() => updateQuestion(index, { pdfImage: undefined })}>{t("Bỏ ảnh", "Remove image")}</button>}
                </div>
                {cropIndex === index && <PdfImageCrop key={index} page={question.sourcePage} loadPage={loadCropPage} onClose={() => setCropIndex(null)}
                  onCrop={pdfImage => { updateQuestion(index, { pdfImage }); setCropIndex(null); }} />}
                </>}
                <label className="block space-y-1 text-sm">
                  {t("Nội dung câu hỏi", "Question text")}
                  <textarea className={fieldClass} rows={3} maxLength={isChallenge ? 500 : 600} value={question.prompt} onChange={event => updateQuestion(index, { prompt: event.target.value })} />
                </label>
                <p className="text-sm">{t("Chọn một đáp án đúng", "Select one correct answer")}</p>
                {question.options.map((option, position) => (
                  <div key={position} className="flex items-center gap-3">
                    <input type="radio" className="shrink-0" name={`pdf-answer-${index}`} checked={question.answerIndex === position}
                      aria-label={t(`Đáp án đúng là phương án ${position + 1}`, `Option ${position + 1} is correct`)}
                      onChange={() => updateQuestion(index, { answerIndex: position })} />
                    <input className={fieldClass} value={option} maxLength={200} aria-label={t(`Phương án ${position + 1}`, `Option ${position + 1}`)}
                      onChange={event => updateQuestion(index, { options: question.options.map((value, optionIndex) => optionIndex === position ? event.target.value : value) })} />
                  </div>
                ))}
                <label className="block space-y-1 text-sm">
                  {t("Giải thích đáp án", "Answer explanation")}
                  <textarea className={fieldClass} rows={2} maxLength={600} value={question.explanation} onChange={event => updateQuestion(index, { explanation: event.target.value })} />
                </label>
              </fieldset>
            ))}
          </>
        ) : (
          <fieldset disabled={status !== "idle"} className="min-w-0 space-y-4">
            <label className="block space-y-1 text-sm font-semibold">{t("Yêu cầu soạn đề (tùy chọn)", "Question writing requirements (optional)")}
              <textarea className={fieldClass} rows={2} value={requirements} maxLength={1000} onChange={event => setRequirements(event.target.value)} placeholder={t("Ví dụ: HSK 3, kiểm tra tình huống ứng dụng, giải thích bằng tiếng Việt", "For example: HSK 3, application questions, explanations in English")} />
            </label>
            <label className="block space-y-1 text-sm font-semibold">
              {t("Tệp PDF", "PDF file")}
              <input className={fieldClass} type="file" accept="application/pdf,.pdf" required onChange={event => { setFile(event.target.files?.[0]); setError(""); setGenerationFailed(false); }} />
            </label>
            <p className="text-xs text-ink-muted">{t("PDF tối đa 25 MiB. Với tài liệu dài, AI có thể dùng trích đoạn từ mỗi trang.", "PDFs can be up to 25 MiB. For long documents, AI may use excerpts from each page.")}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-sm">{t("Phạm vi trang", "Pages")}
                <select className={fieldClass} value={pageMode} onChange={event => setPageMode(event.target.value === "all" ? "all" : "range")}>
                  <option value="all">{t("Tất cả", "All")}</option>
                  <option value="range">{t("Chọn khoảng trang", "Page range")}</option>
                </select>
              </label>
              <label className="space-y-1 text-sm">{t("Từ trang", "From page")}
                <input className={`${fieldClass} disabled:opacity-50`} type="number" min={1} step={1} value={range.startPage} disabled={pageMode === "all"} required={pageMode === "range"} onChange={event => setRange({ ...range, startPage: event.target.value })} />
              </label>
              <label className="space-y-1 text-sm">{t("Đến trang", "To page")}
                <input className={`${fieldClass} disabled:opacity-50`} type="number" min={Number(range.startPage) || 1} step={1} value={range.endPage} disabled={pageMode === "all"} required={pageMode === "range"} onChange={event => setRange({ ...range, endPage: event.target.value })} />
              </label>
              <label className="space-y-1 text-sm">{t("Số câu tối đa", "Maximum questions")}
                <select className={fieldClass} value={count} onChange={event => setCount(Number(event.target.value))}>
                  {Array.from({ length: maxQuestions }, (_, index) => index + 1).map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
            </div>
          </fieldset>
        )}
        {status !== "generating" && events.length > 0 && <details className="rounded-lg border border-line bg-canvas/60" open={generationFailed ? true : undefined}>
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">{t("Nhật ký tạo đề", "Review activity")}</summary>
          <PdfReviewLog events={events} />
        </details>}
        {error && (
          <div className="flex items-center gap-3">
            {generationFailed && <KaZhenMascot state="pdf-review-error" size={112} />}
            <p role="alert" className="min-w-0 flex-1 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-lavender pt-4">
          {status === "idle" && !review && !generationFailed && <KaZhenMascot size={64} className="mr-auto" />}
          <button ref={submitButton} type="submit" className={review && !isChallenge && props.allowPublish ? "secondary min-h-11" : "primary min-h-11"} disabled={status !== "idle" || (review ? !review.questions.some(question => question.keep) : !file)}>
            {status === "saving" ? t("Đang lưu…", "Saving…") : review ? (isChallenge ? t("Thêm vào thử thách", "Add to challenge") : t("Lưu bản nháp", "Save draft")) : t("AI tạo câu hỏi", "Generate questions")}
          </button>
          {review && !isChallenge && props.allowPublish && <button type="button" className="primary min-h-11" disabled={status !== "idle" || !review.questions.some(question => question.keep)} onClick={() => void save(true)}>{t("Lưu và xuất bản", "Save and publish")}</button>}
        </div>
      </form>
      {status === "generating" && <PdfReviewLoading stage={stage} events={events} verified={verified} count={count} onCancel={cancelGeneration} />}
      </div>
    </Modal>
  );
}
