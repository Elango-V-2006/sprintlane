export type Cycle = {
  id: string;
  name: string;
  starts: string;
  ends: string;
  goal?: string;
  retro?: string;
  phase?: string;
  velocity?: number | null;
};
export type Person = {
  seen?: string;
  uid: string;
  name: string;
  access: string;
};
export type Task = {
  id: string;
  num: number;
  title: string;
  detail: string;
  stage: number;
  tag: string;
  priority: string;
  due: string | null;
  person: string | null;
  cycle: string | null;
  rev: number;
  hours?: number | null;
  starts?: string | null;
  created?: string;
  updated?: string;
  reporter?: string;
  project?: string | null;
  parent?: string | null;
  blocker?: string | null;
  cancelled?: boolean;
};
export type Board = {
  cycles: Cycle[];
  people: Person[];
  tasks: Task[];
  events: { task?: string; body: string; at: string }[];
};
export const empty: Board = { cycles: [], people: [], tasks: [], events: [] };
export const stages = ["To do", "In progress", "In review", "Done"],
  tags = ["Design", "Engineering", "Research", "Marketing", "Product", "Bug"],
  priorities = ["High", "Medium", "Low", "Critical"];
export const date = (n = 0) => {
  let d = new Date();
  d.setDate(d.getDate() + n);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};
export const fmt = (s: string) =>
  new Date(s + "T12:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
export function demo(): Board {
  const people = [
    "Elango V",
    "Maya Chen",
    "Alex Kim",
    "Sara Wilson",
    "Noah Patel",
  ].map((name, i) => ({
    uid: String(i),
    name,
    access: i ? "Editor" : "Owner",
  }));
  const titles = [
    "Design onboarding flow",
    "Set up analytics events",
    "Interview beta users",
    "Build dashboard widgets",
    "Refine mobile navigation",
    "Draft launch email",
    "Review checkout experience",
    "Test password recovery",
    "Create launch graphics",
    "Define color tokens",
    "Connect payment API",
    "Map the customer journey",
    "Audit landing page copy",
    "Write release notes",
    "Add keyboard shortcuts",
    "Clean up event names",
  ];
  return {
    cycles: [{ id: "a", name: "Sprint 12", starts: date(-8), ends: date(5) }],
    people,
    events: [],
    tasks: titles.map((title, i) => ({
      id: String(i),
      title,
      num: 128 - i,
      stage: Math.min(3, Math.floor(i / 3)),
      priority: priorities[[0, 1, 2, 0, 1, 1, 1, 0, 2][i] ?? i % 3],
      tag: tags[[0, 1, 2, 1, 0, 3, 4, 5, 3, 0, 1, 2, 3, 4, 1, 1][i]],
      due: date([3, 4, 5, 1, 2, 3, 1, 0, 2][i] ?? -2),
      person: String([1, 2, 3, 0, 4, 3, 2, 1, 0][i] ?? i % 5),
      cycle: i > 13 ? null : "a",
      detail: "",
      rev: 1,
    })),
  };
}
