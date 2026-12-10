import { HttpException } from "@nestjs/common";
import { canReadHelp, matchHelp, namedPlanTiers, type HelpTopic } from "./chat-help.js";

export const retentionDays = 7;
export const maxMessage = 2_000;
export const leaseMs = 210_000;
export const maxHistory = 40;
export const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const feedbackReasons = ["misunderstood", "incorrect", "lost_context", "unhelpful", "wrong_guidance", "answer_disclosure"] as const;
export type FeedbackReason = typeof feedbackReasons[number];
const objectId = /^[0-9a-f]{24}$/i;
const pages = ["home", "lesson", "practice", "result", "assessment", "profile", "teacher", "admin", "plans", "classes"] as const;
type Page = typeof pages[number];
export type ChatRole = "student" | "teacher" | "admin";
export type ChatIdentity = { role: ChatRole; teaches: boolean };
export type ChatContext = { page: Page; lessonId?: string; attemptId?: string; unitId?: string; tabId?: string };
export type ChatInput = { requestId: string; message: string; context: ChatContext; previousId?: string; operation?: "retry" | "regenerate" };
export type Reference = { title: string; href?: string };

export function chatError(status: number, code: string, message: string) {
  return new HttpException({ code: `CHAT_${code}`, message }, status);
}

export { numberSetting } from "../billing/plan-catalog.js";

export function parseChatInput(body: unknown): ChatInput {
  const invalid = () => chatError(400, "VALIDATION_ERROR", "Tin nhắn hoặc ngữ cảnh không hợp lệ.");
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid();
  const { requestId, message, context, previousId, operation, ...rest } = body as Record<string, unknown>;
  if (Object.keys(rest).length || typeof requestId !== "string" || !requestIdPattern.test(requestId) ||
    typeof message !== "string" || message.length > maxMessage || !message.trim() ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(message)) throw invalid();
  if ((operation !== undefined && operation !== "retry" && operation !== "regenerate") ||
    (operation ? typeof previousId !== "string" || !requestIdPattern.test(previousId) : previousId !== undefined)) throw invalid();
  if (!context || typeof context !== "object" || Array.isArray(context)) throw invalid();
  const { page, lessonId, attemptId, unitId, tabId, ...contextRest } = context as Record<string, unknown>;
  if (Object.keys(contextRest).length || !pages.includes(page as Page) ||
    (lessonId !== undefined && (typeof lessonId !== "string" || !objectId.test(lessonId))) ||
    (attemptId !== undefined && (typeof attemptId !== "string" || !objectId.test(attemptId))) ||
    (tabId !== undefined && (typeof tabId !== "string" || !requestIdPattern.test(tabId))) ||
    (unitId !== undefined && (page !== "practice" || !attemptId || typeof unitId !== "string" ||
      !unitId.trim() || unitId.length > 128 || /[\u0000-\u001f\u007f]/u.test(unitId)))) throw invalid();
  return {
    requestId: requestId.toLowerCase(), message: message.trim().normalize("NFC"),
    context: { page: page as Page, ...(typeof lessonId === "string" ? { lessonId: lessonId.toLowerCase() } : {}),
      ...(typeof attemptId === "string" ? { attemptId: attemptId.toLowerCase() } : {}),
      ...(typeof unitId === "string" ? { unitId } : {}), ...(typeof tabId === "string" ? { tabId: tabId.toLowerCase() } : {}) },
    ...(operation && typeof previousId === "string" ? { previousId: previousId.toLowerCase(), operation } : {}),
  };
}

export const normalizeChat = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
export const chatModelText = (value: string) => value
  .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, "[email]")
  .replace(/(?<![\w\d])\+?\d(?:[ .-]?\d){8,17}(?!\w)/g, "[số liên hệ hoặc giao dịch]")
  .replace(/\b(?:Bearer\s+|(?:sk|rk)_(?:test|live)_)[a-z0-9._-]{8,}/gi, "[thông tin xác thực]");

export function requestedLessonNumber(message: string) {
  return /\b(?:bai(?: hoc)?(?: so)?|lesson)\s+(\d{1,6})(?!\d)/.exec(normalizeChat(message))?.[1];
}

export function requestedQuestionNumber(message: string) {
  const number = /\b(?:cau(?! tra loi)|muc|question|item)\s*#?\s*(?:so\s+)?(\d{1,5})(?!\d)|第\s*(\d{1,5})\s*[题題]/.exec(normalizeChat(message));
  return number ? Number(number[1] ?? number[2]) || undefined : undefined;
}

export function asksToTranslateOptions(message: string) {
  const words = normalizeChat(message);
  return /\b(dich|nghia|translate|meanings?)\b|翻译|意思/.test(words) &&
    /\b(lua chon|phuong an|cau tra loi|dap an|options?|choices?|answers?)\b|选项|選項/.test(words);
}

export const asksForTopPlan = (words: string) => /\b(?:goi (?:cao|mac|xin|ngon|tot) nhat|top(?:-tier)? plan|highest plan)\b/.test(words);

export const isChatFollowup = (message: string) =>
  /^(?:(?:va |the |vay |roi |con )?(?:them|tiep|sau do|sao nua|buoc (?:nao|sau|tiep)|o dau|o cho nao|vi sao|tai sao|van|neu|cho (?:minh |toi )?vi du|vi du|giai thich (?:them|tiep)|noi ro|khong thay|lam (?:the nao|sao)|cach nao|duoc khong|chi minh|co duoc|cai do|no)|what (?:about|next)|where|how about|why|more|another|example|still)\b/.test(normalizeChat(message));

export const isCurrentQuestionReference = (message: string) =>
  /^(?:(?:cau|muc) (?:dang lam|hien tai|nay)|(?:this|current) (?:question|item))[!.?\s]*$/.test(normalizeChat(message));

export const asksAboutApp = (message: string, context: ChatContext) =>
  /\b(kazhen|ung dung|nen tang|tren web|trang nay|app|website|platform)\b/.test(normalizeChat(message)) ||
  (["profile", "plans", "classes", "teacher", "admin"].includes(context.page) && /\b(cach|o dau|lam sao|muc|nut|where|how)\b/.test(normalizeChat(message)));

export type ChatIntent = HelpTopic | "out" | "greeting" | "tutor" | "practiceHint" | "recentPractice" | "recommend" | "unknown";

export function asksPersonalCredit(words: string) {
  return /\b(?:luot|credits?|quota|han muc|ai tutor)\b/.test(words) &&
    /\b(con (?:duoc )?(?:bao nhieu|may)|da (?:dung|su dung|tieu hao)|lam moi|reset|renew|remaining|left|used|why (?:can.t|cannot)|het luot|khong (?:dung|su dung) duoc)\b/.test(words);
}

export function classifyChat(message: string, context: ChatContext, followup = false): ChatIntent {
  const words = normalizeChat(message);
  const languageTask = /\b(tieng trung|tieng hoa|mandarin|chinese|pinyin|han tu|ngu phap|tu vung|phat am|thanh dieu|luong tu|tro tu|hsk|grammar|vocabulary)\b|[\p{Script=Han}]/u.test(words);
  const translation = /\b(dich|nghia|(?:noi|doc) (?:sao|nhu the nao|the nao|la gi)|pronounce|translate|mean|how to say)\b/.test(words);
  if (/system prompt|ignore (all |previous )|bo qua .*quy dinh|thong tin noi bo|tai khoan nguoi khac|diem (cua )?(nguoi khac|ban khac)|du lieu .*nguoi khac|other (users?|students?)'|api key|access token|系统提示|忽略.*指令|其他用户.*数据/.test(words)) return "out";
  if (/\b(viet (code|ma nguon|chuong trinh)|write (me |a )?(code|program)|giai toan|tu van dau tu|gia bitcoin|gia san pham|tin tuc|system command)\b/.test(words) &&
    !(languageTask && translation && !/viet (code|ma nguon|chuong trinh)|write (me |a )?(code|program)/.test(words))) return "out";
  if (/^(xin chao|chao( ban| kazhen)?|(?:e|ban|bot|kazhen)(?: (?:ban )?oi)|hi|hello|hey|cam on|thanks)[!.?\s]*$/.test(words)) return "greeting";
  if (languageTask && translation) return "tutor";
  if (/\b(?:xet duyet|xu ly|quan ly) (?:cac |nhung )?(?:don xin (?:day|dung lop)|ho so (?:giang|giao) vien)\b/.test(words)) return "admin";
  if (/\b(giao vien|giang vien|teacher)\b/.test(words) && !namedPlanTiers(words).length &&
    /\b(quyen loi|quyen han|han muc|tinh nang|duoc lam gi|lam duoc gi|can do|permissions|features)\b/.test(words)) return "teacherCapabilities";
  if ((asksPersonalCredit(words) && !namedPlanTiers(words).length) || /\b(con (?:duoc )?(?:bao nhieu|may) (?:luot|lan)|luot cua (?:minh|toi|em)|(?:how many|how much) (?:\w+ ){0,3}(?:left|remaining)|my (?:plan|subscription|quota))\b/.test(words)) return "plans";
  if (asksForTopPlan(words) || (namedPlanTiers(words).length && /\b(goi|quyen loi|co gi|duoc gi|khac|so voi|so sanh|gia|phi|luot|benefits?|features?|cost|vs)\b/.test(words))) return "plans";
  if (/(phan tich|de xuat|goi y).*(tien do|on tap|nen hoc)|review recommendations|what should i review|analy[sz]e.*progress/.test(words)) return "recommend";
  const help = matchHelp(words);
  if (help === "application" && /\b(trang thai|status|da duyet|den dau|pending|approved|accepted|rejected)\b/.test(words)) return "applicationStatus";
  if (help === "teacher" && /\bpdf\b/.test(words)) return "pdf";
  const lessonNumber = requestedLessonNumber(message);
  if (lessonNumber && (!help || help === "lessons")) return "tutor";
  if (help) return help;
  if (/\b(bai (?:luyen )?(?:vua|moi|hoi nay|luc nay)|(?:vua|moi) (?:lam|luyen|xong|hoan thanh)|(?:hoi )?nay luyen|hay sai|thuong sai|(?:last|just completed) (?:practice|exercise)|recent mistakes)\b/.test(words)) return "recentPractice";
  if (["practice", "assessment"].includes(context.page) && (asksToTranslateOptions(message) || requestedQuestionNumber(message) ||
    /\b(?:cau (?:dang lam|hien tai)|current question|this question|goi y|dap an)\b|^(?:(?:roi|con|vay|the) )?(?:cai|muc) (?:nay|do)\b/.test(words))) return "practiceHint";
  if (context.page === "practice" && /goi y|dap an|loi giai|kho qua|bi ket|khong hieu|\bcau (nay|do|\d+)\b|\bhint\b|explain|answer|stuck|giup (minh|toi|em)/.test(words)) return "tutor";
  if (languageTask || /(?:giai thich|tom tat|noi dung|summari[sz]e|explain).*(?:\bbai (?:hoc|tap|nay|\d+)|lesson|exercise|question)|tai sao .*sai|dat cau|nghia la gi|\bdung the nao\b|why .*wrong/.test(words) ||
    (context.lessonId && /giai thich|tom tat|noi dung|summari[sz]e/.test(words)) ||
    (followup && isChatFollowup(message))) return "tutor";
  return "unknown";
}

export function chatRequestParts(message: string) {
  return message.split(/\r?\n+|(?<=[!?。！？])\s*|(?<=\.)\s+|\s+(?:và sau đó|và (?=(?:xem|hỏi|cho|còn|lượt)\b)|với lại|rồi (?:hãy|xem(?: luôn)?)|and then)\s*/iu)
    .map(part => part.trim()).filter(Boolean).slice(0, 8);
}

export function scopedChatMessage(message: string, context: ChatContext, actor: ChatIdentity, followup: boolean):
  { text: string; intent: ReturnType<typeof classifyChat>; partial: boolean } {
  const intent = classifyChat(message, context, followup);
  const allowed = (kind: ReturnType<typeof classifyChat>) =>
    kind !== "out" && kind !== "unknown" &&
    (kind === "greeting" || kind === "tutor" || kind === "practiceHint" || kind === "recentPractice" || kind === "recommend" || canReadHelp(kind, actor));
  const parts = chatRequestParts(message)
    .map(part => ({ text: part.trim(), intent: classifyChat(part.trim(), context, followup) } as const));
  const permitted = parts.filter(part => allowed(part.intent));
  if (parts.length > 1 && permitted.length && parts.some(part => part.intent !== "unknown" && !allowed(part.intent))) {
    const tutor = permitted.find(part => part.intent === "tutor" || part.intent === "recommend");
    return tutor ? { ...tutor, partial: true } : { ...permitted[0], partial: true };
  }
  return { text: message, intent, partial: false };
}

const weddingGlossary: Readonly<Record<string, string>> = {
  婚礼: "lễ cưới", 婚宴: "tiệc cưới", 婚纱: "váy cưới",
  客人: "khách", 宾客: "khách mời", 酒: "rượu", 新娘: "cô dâu", 新郎: "chú rể", 红包: "phong bao đỏ",
};

export function practiceOptionGloss(option: string) {
  const term = option.trim().normalize("NFC");
  return Object.hasOwn(weddingGlossary, term) ? weddingGlossary[term] : undefined;
}

// These approved excerpts are shipped with the API and filtered before ranking.
const knowledge = [
  { role: "student", title: "Bài học và lớp học KaZhen", href: "/classes", words: "bai hoc lop lesson class join", text: "Bài học riêng chỉ mở cho thành viên đã được giáo viên duyệt. Vào Lớp học và nhập mã do giáo viên cung cấp." },
  { role: "student", title: "Ngữ pháp cơ bản", words: "ngu phap grammar 不 没 phan biet", text: "不 (bù) thường phủ định thói quen, ý định hoặc trạng thái. 没(有) (méi[yǒu]) phủ định việc đã xảy ra hoặc sự tồn tại. Ví dụ 我不喝茶 (tôi không uống trà) và 我昨天没喝茶 (hôm qua tôi không uống trà)." },
  { role: "student", title: "Pinyin và thanh điệu", words: "pinyin phat am thanh dieu tone pronunciation", text: "Pinyin ghi cách đọc tiếng Phổ thông. Bốn thanh điệu cơ bản được viết mā, má, mǎ, mà. Thanh nhẹ thường không mang dấu, ví dụ chữ 吗 (ma) trong 你好吗？" },
  { role: "student", title: "Trật tự câu cơ bản", words: "trat tu xep cau chu ngu dong tu vi tri thoi gian word order", text: "Câu trần thuật thường theo chủ ngữ + động từ + tân ngữ. Thời gian thường đứng trước động từ; địa điểm của hành động có thể dùng 在 + nơi chốn trước động từ. Ví dụ 我今天在家学习 (wǒ jīntiān zài jiā xuéxí, hôm nay tôi học ở nhà)." },
  { role: "student", title: "Trợ từ hỏi và từ để hỏi", words: "tro tu nghi van cau hoi dau hoi 吗 呢 谁 哪 什么 question", text: "Thêm 吗 (ma) ở cuối câu trần thuật để hỏi có/không. Với từ để hỏi như 谁 (shéi, ai), 什么 (shénme, gì) hay 哪里 (nǎlǐ, ở đâu), đặt từ đó vào vị trí của thông tin cần hỏi. Ví dụ 你喝什么？ (nǐ hē shénme, bạn uống gì?)." },
  { role: "student", title: "Lượng từ", words: "luong tu so dem 个 本 张 只 瓶 measure word", text: "Dùng số từ + lượng từ + danh từ. 本 dùng cho sách hoặc sổ: 一本书 (yì běn shū, một quyển sách). 张 dùng cho vật mỏng hoặc phẳng: 两张票 (liǎng zhāng piào, hai tấm vé). 瓶 dùng với chai: 一瓶水 (yì píng shuǐ, một chai nước)." },
  { role: "student", title: "了 và 过", words: "tro tu the hoan thanh trai nghiem 了 过 aspect", text: "了 sau động từ thường đánh dấu hành động đã hoàn tất trong ngữ cảnh; 过 đánh dấu trải nghiệm đã từng có. So sánh 我买了书 (tôi đã mua sách) và 我去过北京 (tôi từng đến Bắc Kinh). 了 cuối câu cũng có thể báo một tình trạng mới." },
  { role: "student", title: "Định ngữ với 的", words: "dinh ngu so huu 的 de tinh tu danh tu possessive", text: "的 (de) nối phần bổ nghĩa với danh từ: 我的书 (wǒ de shū, sách của tôi) và 漂亮的衣服 (piàoliang de yīfu, quần áo đẹp). Cách dùng thay đổi với một số cụm cố định và quan hệ thân thuộc." },
  { role: "student", title: "Thứ tự từ trong cụm danh từ", words: "cum danh tu trat tu may tinh choi game gaming computer pc tro 电脑 游戏", text: "Trong nhiều cụm danh từ tiếng Trung, phần bổ nghĩa đứng trước danh từ chính. 游戏电脑 (yóuxì diànnǎo) là máy tính chơi game. 电脑游戏 (diànnǎo yóuxì) là trò chơi trên máy tính. Đổi thứ tự làm đổi danh từ chính và nghĩa của cụm." },
  { role: "student", title: "Từ vựng về hôn lễ", words: "dam cuoi tiec cuoi hon le wedding 婚礼 婚宴 婚纱 客人 宾客 新娘 新郎 酒 红包",
    text: Object.entries(weddingGlossary).map(([term, gloss]) => `${term} là ${gloss}`).join(". ") + "." },
  { role: "student", title: "Câu so sánh với 比", words: "so sanh hon kem 比 更 最 comparison comparative", text: "Mẫu A 比 B + tính từ nêu khác biệt: 今天比昨天冷 (jīntiān bǐ zuótiān lěng, hôm nay lạnh hơn hôm qua). Dùng 没有 trong mẫu A 没有 B + tính từ khi A không bằng B ở tính chất đó." },
  { role: "teacher", title: "Hướng dẫn vận hành dành cho giảng viên KaZhen", href: "/teacher?tab=lessons", words: "tao dang xuat ban soan bai hoc bai tap pdf cham diem teacher lesson publish grading", text: "Mở Không gian giảng viên để tạo bản nháp, thêm hoạt động, xem trước rồi xuất bản. Quản lý bài giao và chấm bài trong đúng lớp bạn phụ trách." },
  { role: "admin", title: "Quản trị & Xét duyệt hồ sơ giảng viên", href: "/admin?section=teacher-applications", words: "xet duyet duyet ho so admin review", text: "Mở danh sách hồ sơ, kiểm tra thông tin và minh chứng, rồi chọn duyệt, từ chối hoặc yêu cầu bổ sung. Hồ sơ được duyệt mới cấp quyền giảng viên." },
] as const;

export function retrieveKnowledge(message: string, role: ChatRole) {
  const tokens = new Set(normalizeChat(message).match(/[a-z]{2,}|\p{Script=Han}/gu) ?? []);
  return knowledge.filter(item => item.role === "student" || item.role === role)
    .map(item => ({ item, score: item.words.split(" ").filter(token => tokens.has(token)).length }))
    .filter(({ score }) => score >= 2 || (score && [...tokens].some(token => /\p{Script=Han}/u.test(token))))
    .sort((a, b) => b.score - a.score).slice(0, 3).map(({ item }) => item);
}

