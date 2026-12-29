import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Paperclip, Star } from "lucide-react";
import type { Task } from "./model";
export type Project = { id: string; name: string };
type Attachment = { id: string; filename: string; bytes: number };
export function ProjectBar({
  projects,
  selected,
  select,
  create,
  storage,
}: {
  projects: Project[];
  selected: string;
  select: (v: string) => void;
  create?: () => void;
  storage: string;
}) {
  const [saved, save] = useState<string[]>([]),
    [recent, remember] = useState<string[]>([]);
  useEffect(() => {
    save(JSON.parse(localStorage.getItem(storage + "-saved") || "[]"));
    remember(JSON.parse(localStorage.getItem(storage + "-recent") || "[]"));
  }, [storage]);
  function change(v: string) {
    select(v);
    if (v) {
      const next = [v, ...recent.filter((x) => x !== v)].slice(0, 4);
      remember(next);
      localStorage.setItem(storage + "-recent", JSON.stringify(next));
    }
  }
  return (
    <div className="line mb-4 flex-wrap">
      <select
        className="outline max-w-48"
        value={selected}
        aria-label="Filter by project"
        onChange={(e) => change(e.target.value)}
      >
        <option value="">All projects</option>
        {projects.map((p) => (
          <option value={p.id} key={p.id}>
            {saved.includes(p.id) ? "★ " : ""}
            {p.name}
          </option>
        ))}
      </select>
      {selected && (
        <button
          aria-label="Favorite project"
          aria-pressed={saved.includes(selected)}
          onClick={() => {
            const next = saved.includes(selected)
              ? saved.filter((x) => x !== selected)
              : [selected, ...saved];
            save(next);
            localStorage.setItem(storage + "-saved", JSON.stringify(next));
          }}
        >
          <Star fill={saved.includes(selected) ? "#f2b23e" : "none"} />
        </button>
      )}
      {create && (
        <button className="outline" onClick={create}>
          New project
        </button>
      )}
      <div className="grow" />
      {recent
        .filter((id) => id !== selected)
        .slice(0, 2)
        .map((id) => {
          const p = projects.find((x) => x.id === id);
          return p ? (
            <button
              key={id}
              className="text-xs"
              title="Recently viewed"
              onClick={() => change(id)}
            >
              {p.name.slice(0, 24)}
            </button>
          ) : null;
        })}
    </div>
  );
}
export function Files({
  db,
  team,
  task,
  write,
}: {
  db: SupabaseClient;
  team: string;
  task: string;
  write: boolean;
}) {
  const [items, list] = useState<Attachment[]>([]),
    [info, note] = useState(""),
    [busy, lock] = useState(false);
  async function load() {
    const { error, data } = await db.rpc("files_for", { t: team, k: task });
    if (error) note(error.message);
    else list(data);
  }
  useEffect(() => {
    load();
  }, [team, task]);
  async function upload(f: File) {
    note("");
    if (f.size > 1048576 || !["image/png", "image/jpeg"].includes(f.type))
      return note("Select a PNG or JPEG up to 1 MiB.");
    lock(true);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let s = "";
      for (let i = 0; i < bytes.length; i += 8192)
        s += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const { error } = await db.rpc("attach", {
        t: team,
        k: task,
        label: f.name.replace(/[^a-z0-9_. -]/gi, "_"),
        mime: f.type,
        payload: btoa(s),
      });
      if (error) note(error.message);
      else await load();
    } catch {
      note("Upload interrupted. Refresh before retrying.");
    } finally {
      lock(false);
    }
  }
  async function download(f: Attachment) {
    const { data, error } = await db.rpc("fetch_image", { t: team, k: f.id });
    if (error || !data) return note("Attachment unavailable");
    const bytes = Uint8Array.from(atob(data), (x) => x.charCodeAt(0));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([bytes], { type: "application/octet-stream" }),
    );
    a.download = f.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  return (
    <div className="grid gap-2">
      <b>Attachments</b>
      {items.map((f) => (
        <button
          type="button"
          className="box break-all"
          key={f.id}
          onClick={() => download(f)}
        >
          <Paperclip />
          {f.filename} · {Math.ceil(f.bytes / 1024)} KB
        </button>
      ))}
      {write && items.length < 5 && (
        <label>
          Attach PNG or JPEG · up to 1 MiB
          <input
            type="file"
            accept="image/png,image/jpeg"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = "";
            }}
          />
        </label>
      )}
      {info && <p role="alert">{info}</p>}
    </div>
  );
}
export function ProjectStats({
  tasks,
  projects,
}: {
  tasks: Task[];
  projects: Project[];
}) {
  return (
    <div className="panel">
      <h2>Projects · {projects.length}</h2>
      {projects.map((p) => {
        const rows = tasks.filter((t) => t.project === p.id && !t.cancelled),
          n = rows.filter((t) => t.stage === 3).length;
        return (
          <details key={p.id} className="my-4">
            <summary>
              {p.name} · {n} of {rows.length} complete
            </summary>
            <p>
              {rows
                .filter((t) => t.stage !== 3)
                .reduce((a, t) => a + (Number(t.hours) || 0), 0)}{" "}
              estimated hours remaining
            </p>
            <div className="track">
              <div style={{ width: (100 * n) / (rows.length || 1) + "%" }} />
            </div>
          </details>
        );
      })}
    </div>
  );
}
type Day = {
  day: string;
  activity: number;
  remaining: number | null;
  completed: number | null;
};
export function Trends({
  db,
  team,
  sprint,
  event,
}: {
  db: SupabaseClient;
  team: string;
  sprint: string;
  event?: string;
}) {
  const [rows, set] = useState<Day[]>([]),
    [days, span] = useState(7),
    [metric, choose] = useState<"remaining" | "completed" | "activity">(
      "remaining",
    ),
    [error, warn] = useState(""),
    [selection, inspect] = useState("");
  useEffect(() => {
    let live = true;
    db.rpc("trends", { t: team, s: sprint, span_days: days }).then(
      ({ data, error }) => {
        if (live) {
          set(data || []);
          warn(error?.message || "");
        }
      },
    );
    return () => {
      live = false;
    };
  }, [db, team, sprint, event, days]);
  const maximum = Math.max(1, ...rows.map((r) => r[metric] || 0));
  const chosen = rows.find((r) => r.day === selection) || rows.at(-1);
  return (
    <div className="panel my-4">
      <div className="line flex-wrap">
        <h2>
          {metric === "activity" ? "Workspace activity" : "Sprint trends"}
        </h2>
        <select
          aria-label="Reporting period"
          value={days}
          onChange={(e) => span(+e.target.value)}
        >
          {[7, 14, 30].map((x) => (
            <option key={x} value={x}>
              {x} days
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2 my-4">
        {(["remaining", "completed", "activity"] as const).map((m, i) => (
          <button
            key={m}
            className={metric === m ? "primary" : "outline"}
            onClick={() => choose(m)}
          >
            {["Burndown", "Completed", "Activity"][i]}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <>
          <div className="flex gap-1 items-end h-32">
            {rows.map((d) => (
              <button
                key={d.day}
                onClick={() => inspect(d.day)}
                onFocus={() => inspect(d.day)}
                onMouseEnter={() => inspect(d.day)}
                aria-label={d.day + " " + (d[metric] ?? "No history")}
                className="flex-1 rounded-t-md"
                style={{
                  height:
                    d[metric] === null
                      ? "2px"
                      : Math.max(3, (100 * (d[metric] || 0)) / maximum) + "%",
                  background:
                    d[metric] === null
                      ? "var(--line)"
                      : chosen === d
                        ? "#8c61ff"
                        : "#516eef",
                }}
              />
            ))}
          </div>
          {chosen && (
            <p className="mt-3">
              {chosen.day} UTC ·{" "}
              {chosen[metric] === null
                ? "No recorded history"
                : chosen[metric] +
                  " " +
                  (metric === "activity" ? "events" : "tasks " + metric)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
