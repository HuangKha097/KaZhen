"use client";

import { useReducedMotion } from "motion/react";
import Image, { type StaticImageData } from "next/image";
import grading from "./grading/frame-01.png";
import writing from "./lesson-writing/frame-02.png";
import writingSuccess from "./lesson-writing/frame-04.png";
import notFoundMascot from "./not-found.webp";
import processing from "./pdf-processing-mascot.gif";
import pdfReviewError from "./pdf-review-error.png";
import pdfReviewSuccess from "./pdf-review-success.png";
import practiceCelebrate from "./practice-score-above-50.png";
import practiceEncourage from "./practice-score-50-or-below.png";
import excited from "./states/excited.png";
import happy from "./states/happy.png";
import hello from "./states/hello.png";
import stillProcessing from "./states/processing.png";
import regret from "./states/regret.png";
import suggestion from "./states/suggestion.png";
import support from "./states/support.png";
import thinking from "./states/thinking.png";

export type MascotActivity = "grading" | "writing" | "processing";
export type MascotState = "idle" | MascotActivity | "thinking" | "success" | "error" |
  "happy" | "excited" | "suggestion" | "greeting" | "support" | "not-found" |
  "pdf-review-success" | "pdf-review-error" | "practice-encourage" | "practice-celebrate";

const reference: Record<MascotState, StaticImageData> = {
  idle: hello, grading, writing, processing, thinking, success: happy, error: regret,
  happy, excited, suggestion, greeting: hello, support, "not-found": notFoundMascot,
  "pdf-review-success": pdfReviewSuccess, "pdf-review-error": pdfReviewError,
  "practice-encourage": practiceEncourage, "practice-celebrate": practiceCelebrate,
};

export function KaZhenMascot({
  state = "idle", activity = "writing", size = 96, className = "", animateProcessing = false,
}: {
  state?: MascotState;
  activity?: MascotActivity;
  size?: number;
  className?: string;
  animateProcessing?: boolean;
}) {
  const reduced = useReducedMotion();
  const animated = state === "processing" && (animateProcessing || !reduced);
  const image = state === "processing" && !animated ? stillProcessing : state === "success" && activity === "writing" ? writingSuccess : reference[state];

  return (
    <span className={`mascot ${className}`} style={{ width: size, aspectRatio: 1 }} aria-hidden="true">
      <Image alt="" src={image} width={size} height={size} draggable={false}
        loading={animated ? "eager" : undefined} unoptimized={animated} />
    </span>
  );
}
