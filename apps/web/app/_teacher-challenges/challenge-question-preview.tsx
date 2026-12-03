import { AudioPlayer } from "../audio-player";
import { AppIcon } from "../ui/app-icon";
import { useUi } from "../ui-provider";
import type { ChallengeQuestion } from "../challenges-api";

export const OPTION_LABELS = ["A", "B", "C", "D", "E", "F"];

export function ChallengeQuestionPreview({ question, index }: { question: ChallengeQuestion; index: number }) {
  const { t } = useUi();
  return (
    <article
      className="rounded-2xl bg-white p-6 shadow-card space-y-5"
    >
      <div className="flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded-xl bg-mint text-sm font-bold text-forest">
          {index + 1}
        </span>
        <h3 className="text-lg font-bold">{question.prompt || t("(Chưa có nội dung câu hỏi)", "(No prompt entered)")}</h3>
      </div>

      {question.audioAssetId && (
        <div className="max-w-md">
          <AudioPlayer assetId={question.audioAssetId} />
        </div>
      )}

      {/* Options Preview */}
      <div className="grid gap-3 sm:grid-cols-2">
        {question.options.map((opt, optIdx) => {
          const isCorrect = question.correctIndex === optIdx;
          return (
            <div
              key={optIdx}
              className={`flex items-center gap-3 rounded-xl border p-3.5 transition-all ${
                isCorrect
                  ? "border-forest bg-mint/30 shadow-sm"
                  : "border-lavender bg-white"
              }`}
            >
              <span
                className={`grid size-7 place-items-center rounded-lg text-xs font-bold ${
                  isCorrect
                    ? "bg-forest text-white"
                    : "bg-lavender text-ink"
                }`}
              >
                {OPTION_LABELS[optIdx]}
              </span>
              <span className="text-sm font-medium">{opt || `(${t("Trống", "Empty")})`}</span>
              {isCorrect && (
                <span className="ml-auto text-xs font-bold text-forest">
                  <AppIcon name="check" size={20} /> {t("Đáp án đúng", "Correct")}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Explanation Box */}
      <div className="rounded-xl border border-lavender bg-lavender/40 p-4 space-y-1">
        <div className="flex items-center gap-1.5 text-xs font-bold text-forest">
          <span aria-hidden="true"><AppIcon name="idea" size={20} /></span>
          <span>{t("Giải thích chi tiết (Hiển thị sau hạn nộp):", "Detailed Explanation (Shown after deadline):")}</span>
        </div>
        <p className="text-xs leading-relaxed text-ink">
          {question.explanation || t("(Chưa có giải thích)", "(No explanation entered)")}
        </p>
      </div>
    </article>
  );
}
