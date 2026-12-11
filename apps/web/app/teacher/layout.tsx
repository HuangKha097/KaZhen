import { TeacherHome } from "../learning-shell";
import "./workspace.css";

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<TeacherHome /></>;
}
