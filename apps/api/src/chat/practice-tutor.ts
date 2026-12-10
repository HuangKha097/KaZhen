import type { PracticeService } from "../practice/practice.service.js";
import { chatModelText, practiceOptionGloss } from "./chat-policy.js";

export function practiceOptionText(options: string[], translations: readonly string[]) {
  return options.map((option, index) =>
    `${options.length <= 26 ? String.fromCharCode(65 + index) : index + 1}. ${chatModelText(option)} — ${translations[index]!.trim()}`).join("\n");
}

export function knownPracticeTranslations(options: string[]) {
  const translations = options.map(practiceOptionGloss);
  return translations.every(value => value !== undefined) ? practiceOptionText(options, translations) : null;
}

export function practiceTutorHint(question: Awaited<ReturnType<PracticeService["getTutorQuestion"]>>, more: boolean) {
  const { type, visible, lessonTitle, activityTitle, number } = question;
  const heading = `${lessonTitle} · ${activityTitle} · ${type === "matching" || type === "flashcard" ? "Thẻ" : "Câu"} ${number}`;
  const review = question.review;
  if (review) return { code: "PRACTICE_REVIEW", text: [heading, `Đáp án đã công bố: ${review.correct}`, review.explanation, question.learning].filter(Boolean).join("\n\n") };
  let hint: string;
  if (type === "sentence_order") {
    const questionWord = visible.options.some(tile => /吗|呢|？|\?$/.test(tile));
    const time = visible.options.some(tile => /今天|昨天|明天|现在|时候|[一二三四五六七八九十两\d]+点/.test(tile));
    hint = questionWord
      ? more ? "Thử dựng phần câu trần thuật trước. Nếu có trợ từ nghi vấn như 吗, xem nó có đứng sau phần câu hoàn chỉnh để biến câu đó thành câu hỏi không."
        : "Nhìn các thẻ ở cuối câu trước. Có dấu hỏi hoặc trợ từ nào giúp bạn nhận ra đây là một câu hỏi không?"
      : time ? more ? "Thử đặt cụm chỉ thời gian trước động từ. Xếp riêng chủ ngữ, hành động và phần đi kèm hành động trước khi ghép cả câu."
        : "Trong các thẻ có cụm chỉ thời gian. Hãy nhận ra cụm đó trước, rồi xác định ai làm hành động nào."
        : more ? "Thử tìm động từ chính và nhóm các thẻ bổ nghĩa đi cùng nó. Đọc lại cả câu để xem chủ ngữ đứng ở đâu và câu đã đủ ý chưa."
          : "Bắt đầu bằng cách tìm chủ ngữ và hành động chính trong các thẻ. Ghép phần đó trước rồi mới thêm nơi chốn hoặc đối tượng.";
  } else if (type === "dictation" || visible.requiresAudio || visible.audioAssetId) {
    hint = more ? "Nghe chậm từng cụm. Viết nháp âm tiết hoặc thanh điệu bạn chắc chắn, sau đó nghe lại chỗ còn trống và đối chiếu những từ có âm gần giống nhau."
      : "Nghe một lượt để bắt ý chính, rồi nghe lại riêng phần đầu và phần cuối. Tìm từ khóa hoặc mốc thời gian trước khi chọn hay gõ câu trả lời.";
  } else if (type === "matching" || type === "flashcard") {
    hint = more ? "Thử đặt từ trên thẻ vào một cụm bạn đã gặp. Loại những nghĩa khác loại từ, chẳng hạn nghĩa chỉ người khi từ đang chỉ một hành động."
      : "Nhìn từ trên thẻ và nhẩm xem đó là người, vật, hành động hay tính chất. Dùng nhóm nghĩa đó để thu hẹp lựa chọn.";
  } else {
    const prompt = visible.prompt;
    const clue = /哪里|哪儿|在哪|ở đâu/i.test(prompt) ? "địa điểm"
      : /什么时候|几点|哪天|khi nào|mấy giờ/i.test(prompt) ? "thời gian"
        : /多少|几[个本岁件天]|bao nhiêu/i.test(prompt) ? "số lượng"
          : /谁|là ai/i.test(prompt) ? "người được nhắc đến"
            : /为什么|tại sao|vì sao/i.test(prompt) ? "nguyên nhân" : null;
    hint = clue ? more ? `Quay lại đúng câu hoặc đoạn có thông tin về ${clue}. So từng lựa chọn với chi tiết đó, nhất là phương án nhắc đúng chủ đề nhưng đổi một thông tin nhỏ.`
      : `Câu này đang hỏi về ${clue}. Hãy tìm chi tiết thuộc nhóm đó trong đề hoặc đoạn đọc trước khi xem các lựa chọn.`
      : more ? "Gạch ra hai chi tiết bạn chắc chắn từ đề hoặc đoạn đọc. So từng phương án với cả hai chi tiết, rồi loại phương án chỉ khớp một phần."
        : "Đọc lại yêu cầu để xác định đề đang hỏi nghĩa, chi tiết hay ý chính. Tìm một từ khóa trong câu hỏi rồi dò phần tương ứng trước khi chọn.";
  }
  const next = more ? "Thử chọn hoặc nhập câu trả lời rồi bấm kiểm tra. Khi câu này có kết quả, mình có thể giải thích đáp án đã công bố."
    : "Bạn thử bước này trước nhé. Nếu vẫn vướng, cứ hỏi tiếp.";
  return { code: "PRACTICE_HINT", text: `${heading}\n\n${hint}\n\n${next}` };
}
