import { helpArticle, namedPlanTiers, type PlanTier } from "./chat-help.js";
import { asksForTopPlan, asksPersonalCredit, normalizeChat } from "./chat-policy.js";
import { chatPlanCatalog, type chatEntitlement } from "./chat-store.js";
import type { ChatDecision } from "./chat-model.js";

const money = new Intl.NumberFormat("vi-VN");
const localDate = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
const priceQuestion = /\b(gia|hoc phi|bao nhieu (?:tien|dong|mot thang|1 thang|moi thang)|mat (?:bao nhieu|nhieu|nhiu)|phi hang thang|how much|cost|price|pricing)\b/;
const quotaQuestion = /\b(bao nhieu luot|may luot|han muc|quota|allowance|how many (?:turns|credits))\b/;
const benefitsQuestion = /\b(quyen loi|tinh nang|co gi|duoc gi|benefits?|features?|what do i get)\b/;
const compareQuestion = /\b(so sanh|so voi|khac (?:gi|nhau)|hon gi|difference|compare|vs)\b/;
const activationQuestion = /\b(kich hoat|mua goi|dang ky (?:goi|student|teacher)|thanh toan|nang cap (?:len|the nao)|activate|checkout|purchase)\b/;

export function isPlanFollowup(message: string) {
  const words = normalizeChat(message);
  return namedPlanTiers(words).length > 0 || [priceQuestion, quotaQuestion, benefitsQuestion, compareQuestion, activationQuestion].some(pattern => pattern.test(words));
}

export async function planAnswer(message: string, previousTier: PlanTier | undefined,
  getEntitlement: () => Promise<ReturnType<typeof chatEntitlement>>, selection?: ChatDecision) {
  const words = normalizeChat(message);
  const catalog = chatPlanCatalog();
  const plans = {
    free: { name: "Free", price: "Miễn phí", allowance: `${catalog.trial} lượt AI Tutor dùng thử một lần nếu đủ điều kiện.`,
      benefits: "Có bài học, trò chơi luyện tập, trợ lý sử dụng KaZhen và gợi ý trong lúc luyện." },
    student_plus: { name: catalog.student_plus.name, price: `Giá tham khảo ${money.format(catalog.student_plus.referencePriceVnd)}đ/tháng`,
      allowance: `${catalog.student_plus.limit} lượt AI Tutor mỗi tháng.`,
      benefits: "Có các tính năng Free và AI Tutor để giải thích bài học, từ vựng, ngữ pháp, phân tích lỗi sai sau luyện tập và gợi ý ôn tập theo tiến độ." },
    teacher_pro: { name: catalog.teacher_pro.name, price: `Giá tham khảo ${money.format(catalog.teacher_pro.referencePriceVnd)}đ/tháng`,
      allowance: `${catalog.teacher_pro.limit} lượt AI Tutor mỗi tháng.`,
      benefits: "Có các tính năng Free và AI Tutor. Trợ lý có thể hướng dẫn soạn và quản lý bài. Tạo bài ôn từ PDF cần quyền giảng viên đã được xét duyệt. Giáo viên chấm rubric trên KaZhen." },
  } satisfies Record<PlanTier, { name: string; price: string; allowance: string; benefits: string }>;

  const tier = selection?.plan === "highest" ? "teacher_pro"
    : selection?.plan === "previous" ? previousTier : selection?.plan;
  const explicit = namedPlanTiers(words);
  const named = explicit.length ? explicit : tier ? [tier] : asksForTopPlan(words) ? ["teacher_pro" as const] : [];
  const view = selection?.view;
  const comparison = view ? view === "compare" : compareQuestion.test(words);
  const plural = view ? view === "catalog" : /\b(cac goi|nhung goi|danh muc|bao nhieu goi|all plans)\b/.test(words);
  const personal = view ? view === "personal" :
    /\b(goi (?:dang dung|cua minh|cua toi|cua em)|(?:dang |minh |toi )(?:dung|su dung|o) goi|my (?:plan|subscription|quota)|plan am i on|tai khoan (?:cua )?(?:minh|toi|em)|ngay het han)\b/.test(words) ||
    (!named.length && (asksPersonalCredit(words) || /\b(goi hien tai|con (?:duoc )?(?:bao nhieu|may) (?:luot|lan)|luot cua (?:minh|toi|em)|het han (?:khi|luc) nao|(?:turns|credits) (?:do i have|left)|(?:turns|credits) remaining)\b/.test(words)));
  if (personal && !plural && !comparison) {
    const { plan, upgrade, paid, credits, paidCreditFrozen, trialGranted } = await getEntitlement();
    const monthly = paid && upgrade ? ` Hạn mức tài khoản là ${money.format(upgrade.limit)} lượt mỗi tháng.` : "";
    const expiry = plan.expiresAt ? ` Gói có hiệu lực đến ${localDate.format(plan.expiresAt)}.` : "";
    const reset = credits.resetsAt ? ` Chu kỳ mới bắt đầu ngày ${localDate.format(credits.resetsAt)} lúc 07:00 (giờ Việt Nam).`
      : !paid && !paidCreditFrozen ? " Lượt trải nghiệm cấp một lần." : "";
    const state = paidCreditFrozen ? " Lượt trả phí đang tạm khóa để xét hoàn tiền."
      : !paid && !trialGranted && credits.available === 0 ? " Hãy xác minh email chính để nhận lượt trải nghiệm nếu đủ điều kiện." : "";
    return { text: `Bạn đang dùng ${plan.name} và còn ${money.format(credits.available)} lượt AI Tutor. Đã dùng ${money.format(credits.used)} lượt ${paid ? "trong chu kỳ" : "trải nghiệm"}.${monthly}${reset}${expiry}${state}`,
      planTier: plan.id === "paid" ? undefined : plan.id };
  }

  const subject = named[0] ?? (!plural ? previousTier : undefined);
  const activation = view ? view === "activation" : activationQuestion.test(words) && !plural && !comparison;
  if (activation) return { text: helpArticle("plans").text, planTier: subject };

  const asksPrice = view ? view === "price" : priceQuestion.test(words);
  const asksQuota = view ? view === "quota" : quotaQuestion.test(words);
  const asksBenefits = view ? view === "benefits" || view === "catalog" : benefitsQuestion.test(words);
  if (subject && !comparison && named.length < 2) {
    const plan = plans[subject];
    const detail = [asksPrice && `${plan.price}.`, (asksQuota || !asksPrice || asksBenefits) && plan.allowance,
      (asksBenefits || (!asksPrice && !asksQuota)) && plan.benefits].filter(Boolean).join(" ");
    return { text: `${plan.name}\n\n${detail}`, planTier: subject };
  }

  const all = Object.keys(plans) as PlanTier[];
  const tiers = named.length > 1 ? named
    : comparison && named.length === 1 && previousTier && previousTier !== named[0] ? [previousTier, named[0]]
      : comparison ? [...new Set<PlanTier>([subject ?? "student_plus", "student_plus", "teacher_pro"])] : all;
  const rows = tiers.map(tier => {
    const plan = plans[tier];
    return [plan.name, asksPrice && `${plan.price}.`, (!asksPrice || asksQuota) && plan.allowance,
      (comparison || asksBenefits) && plan.benefits].filter(Boolean).join(" · ");
  });
  return { text: rows.join("\n\n") };
}
