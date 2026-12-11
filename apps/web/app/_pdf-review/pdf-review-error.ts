import { formatLessonError, type ApiError } from "../lessons-api";

export function generationError(error: Partial<ApiError>, t: (vi: string, en: string) => string, locale: "vi" | "en") {
  switch (error.code) {
    case "PDF_REVIEW_RECOVERY_STORAGE": return t("Trình duyệt chưa lưu được phiên soạn bài. Kiểm tra dung lượng và thử lại.", "The browser could not save this session. Check storage and try again.");
    case "PDF_REVIEW_RECOVERY_CONFLICT": return t("Phiên soạn đã được cập nhật ở tab khác. Tải lại trang để tiếp tục.", "Another tab updated the generation session. Reload this page to continue.");
    case "PDF_REVIEW_RESULT_EXPIRED": return t("Kết quả soạn PDF đã hết thời gian lưu. Hãy ước tính lại nếu cần soạn bài mới.", "The generated PDF review has expired. Request a new estimate to generate again.");
    case "PDF_REVIEW_INVALID": return t("Không đọc được tệp. Hãy chọn một PDF hợp lệ.", "Choose a readable PDF file.");
    case "PDF_REVIEW_PASSWORD": return t("Hãy tải lên bản PDF đã gỡ mật khẩu.", "Upload a copy without password protection.");
    case "PDF_REVIEW_FILES": return t("Số PDF vượt giới hạn gói đang hiển thị.", "The PDF count exceeds your displayed plan limit.");
    case "PDF_REVIEW_PAGES": return t("Tổng số trang PDF vượt giới hạn gói. Hãy chọn ít tài liệu hơn.", "The combined page count exceeds your plan limit. Select fewer documents.");
    case "PDF_REVIEW_DUPLICATE_SELECTION": return t("Mỗi PDF chỉ nên chọn một lần.", "Select each PDF only once.");
    case "PDF_REVIEW_CREDITS_INSUFFICIENT": return t("AI Credits chưa đủ cho mức tối đa của yêu cầu này.", "Your AI Credits do not cover this request's maximum.");
    case "PDF_REVIEW_CREDIT_ESTIMATE_EXCEEDED": return t("Ước tính đã thay đổi. Vui lòng kiểm tra lại trước khi soạn.", "The estimate changed. Review it again before generating.");
    case "PDF_REVIEW_JOB_EXISTS": return t("Yêu cầu trước vẫn đang xử lý. Hãy thử khôi phục sau ít phút.", "The previous request is still running. Try recovering it in a moment.");
    case "PDF_REVIEW_JOB_RELEASED": return t("Đã giải phóng Credit tạm giữ. Hãy ước tính lại để tạo yêu cầu mới.", "Reserved credits were released. Estimate again to start a new request.");
    case "PDF_REVIEW_REFUND_HOLD": return t("Credit soạn bài trả phí đang tạm khóa để xét hoàn tiền.", "Paid PDF generation credits are held during refund review.");
    case "PDF_REVIEW_PLAN_LIMIT_CHANGED": return t("Hạn mức gói đã thay đổi. Hãy kiểm tra lại số tệp và số trang.", "Your plan limits changed. Check the number of files and pages.");
    case "PDF_REVIEW_PROVIDER_QUOTA": return t("Hạn mức soạn bài đang tạm hết. Kiến thức đã đọc được giữ lại; bạn thử lại sau nhé.", "Generation quota is temporarily exhausted. Extracted knowledge is retained; try again later.");
    case "PDF_REVIEW_EXTERNAL_DISABLED":
    case "PDF_REVIEW_SECURITY_GATE": return t("Tài liệu cần được kiểm tra quyền sử dụng và bảo mật trước khi soạn bằng AI bên ngoài.", "This document needs a privacy and usage review before external AI generation.");
    case "PDF_REVIEW_VISION_REQUIRED": return t("Máy chủ chưa bật AI đọc hình cho các trang được ghi trong nhật ký. Chưa thể phân tích đầy đủ PDF này. Không trừ credit.", "The server has no vision reader enabled for the pages listed in the log. Complete PDF analysis is unavailable. No credits were charged.");
    case "PDF_REVIEW_VISION_OUTPUT": return t("AI đọc hình chưa trả đủ nội dung sau lần thử lại. Mở nhật ký để xem trang gặp lỗi. Không trừ credit.", "The vision model did not complete its assessment after a retry. Check the log for the affected page. No credits were charged.");
    case "PDF_REVIEW_MODEL_LENGTH": return t("Một bước AI chạm giới hạn đầu ra. Hãy thử lại với ít câu hơn. Không trừ credit.", "An AI step reached its output limit. Try requesting fewer questions. No credits were charged.");
    case "PDF_REVIEW_MODEL_EMPTY": return t("Một bước AI trả kết quả rỗng. Hãy thử lại. Không trừ credit.", "An AI step returned no visible output. Please try again. No credits were charged.");
    case "PDF_REVIEW_KNOWLEDGE_QUALITY": return t("AI chưa trích được kiến thức có dẫn chứng từ PDF. Không trừ credit. Hãy kiểm tra phần chữ hoặc bản scan.", "The AI could not extract source-grounded knowledge. No credits were charged. Check the text or scan quality.");
    case "PDF_REVIEW_KNOWLEDGE_COVERAGE": return t("Một số trang hoặc hình trong PDF chưa đọc được đầy đủ. Xem nhật ký để kiểm tra các trang bị bỏ qua. Không trừ credit.", "Some PDF pages or images could not be read completely. Check the log for skipped pages. No credits were charged.");
    case "PDF_REVIEW_VALIDATION": return t("Chưa đủ căn cứ bảo đảm chất lượng. Không trừ Credits; hãy kiểm tra tài liệu.", "There is not enough evidence to assure quality. No Credits were charged; review the source material.");
    case "PDF_REVIEW_FILE_COVERAGE": return t("Mỗi PDF cần ít nhất một câu và có nội dung đọc được. Hãy kiểm tra số câu và tệp trong nhật ký.", "Each PDF needs at least one question and readable content. Check the question count and the files in the log.");
    case "PDF_REVIEW_INCOMPLETE": return t("KaZhen chưa kiểm được đủ câu cho từng PDF. Xem số câu đã kiểm trong nhật ký trước khi thử lại.", "KaZhen could not verify enough questions for each PDF. See the activity log for the verified count before retrying.");
    case "PDF_REVIEW_SIZE":
    case "PAYLOAD_TOO_LARGE": return t("Mỗi tệp PDF tối đa 25 MiB.", "Each PDF must be at most 25 MiB.");
    case "PDF_REVIEW_PAGE_RANGE": return t("Khoảng trang phải nằm trong PDF và đúng thứ tự.", "Enter an ordered range within the PDF.");
    case "PDF_REVIEW_IMAGE_INVALID": return t("Ảnh đính kèm không hợp lệ. Hãy cắt lại ảnh từ PDF.", "The attachment is invalid. Crop it again from the PDF.");
    case "PDF_REVIEW_IMAGE_STORAGE": return t("Chưa lưu được ảnh đính kèm. Hãy thử lưu lại.", "Could not store the attached image. Try saving again.");
    case "PDF_REVIEW_SOURCE_STORAGE": return t("Chưa lưu được PDF gốc. Hãy thử lưu lại.", "Could not store the original PDF. Try saving again.");
    case "PDF_REVIEW_STREAM_INTERRUPTED": return t("Mất kết nối khi soạn bài. Thử khôi phục yêu cầu để xem kết quả và khoản quyết toán.", "The connection dropped. Retry this request to recover its result and settlement.");
    case "PDF_REVIEW_DRAFT_CHANGED": return t("Bản nháp đã thay đổi. Hãy mở lại bài để tiếp tục.", "This draft has changed. Reopen the lesson to continue.");
    case "PDF_REVIEW_OCR_REQUIRED": return t("Các trang này cần OCR. Hãy dùng bản PDF có thể chọn chữ hoặc bật OCR local.", "These pages need OCR. Use a PDF with selectable text or configure local OCR.");
    case "PDF_REVIEW_NO_TEXT": return t("OCR chưa đọc được các trang đã chọn. Hãy dùng bản scan rõ hơn.", "OCR could not read the selected pages. Try a clearer scan.");
    case "PDF_REVIEW_UNAVAILABLE": return t("AI local chưa sẵn sàng. Hãy kiểm tra dịch vụ Qwen rồi bấm tạo lại.", "Local AI is unavailable. Check the Qwen service and retry.");
    case "PDF_REVIEW_OCR_UNAVAILABLE": return t("Chưa kết nối được máy chủ OCR để đọc trang scan.", "Could not connect to local OCR to read the scanned pages.");
    case "PDF_REVIEW_UPSTREAM": return t("Máy AI local chưa trả được kết quả. Hãy kiểm tra dịch vụ rồi thử lại.", "The local model did not return a result. Check the service and retry.");
    case "PDF_REVIEW_TIMEOUT": return t("AI xử lý quá lâu. Hãy chọn ít trang hoặc ít câu hơn rồi thử lại.", "AI took too long. Choose fewer pages or questions and retry.");
    case "PDF_REVIEW_BUSY": return t("Máy AI đang xử lý một PDF khác. Hãy thử lại sau.", "The local model is processing another PDF. Try again shortly.");
    case "PDF_REVIEW_NO_QUESTIONS": return t("Các câu AI soạn chưa qua bước kiểm đáp án và đối chiếu nguồn. Xem nhật ký để biết tiến độ.", "The drafts did not pass the answer and source checks. See the activity log.");
    case "PDF_REVIEW_MATCH_COUNT": return t("Ghép từ cần ít nhất hai cặp.", "Word matching needs at least two pairs.");
    case "PDF_REVIEW_NO_ACTIVITY_SOURCE": return t("Mỗi PDF cần có chữ Hán phù hợp với dạng bài đã chọn. Hãy đổi trang hoặc đổi tệp.", "Each PDF needs Chinese text suitable for this activity. Change the page range or files.");
    case "PDF_REVIEW_NO_ACTIVITY": return t("AI chưa soạn được đủ mục từ các trang đã chọn. Hãy chọn trang có thêm từ hoặc câu tiếng Trung.", "The AI returned too few usable items. Choose pages with more Chinese words or sentences.");
    default:
      if (error.statusCode === 408 || error.statusCode === 504) return generationError({ code: "PDF_REVIEW_TIMEOUT" }, t, locale);
      if (error instanceof TypeError || error.statusCode === 502 || error.statusCode === 503) {
        return t("Mất kết nối khi xử lý PDF. Hãy thử lại.", "The connection was interrupted while processing the PDF. Try again.");
      }
      return formatLessonError(error.code ?? "ERROR", error.message ?? "", locale);
  }
}
