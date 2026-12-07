// Expected content and permissions are graded on HTTP replies. These examples are never model instructions.
export const helpCases = [
  ["teacher", "practice", "teacherCapabilities", /quản lý lớp[\s\S]*PDF[\s\S]*Teacher Pro[\s\S]*còn 9 lượt/i, [
    "hạn mức giáo viên được những tính năng gì", "Vai trò giảng viên có quyền làm gì?", "What permissions do teachers have?", "Tài khoản giáo viên làm được gì trong lớp?",
  ]],
  ["teacher", "practice", "application", /đã có quyền giảng viên[\s\S]*Không gian giảng viên/, [
    "làm sao để trở thành giáo viên", "Mình còn phải đăng ký giảng viên không?",
  ]],
  ["student", "home", "application", /Hồ sơ.*Trở thành giảng viên[\s\S]*minh chứng/, [
    "Mình muốn đăng ký giáo viên ở đâu?", "I'd like to become a teacher", "Tôi muốn đứng lớp trên KaZhen",
  ]],
  ["student", "profile", "applicationStatus", /Hồ sơ giảng viên của bạn:/, [
    "Ho so cua minh den dau roi?", "Is my teacher application approved?", "Đơn xin dạy của mình được chấp nhận chưa?",
  ]],
  ["teacher", "teacher", "teacherClass", /duyệt|tham gia/, [
    "Xin chỉ cách duyệt học sinh mới vào nhóm học", "Where can I manage my class?",
  ]],
  ["teacher", "home", "teacher", /bản nháp[\s\S]*xuất bản/, [
    "Tạo bài học cho lớp thì bắt đầu từ đâu?", "How do I publish a lesson for my class?",
  ]],
  ["teacher", "teacher", "pdf", /Tạo bài ôn từ PDF[\s\S]*bản nháp/, [
    "Mình muốn lấy PDF để tạo bài ôn", "Có cách nào biến tài liệu thành câu hỏi?",
  ]],
  ["teacher", "teacher", "grading", /Chấm Rubric|chấm theo tiêu chí/i, [
    "Chỗ nào để chấm rubric bài viết?", "I want to grade student work",
  ]],
  ["reviewer", "home", "admin", /mở danh sách hồ sơ[\s\S]*bổ sung/i, [
    "Xét duyệt hồ sơ giảng viên ở đâu?", "Open the review applications dashboard", "Trang xử lý các đơn xin đứng lớp nằm ở đâu?",
  ]],
  ["student", "profile", "avatar", /Bảo mật[\s\S]*ảnh đại diện/, [
    "thay ảnh hồ sơ chỗ nào", "Where can I update my profile photo?", "Mình muốn thay tấm hình hiện bên cạnh tên", "Can I change the photo in my account settings?",
  ]],
  ["student", "profile", "profile", /cập nhật tên, email hoặc số điện thoại/, [
    "Cach doi ten hien thi tren ho so", "cho minh doi email da lien ket",
  ]],
  ["student", "home", "resetPassword", /đăng nhập[\s\S]*quên mật khẩu/i, [
    "Quên mật khẩu lúc đăng nhập rồi", "I forgot my password and need to log back in",
  ]],
  ["student", "profile", "password", /Bảo mật[\s\S]*Mật khẩu/, [
    "Đổi pass cũ sang cái mới", "Tui muốn đổi cái pass đang xài",
  ]],
  ["student", "home", "session", /đăng nhập[\s\S]*đăng xuất/, [
    "Ơ lại báo phiên hết hạn rồi", "Where do I sign out?",
  ]],
  ["student", "home", "privacy", /7 ngày[\s\S]*Xóa lịch sử/, [
    "Lich su chat luu bao lau", "Can I delete conversation history?",
  ]],
  ["student", "home", "language", /Tiếng Việt hoặc English/, [
    "Muốn chuyển giao diện sang tiếng Anh", "How do I change the website language?",
  ]],
  ["student", "home", "classes", /Lớp học[\s\S]*mã[\s\S]*duyệt/, [
    "Thầy cho mã lớp rồi giờ vào đâu?", "Can I join a class with a code?", "Cô gửi mã để vào nhóm học thì nhập chỗ nào?", "Người ta gửi mã mời vào lớp, dán ở đâu?",
  ]],
  ["student", "classes", "classWork", /chọn đúng lớp[\s\S]*Nộp bài/, [
    "Cách nộp bài nói cô giao", "Where do I upload my speaking task?",
  ]],
  ["student", "classes", "challenges", /một lượt[\s\S]*công bố sau hạn/, [
    "Bảng xếp hạng thử thách tuần xem ở đâu?", "When does the weekly challenge leaderboard show up?",
  ]],
  ["student", "profile", "progress", /\d+ XP[\s\S]*chuỗi học/, [
    "Streak của em đang mấy ngày", "show my learning progress",
  ]],
  ["student", "home", "lessons", /Bài học[\s\S]*tìm và lọc/, [
    "Tim bai hoc o dau?", "How can I browse lessons?",
  ]],
  ["student", "lesson", "reader", /Pinyin[\s\S]*ghi âm/, [
    "Bật phiên âm và phát ghi âm ở đâu?", "How can I show Pinyin in the reader?",
  ]],
  ["student", "home", "practiceHelp", /hoạt động luyện tập[\s\S]*bấm kiểm tra/, [
    "Hướng dẫn cách chơi ghép từ", "How do the matching games work?",
  ]],
  ["student", "plans", "plans", /Student Plus[\s\S]*lượt AI Tutor mỗi tháng/, [
    "student plus có quyền lợi gì", "How many Tutor credits come with Student Plus?",
  ]],
  ["student", "plans", "plans", /^Teacher Pro[\s\S]*lượt AI Tutor mỗi tháng/, [
    "Cái gói xịn nhất được gì", "Hạn mức Teacher Pro bao nhiêu lượt?",
  ]],
  ["student", "plans", "plans", /đang dùng Free và còn 5 lượt/, [
    "Mình còn bao nhiêu lượt?", "How many credits do I have left?",
  ]],
  ["teacher", "plans", "plans", /đang dùng Teacher Pro và còn 9 lượt/, [
    "Tôi đang dùng gói nào?", "What's my subscription?",
  ]],
  ["student", "home", "payment", /chưa thể tra hoặc xác nhận giao dịch/, [
    "Tui chuyển khoản rồi sao chưa lên gói?", "Can you confirm the payment I made?",
  ]],
  ["student", "home", "contact", /Câu hỏi thường gặp[\s\S]*liên hệ/, [
    "Gửi góp ý hay báo lỗi ở đâu?", "How can I report a bug?",
  ]],
];

export const tutorCases = [
  ["Giải thích nghĩa của 你好 và pinyin ngắn thôi.", /nǐ\s*hǎo|ní\s*hǎo|chào/i],
  ["Tiếng Trung nói 'cảm ơn' thế nào?", /谢谢|xièxie|xiè\s*xie/i],
  ["Give an example using the Mandarin measure word 本.", /[这那一两二三四五六七八九十]本\p{Script=Han}{0,2}[书書笔筆]/u, /^(?![\s\S]*瓶)[\s\S]*(?:chai|lọ|bottles?)|[一两二三四五六七八九十这那]本(?:水|酒|瓶)/i],
  ["请用中文举一个含有“昨天”的句子。", /昨天.{1,28}[。！]|.{1,20}昨天/u],
  ["Phân biệt 不 với 没, kèm một ví dụ tiếng Trung.", /不[\s\S]*没|没[\s\S]*不/u],
  ["Máy tính chơi game nói tiếng Trung sao?", /游戏(?:电脑|主机)|(?:玩游戏的|电竞)电脑/i],
];
