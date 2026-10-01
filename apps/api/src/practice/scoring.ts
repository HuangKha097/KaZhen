/**
 * Scoring and evaluation module for practice attempts and units.
 * BR-01: Hoàn thành và chấm luyện tập
 * - Một câu chọn đáp án hoặc một cặp ghép là một đơn vị chấm.
 * - Đúng nhận một đơn vị; sai nhận 0; không điểm từng phần.
 * - Điểm = 100 × số đơn vị đúng / tổng đơn vị, tổng > 0. Ví dụ 17/20 = 85/100.
 * - Dùng câu trả lời đầu tiên của từng đơn vị để tính điểm luyện.
 * - Sửa sau feedback giúp học nhưng không đổi điểm đó.
 * - Hiển thị hai chữ số thập phân. Sau V1, dùng điểm chưa làm tròn để xếp hạng.
 */

export interface ScoreResult {
  score: number;
  scoreFormatted: string;
  rawScore: number;
  correctUnits: number;
  totalUnits: number;
  incorrectUnits: number;
}

/**
 * Calculates practice score on a 100-point scale according to BR-01.
 *
 * @param correctUnits Number of units answered correctly on first try
 * @param totalUnits Total number of units in the activity
 * @returns ScoreResult with rounded score (2 decimals), formatted string, and unrounded rawScore
 */
export function calculateScore(correctUnits: number, totalUnits: number): ScoreResult {
  if (totalUnits <= 0) {
    return {
      score: 0,
      scoreFormatted: "0.00",
      rawScore: 0,
      correctUnits: 0,
      totalUnits: 0,
      incorrectUnits: 0,
    };
  }

  const rawScore = (100 * correctUnits) / totalUnits;
  const score = Math.round(rawScore * 100) / 100;
  const scoreFormatted = (Math.round(rawScore * 100) / 100).toFixed(2);
  const incorrectUnits = Math.max(0, totalUnits - correctUnits);

  return {
    score,
    scoreFormatted,
    rawScore,
    correctUnits,
    totalUnits,
    incorrectUnits,
  };
}

/**
 * Evaluates whether a student answer matches the trusted correct answer.
 * Exact match after trimming and lowercase normalization.
 * Sai = 0, không có điểm từng phần (no partial points).
 */
export function evaluateUnitAnswer(submittedAnswer: string, trustedCorrectAnswer: string): boolean {
  if (typeof submittedAnswer !== "string" || typeof trustedCorrectAnswer !== "string") {
    return false;
  }
  return submittedAnswer.trim().toLowerCase() === trustedCorrectAnswer.trim().toLowerCase();
}
