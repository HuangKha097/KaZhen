import { KaZhenMascot, type MascotState } from "./kazhen-mascot";

const states: Record<"hello" | "processing" | "completed" | "thinking", MascotState> = {
  hello: "greeting", processing: "processing", completed: "happy", thinking: "thinking",
};

type Props = {
  size?: number;
  className?: string;
} & (
  | { pose: keyof typeof states; activity?: never; done?: never }
  | { activity: "lesson-writing" | "grading"; done?: boolean; pose?: never }
);

export function Mascot({ size, className, pose, activity, done }: Props) {
  const requestActivity = activity === "grading" ? "grading" : "writing";
  const state = pose ? states[pose] : done ? "success" : requestActivity;
  return <KaZhenMascot size={size} className={className} state={state} activity={requestActivity} />;
}
