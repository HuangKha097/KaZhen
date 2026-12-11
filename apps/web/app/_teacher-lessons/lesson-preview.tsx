import { AppIcon } from "../ui/app-icon";
import { TeacherScreen } from "../teacher/workspace-route";
import { useUi } from "../ui-provider";
import { AudioPlayer } from "../audio-player";
import type { LessonDetail, PrePublishChecklist } from "../lessons-api";

type Props = {
  lessonDetail: LessonDetail;
  checklist: PrePublishChecklist;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublish?: () => Promise<unknown>;
  publishing: boolean;
  publishDisabled: boolean;
};

export function LessonPreview({ lessonDetail, checklist, open, onOpenChange, onPublish, publishing, publishDisabled }: Props) {
  const { locale, t } = useUi();
  const checks: [boolean, string][] = [
    [checklist.hasActivities, t("Có ít nhất 1 hoạt động", "At least 1 activity present")],
    [checklist.quizUnitsComplete, t("Trắc nghiệm: Đủ đề bài, >=2 lựa chọn & đáp án", "Quiz: Prompt, >=2 options & answer")],
    [checklist.quizExplanationsProvided, t("Trắc nghiệm: Có giải thích chi tiết", "Quiz: Explanation provided")],
    [checklist.audioQuestionsAttached, t("Câu hỏi nghe đã có tệp âm thanh", "Listening questions have audio")],
    [checklist.matchingPairsComplete, t("Ghép cặp: Có ít nhất 2 cặp ghép", "Matching: >= 2 pairs")],
    [checklist.classScopeValid, t("Phạm vi lớp: Đã chọn lớp học hợp lệ", "Class scope: Valid class assigned")],
  ];

  return (
    <TeacherScreen open={open} onOpenChange={onOpenChange} title={t("Xem trước: ", "Preview: ") + lessonDetail.title} closeLabel={t("Đóng", "Close")} wide>
      {/* Body */}
      <div className="space-y-6">
        {/* Checklist Summary Box */}
        <div
          className={`rounded-2xl border p-5 ${
            checklist.canPublish
              ? "border-mint bg-mint/15 text-forest"
              : "border-[#fcd34d] bg-[#fefce8] text-[#78350f]"
          }`}
        >
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-sm">
              <AppIcon name={checklist.canPublish ? "check" : "lock"} size={24} />{" "}
              {checklist.canPublish
                ? t("Đủ điều kiện xuất bản", "Ready to Publish")
                : t("Chưa đủ điều kiện xuất bản", "Not Ready for Publishing")}
            </h4>
            <span className="badge bg-white text-xs font-bold">
              {checklist.canPublish ? t("Sẵn sàng", "Ready") : t("Cần bổ sung", "Needs attention")}
            </span>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2 text-xs">
            {checks.map(([passed, label]) => (
              <div key={label} className="flex items-center gap-2">
                <span className={passed ? "text-forest font-bold" : "text-red-700 font-bold"}>
                  <AppIcon name={passed ? "check" : "close"} size={20} alt={passed ? t("Đạt", "Passed") : t("Chưa đạt", "Not passed")} />
                </span>
                <span>{label}</span>
              </div>
            ))}
          </div>

          {checklist.errorMessages.length > 0 && (
            <div className="mt-4 border-t border-amber-200 pt-3 text-xs space-y-1">
              <span className="font-bold">{t("Cần hoàn thiện trước khi xuất bản:", "Required fixes:")}</span>
              {checklist.errorMessages.map((err, errIdx) => (
                <p key={errIdx} className="text-red-700">
                  • {locale === "vi" ? err.vi : err.en}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Student View Simulation */}
        <div className="rounded-2xl border border-lavender bg-canvas/40 p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-lavender pb-3">
            <span className="text-xs font-bold uppercase text-ink-muted">
              {t("Giao diện học sinh (Mô phỏng)", "Student Interface Simulation")}
            </span>
            <span className="badge bg-mint text-forest text-xs">
              {lessonDetail.scope === "public" ? t("Công khai", "Public") : t("Lớp riêng", "Class-scoped")}
            </span>
          </div>

          {/* Reading Content */}
          {lessonDetail.version?.content?.text && (
            <div className="rounded-xl bg-white p-5 shadow-xs space-y-3">
              <h4 className="text-xs font-bold text-forest uppercase">
                {t("Bài đọc / Hội thoại", "Reading & Dialogue")}
              </h4>
              <p className="text-2xl font-bold leading-relaxed text-forest" lang="zh-Hans">
                {lessonDetail.version.content.text}
              </p>
              {lessonDetail.version.content.pinyin && (
                <p className="font-mono text-sm text-ink-muted">
                  {lessonDetail.version.content.pinyin}
                </p>
              )}
              {lessonDetail.version.content.translation && (
                <p className="text-sm text-ink-muted">
                  {lessonDetail.version.content.translation}
                </p>
              )}
              {lessonDetail.version.content.audioAssetId && (
                <div className="pt-2">
                  <AudioPlayer
                    assetId={lessonDetail.version.content.audioAssetId}
                    title={t("Phát âm thanh bài đọc", "Play reading audio")}
                  />
                </div>
              )}
            </div>
          )}

          {/* Interactive Activities */}
          {lessonDetail.activities.map((act, actIdx) => (
            <div key={act.id} className="rounded-xl bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <span className="badge bg-mint text-forest font-bold">
                  {t(`Hoạt động ${actIdx + 1}`, `Activity ${actIdx + 1}`)}
                </span>
                <span className="font-bold text-sm">{act.title}</span>
              </div>

              {act.instructions && (
                <p className="text-xs text-ink-muted">{act.instructions}</p>
              )}

              <div className="space-y-4 pt-2">
                {act.units.map((unit, uIdx) => (
                  <div key={unit.id} className="rounded-xl border border-lavender p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">
                        {uIdx + 1}. {" "}
                        {unit.prompt}
                      </span>
                      {unit.requiresAudio && (
                        <span className="badge bg-mint/40 text-forest text-xs">
                          <AppIcon name="headphones" size={20} /> Audio
                        </span>
                      )}
                    </div>

                    {unit.audioAssetId && (
                      <AudioPlayer assetId={unit.audioAssetId} title={unit.prompt} />
                    )}

                    {act.type === "quiz" && unit.options && (
                      <div className="grid gap-2 sm:grid-cols-2 pt-1">
                        {unit.options.map((opt, oIdx) => (
                          <div
                            key={oIdx}
                            className={`rounded-xl border p-3 text-xs font-medium cursor-pointer transition-colors ${
                              opt === unit.correctAnswer
                                ? "border-mint bg-mint/20 text-forest font-bold"
                                : "border-gray-200 bg-canvas hover:bg-lavender/50"
                            }`}
                          >
                            <span className="mr-1.5 font-bold">{String.fromCharCode(65 + oIdx)}.</span>
                            {opt}
                          </div>
                        ))}
                      </div>
                    )}

                    {(act.type === "sentence_order" || act.type === "dictation") && <p className="font-bold" lang="zh">{unit.correctAnswer}</p>}
                    {act.type === "flashcard" && <p className="text-sm">{unit.pinyin} · {unit.correctAnswer}</p>}
                    {unit.explanation && (
                      <div className="rounded-lg bg-mint/10 p-2.5 text-xs text-forest">
                        <span className="font-semibold"><AppIcon name="idea" size={20} /> {t("Giải thích đáp án: ", "Explanation: ")}</span>
                        {unit.explanation}
                      </div>
                    )}

                    {act.type === "matching" && (
                      <div className="flex items-center gap-3 pt-1">
                        <span className="rounded-xl bg-mint/30 px-3 py-1.5 text-xs font-bold text-forest">
                          {unit.prompt}
                        </span>
                        <span>⇄</span>
                        <span className="rounded-xl bg-lavender px-3 py-1.5 text-xs font-semibold text-ink">
                          {unit.correctAnswer}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-lavender pt-5">
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="secondary min-h-[44px]"
        >
          {t("Đóng", "Close")}
        </button>

        {onPublish && (
          <button
            type="button"
            onClick={async () => {
              await onPublish();
              onOpenChange(false);
            }}
            disabled={publishDisabled}
            className={`primary min-h-[44px] inline-flex items-center gap-2 ${
              !checklist.canPublish ? "opacity-60 cursor-not-allowed" : ""
            }`}
          >
            {publishing ? (
              t("Đang xuất bản…", "Publishing…")
            ) : (
              <>
                <span aria-hidden="true"><AppIcon name="rocket" size={20} /></span>
                {t("Xuất bản bài học ngay", "Publish Lesson Now")}
              </>
            )}
          </button>
        )}
      </div>
    </TeacherScreen>
  );
}
