import "@fontsource-variable/inter/index.css";
import "./style.css";
export const metadata = {
  title: "Sprintlane · Sprint workspace",
  description:
    "Plan sprints, assign tasks and track team progress in real time.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
