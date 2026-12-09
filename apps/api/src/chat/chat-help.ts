import type { ChatIdentity, ChatRole } from "./chat-policy.js";

type HelpArticle = { title: string; href?: string; text: string; terms: string[]; role?: ChatRole };

// Reviewed product instructions. Search terms identify topics; replies always use the approved article.
export const helpArticles = {
  app: { title: "Về KaZhen", href: "/about", terms: ["kazhen la gi", "cach dung kazhen", "dung ung dung", "app support", "about kazhen"],
    text: "KaZhen có bài học tiếng Trung, luyện nghe và đọc, trò chơi ghép cặp, lớp học và theo dõi tiến độ. Bạn có thể hỏi mình cách dùng từng mục." },
  plans: { title: "Gói và lượt AI Tutor", href: "/upgrade-plans", terms: ["goi dang ky", "dang ky goi", "goi hien tai", "goi dang dung", "dang dung goi", "dang su dung goi", "goi cua minh", "goi cua toi", "goi nao", "goi hoc", "goi dich vu", "gia goi", "gia tien", "mua goi", "doi goi", "huy goi", "nang cap", "bao nhieu goi", "tra phi", "bang gia", "student plus", "teacher pro", "cac goi", "ai tutor cua minh", "ai tutor cua toi", "subscription", "my plan", "plan am i on", "pricing", "upgrade", "trial credits", "luot tutor", "luot ai", "dung thu"],
    text: "Mở Nâng cấp gói để xem bảng giá theo tháng hoặc theo năm, điều kiện ưu đãi chào mừng và thanh toán qua mã VietQR. Quyền giáo viên được cấp qua xét duyệt hồ sơ riêng." },
  avatar: { title: "Đổi ảnh đại diện", href: "/profile?tab=security", terms: ["anh dai dien", "doi anh", "doi hinh", "anh ho so", "anh tai khoan", "hinh dai dien", "hinh ho so", "avatar", "profile picture", "profile photo", "profile image"],
    text: "Mở Hồ sơ → Bảo mật. Trong phần Hồ sơ của tài khoản, chọn cập nhật hồ sơ, bấm vào ảnh đại diện hoặc mục tải ảnh lên, chọn ảnh mới rồi lưu." },
  profile: { title: "Cập nhật thông tin tài khoản", href: "/profile?tab=security", terms: ["cap nhat ho so", "sua ho so", "doi ten", "doi email", "xac minh email", "doi so dien thoai", "bao mat", "update profile", "update my profile", "change email"],
    text: "Mở Hồ sơ → Bảo mật để cập nhật tên, email hoặc số điện thoại trong trang quản lý tài khoản. Làm theo bước xác minh hiển thị khi thêm hoặc đổi thông tin liên hệ." },
  password: { title: "Đổi hoặc đặt lại mật khẩu", href: "/profile?tab=security", terms: ["mat khau", "matu khau", "password", "quen pass", "doi pass", "reset pass"],
    text: "Khi còn đăng nhập, mở Hồ sơ → Bảo mật rồi tìm mục Mật khẩu trong phần Bảo mật của tài khoản. Khi quên mật khẩu, dùng Quên mật khẩu ở màn đăng nhập và làm theo bước xác minh. Nếu tài khoản dùng Google, đăng nhập bằng đúng Google đã liên kết." },
  resetPassword: { title: "Khôi phục mật khẩu đăng nhập", href: "/sign-in", terms: ["quen mat khau", "forgot my password", "reset my password"],
    text: "Mở trang Đăng nhập, nhập email hoặc tên đăng nhập rồi chọn Quên mật khẩu nếu tài khoản dùng mật khẩu. Làm theo bước xác minh do Clerk hiển thị. Nếu đăng nhập bằng Google, dùng đúng tài khoản Google đã liên kết." },
  payment: { title: "Hỗ trợ giao dịch nâng cấp", href: "/upgrade-plans#payment-history", terms: ["chuyen khoan", "da tra tien", "payment status"],
    text: "Bạn có thể kiểm tra trạng thái đơn hàng và lịch sử thanh toán tại trang Nâng cấp gói. Mình chưa thể tra hoặc xác nhận giao dịch trực tiếp trong chat. Nếu đã chuyển khoản nhưng cần đối soát, hãy giữ mã đơn hàng để liên hệ kênh hỗ trợ chính thức." },
  session: { title: "Đăng nhập và phiên tài khoản", href: "/sign-in", terms: ["het phien", "phien het han", "dang xuat", "dang nhap", "sign in", "sign out", "session expired", "log in", "log out"],
    text: "Nếu phiên hết hạn, mở trang đăng nhập và dùng phương thức đã liên kết với tài khoản. Để đăng xuất, mở menu ảnh đại diện rồi chọn Đăng xuất." },
  privacy: { title: "Lịch sử và quyền riêng tư của chat", href: "/profile?tab=security", terms: ["lich su chat", "lich su tro chuyen", "luu bao lau", "xoa tin nhan", "du lieu chat", "chat history", "delete conversation", "chat privacy"],
    text: "Lịch sử chat thuộc tài khoản đang đăng nhập. Nội dung được giữ tối đa 7 ngày và có thể xoá bằng Xóa lịch sử ở cuối khung chat. Sau khi gửi, bạn có thể bấm Dừng nếu yêu cầu vẫn đang xử lý." },
  lessons: { title: "Tìm bài học", href: "/", terms: ["tim bai hoc", "bai hoc phu hop", "tim bai", "danh sach bai hoc", "chon bai", "find a lesson", "find lessons", "browse lessons"],
    text: "Mở Bài học để tìm và lọc danh sách bài. Để xem bài riêng, mở Lớp học và chọn lớp có bài giáo viên đã mở cho bạn." },
  reader: { title: "Nghe bài đọc và bật phiên âm", terms: ["bat pinyin", "tat pinyin", "bat phien am", "xem phien am", "bat nghia viet", "nghia viet o dau", "phat audio", "phat ghi am", "nghe bai doc", "show pinyin", "play audio", "side by side"],
    text: "Trong Bài đọc · Hội thoại, bật Pinyin hoặc Nghĩa Việt nếu bài có phần tương ứng. Chọn Song song để đối chiếu. Nút phát chỉ xuất hiện khi bài có ghi âm." },
  language: { title: "Đổi ngôn ngữ giao diện", terms: ["doi ngon ngu", "ngon ngu giao dien", "chuyen giao dien", "doi web sang tieng anh", "change interface language", "change website language"],
    text: "Mở menu ảnh đại diện khi đã đăng nhập, hoặc bấm biểu tượng quả địa cầu khi là khách. Trong Ngôn ngữ, chọn Tiếng Việt hoặc English." },
  classes: { title: "Tham gia lớp học", href: "/classes", terms: ["tham gia lop", "vao lop", "ma lop", "ma nhom", "vao nhom hoc", "ma tham gia", "xin vao lop", "cho duyet lop", "join a class", "join class", "class code"],
    text: "Mở Lớp học, nhập mã do giáo viên cấp rồi gửi yêu cầu. Bài của lớp xuất hiện khi giáo viên duyệt bạn và xuất bản học liệu cho lớp." },
  classWork: { title: "Bài giao, bài nói và bài viết", href: "/classes", terms: ["bai duoc giao", "bai tap ve nha", "nop bai", "bai noi", "bai viet", "upload ghi am", "nop anh", "assignment", "speaking task", "writing task"],
    text: "Mở Lớp học và chọn đúng lớp, sau đó mở bài được giao. Làm theo hình thức giáo viên yêu cầu và bấm Nộp bài khi đã kiểm tra bản nháp. Các bài nói và bài viết đã có trong Hồ sơ → Bài nói & viết." },
  challenges: { title: "Thử thách tuần và bảng xếp hạng", href: "/classes", terms: ["thu thach tuan", "bang xep hang", "lich thi", "weekly challenge", "leaderboard"],
    text: "Mở Lớp học → chọn lớp → Thử thách tuần. Mỗi thử thách tính hạng có một lượt. Trả lời đủ rồi tự nộp trước hạn. Kết quả và bảng xếp hạng được công bố sau hạn." },
  progress: { title: "Tiến độ học, EXP và chuỗi ngày", href: "/profile", terms: ["tien do", "streak", "chuoi hoc", "chuoi ngay", "exp", "xp", "learning progress", "diem kinh nghiem"],
    text: "Mở Hồ sơ → EXP & Streak để xem quy tắc cộng điểm và giữ chuỗi ngày." },
  practiceHelp: { title: "Cách luyện tập và xem lại đáp án", href: "/", terms: ["cach luyen tap", "cach choi ghep", "mini game", "mini learning games", "luyen nghe o dau", "practice games", "matching game"],
    text: "Mở bài học và chọn hoạt động luyện tập. Bạn có thể nhờ KaZhen gợi ý câu đang làm. Sau khi bấm kiểm tra và câu có kết quả, bạn có thể hỏi vì sao đáp án đó đúng." },
  application: { title: "Đăng ký trở thành giảng viên", href: "/profile?tab=teacher-application", terms: ["dang ky giang vien", "dang ky giao vien", "dang ky lam giang vien", "tro thanh giang vien", "tro thanh giao vien", "lam giao vien", "become a teacher", "teacher application"],
    text: "Mở Hồ sơ → Trở thành giảng viên, kiểm tra thông tin cá nhân, điền thông tin chuyên môn và nộp minh chứng. Theo dõi trạng thái trong cùng mục." },
  applicationStatus: { title: "Xem trạng thái hồ sơ giảng viên", href: "/profile?tab=teacher-application", terms: ["trang thai ho so", "ho so den dau", "ho so cua toi den dau", "ho so cua minh den dau", "da duyet chua", "application status"],
    text: "Mở Hồ sơ → Trở thành giảng viên để xem trạng thái và yêu cầu bổ sung nếu có." },
  teacherCapabilities: { title: "Quyền và tính năng của vai trò giảng viên", terms: ["quyen giang vien", "quyen giao vien", "tinh nang giang vien", "tinh nang giao vien", "quyen han cua giao vien", "teacher permissions", "teacher features"],
    text: "Giảng viên đã được duyệt có thể quản lý lớp và thành viên, soạn và xuất bản bài học, tạo bài ôn từ PDF, giao Thử thách tuần và chấm bài nói hoặc bài viết bằng rubric. Teacher Pro là gói AI Tutor. Quyền giảng viên được cấp qua xét duyệt hồ sơ." },
  teacher: { title: "Soạn và xuất bản bài học", href: "/teacher?tab=lessons", role: "teacher", terms: ["soan bai", "bien soan", "tao bai hoc", "tao bai tap", "dang bai", "xuat ban", "quan ly bai tap", "create a lesson", "create lesson", "manage exercises", "publish lesson"],
    text: "Trong Không gian giảng viên, mở Bài Nghe & Đọc để tạo bản nháp, thêm văn bản, tệp hoặc hoạt động, xem trước rồi xuất bản. Kiểm tra phạm vi công khai hoặc lớp nhận bài trước khi xuất bản." },
  pdf: { title: "Tạo bài ôn từ PDF bằng AI", href: "/teacher?tab=lessons", role: "teacher", terms: ["pdf", "tao bai on", "cau hoi tu tai lieu", "bien tai lieu thanh cau hoi", "trich xuat cau hoi"],
    text: "Trong Không gian giảng viên, mở Bài Nghe & Đọc → Tạo bài ôn từ PDF. Chọn loại bài và tệp, tạo bản nháp, kiểm tra câu hỏi cùng nguồn trích rồi lưu. Giáo viên duyệt bản nháp trước khi xuất bản." },
  grading: { title: "Chấm điểm và phản hồi bài nộp", href: "/teacher?tab=open-activities", role: "teacher", terms: ["cham bai", "cham diem", "cham rubric", "xem bai nop", "grade student", "grade work", "grading"],
    text: "Trong Không gian giảng viên → Bài nói & viết, chọn lớp và bài giao, rồi mở Bài nộp & Chấm Rubric. Giáo viên chấm theo tiêu chí của bài và gửi phản hồi cho học sinh." },
  teacherClass: { title: "Quản lý lớp và duyệt thành viên", href: "/teacher?tab=classes", role: "teacher", terms: ["tao lop", "quan ly lop", "duyet hoc sinh", "duyet thanh vien", "hoc vien cua lop", "giao bai", "create a class", "manage class", "approve students"],
    text: "Trong Không gian giảng viên → Lớp học, tạo lớp, chia sẻ mã lớp và xử lý yêu cầu tham gia. Chọn đúng lớp để quản lý thành viên và giao bài." },
  admin: { title: "Quản trị & Xét duyệt hồ sơ giảng viên", href: "/admin?section=teacher-applications", role: "admin", terms: ["xet duyet ho so", "duyet ho so", "xet duyet giang vien", "quan tri", "review teacher applications", "review applications", "admin dashboard", "teacher approval"],
    text: "Mở danh sách hồ sơ, kiểm tra thông tin và minh chứng, rồi chọn duyệt, từ chối hoặc yêu cầu bổ sung. Hồ sơ được duyệt mới cấp quyền giảng viên." },
  contact: { title: "Trợ giúp và liên hệ", href: "/about#faq-heading", terms: ["bao loi", "khong tai duoc", "lien he", "gop y", "tro giup", "contact", "report a bug"],
    text: "Thử tải lại trang và kiểm tra kết nối. Nếu lỗi vẫn còn, mở Về KaZhen → Câu hỏi thường gặp để tìm mục liên hệ và gửi mô tả lỗi, kèm tên trang đang mở." },
} satisfies Record<string, HelpArticle>;

export type HelpTopic = keyof typeof helpArticles;
const planNames = {
  free: /\b(?:free|goi mien phi)\b/,
  student_plus: /\b(?:student[\s_-]*plus|plus)\b/,
  teacher_pro: /\b(?:teacher[\s_-]*pro|pro)\b/,
};
export type PlanTier = keyof typeof planNames;

export function namedPlanTiers(words: string) {
  return (Object.keys(planNames) as PlanTier[]).filter(tier => planNames[tier].test(words));
}

const entries = Object.entries<HelpArticle>(helpArticles) as [HelpTopic, HelpArticle][];
export const helpArticle = (topic: HelpTopic): HelpArticle => helpArticles[topic];
export const hasChatRole = (actor: ChatIdentity, role: ChatRole) => role === "teacher" ? actor.teaches : actor.role === role;
export const canReadHelp = (topic: HelpTopic, actor: ChatIdentity) => {
  const role = helpArticle(topic).role;
  return !role || hasChatRole(actor, role);
};

export function matchHelp(words: string): HelpTopic | undefined {
  const query = ` ${words.replace(/[^a-z0-9]+/g, " ").trim()} `;
  let best: HelpTopic | undefined;
  let score = 0;
  for (const [topic, article] of entries) {
    for (const term of article.terms) {
      if (term.length > score && !(best === "avatar" && topic === "profile") && query.includes(` ${term} `)) {
        best = topic;
        score = term.length;
      }
    }
  }
  return best;
}

export function helpChoices(actor: ChatIdentity) {
  return Object.fromEntries(entries.filter(([topic]) => canReadHelp(topic, actor)).map(([topic, article]) => [topic, article.title]));
}
