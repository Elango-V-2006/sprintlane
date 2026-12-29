import {
  Layers,
  ArrowRight,
  Sun,
  Moon,
  CheckCircle2,
  Users,
  ChartNoAxesCombined,
  ShieldCheck,
  ChevronRight,
  Columns3,
  Clock3,
  CircleDashed,
} from "lucide-react";
export function Landing({
  sign,
  demo,
  dark,
  theme,
}: {
  sign: (v: boolean) => void;
  demo: () => void;
  dark: boolean;
  theme: () => void;
}) {
  return (
    <div className="home">
      <nav>
        <div className="brand">
          <i>
            <Layers />
          </i>
          SprintLane
        </div>
        <a href="#tour">How it works</a>
        <a href="#security">Security</a>
        <a href="#faq">FAQ</a>
        <div className="grow" />
        <button aria-label="Switch theme" onClick={theme}>
          {dark ? <Sun /> : <Moon />}
        </button>
        <button onClick={() => sign(false)}>Sign in</button>
        <button onClick={() => sign(true)} className="primary">
          Get started <ArrowRight />
        </button>
      </nav>
      <div className="lead">
        <span>
          <i className="dot green" />
          Real-time sprint planning
        </span>
        <h1>
          Give every sprint
          <br />
          <strong>a clear finish line.</strong>
        </h1>
        <p>
          Plan the work, see who owns it, and move tasks through review
          together. One live board keeps your team in sync.
        </p>
        <div className="flex gap-3 justify-center">
          <button onClick={() => sign(true)} className="primary">
            Create workspace <ArrowRight />
          </button>
          <button onClick={demo} className="outline">
            <Columns3 />
            Try the board
          </button>
        </div>
      </div>
      <div className="showcase">
        <div className="line">
          <span className="flex items-center gap-2">
            <Layers size={18} /> Product team <ChevronRight size={14} /> Sprint
            12
          </span>
          <span className="tag t0">Example board</span>
        </div>
        <div className="sample">
          {["To do", "In progress", "In review", "Done"].map((s, i) => {
            const I = [CircleDashed, Clock3, Clock3, CheckCircle2][i];
            return (
              <div key={s}>
                <b className="line">
                  <I
                    size={16}
                    color={["#8795b8", "#547dff", "#9674ff", "#1db38e"][i]}
                  />
                  {s}
                  <div className="grow" />
                </b>
                {[
                  ["Design onboarding flow", "Map checkout steps"],
                  ["Build dashboard widgets", "Polish mobile navigation"],
                  ["Review search filters", "Test password recovery"],
                  ["Define color tokens", "Publish release notes"],
                ][i].map((t, j) => (
                  <button key={t} onClick={demo} className="card">
                    <span className={"tag t" + ((i + j) % 5)}>
                      {
                        [
                          "Design",
                          "Engineering",
                          "Research",
                          "Marketing",
                          "Product",
                        ][(i + j) % 5]
                      }
                    </span>
                    <strong>{t}</strong>
                    <div className="line">
                      <p>SL-{128 - i * 2 - j}</p>
                      <span className="avatar">
                        {["EV", "MC", "AK", "NP"][(i + j) % 4]}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      <div id="tour" className="tour">
        {["Plan a sprint", "Work together", "Review progress"].map((a, i) => {
          const I = [Columns3, Users, ChartNoAxesCombined][i];
          return (
            <div key={i}>
              <I />
              <h2>{a}</h2>
              <p>
                {
                  [
                    "Set a goal and dates. Pull the next tasks from your backlog and estimate the effort.",
                    "Invite teammates, assign owners and discuss decisions on the task itself.",
                    "Compare workload and completion, export a report, and capture lessons in your retrospective.",
                  ][i]
                }
              </p>
            </div>
          );
        })}
      </div>
      <div id="security" className="box">
        <h2 className="flex gap-2 items-center">
          <ShieldCheck />
          Workspace privacy
        </h2>
        <p>
          Five membership roles control access. PostgreSQL checks membership on
          each protected request.
        </p>
      </div>
      <div id="faq">
        <h2>Frequently asked questions</h2>
        {[
          [
            "Can I explore without signing in?",
            "Yes. Try the board opens a local example. It stays separate from shared work.",
          ],
          [
            "How can my team join?",
            "Create a workspace, then invite teammates from Team. They can accept after signing in with the invited email.",
          ],
          [
            "Is there a subscription?",
            "No payment is required. No billing or paid plans are active.",
          ],
        ].map(([a, c]) => (
          <details key={a}>
            <summary>{a}</summary>
            <p>{c}</p>
          </details>
        ))}
      </div>
      <footer>
        SprintLane · Elango V
        <a href="https://github.com/Elango-V-2006/sprintlane">GitHub ↗</a>
      </footer>
    </div>
  );
}
