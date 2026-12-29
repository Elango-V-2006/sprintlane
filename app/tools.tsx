import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Person, Task, Cycle } from "./model";
import { date } from "./model";
import { Mail, Hash, RefreshCw, Send, Download } from "lucide-react";
type Settings = {
  configured: boolean;
  webhook: boolean;
  mail: boolean;
  slack: boolean;
  logs: {
    id: string;
    created: string;
    channel: string;
    kind: string;
    status: string;
    result: number;
    attempts: number;
  }[];
};
export function Notifications({
  db,
  team,
}: {
  db: SupabaseClient;
  team: string;
}) {
  const [data, set] = useState<Settings>(),
    [info, message] = useState(""),
    [locked, busy] = useState(false),
    [url, input] = useState("");
  async function reload() {
    const r = await db.rpc("delivery_settings", { t: team });
    if (r.error) message(r.error.message);
    else set(r.data);
  }
  useEffect(() => {
    reload();
    const timer = setInterval(reload, 15000);
    return () => clearInterval(timer);
  }, [team]);
  async function action(
    fn: string,
    args: Record<string, unknown>,
    success: string,
  ) {
    busy(true);
    message("");
    try {
      const { error } = await db.rpc(fn, { t: team, ...args });
      if (error) message(error.message);
      else {
        input("");
        message(success);
        await reload();
      }
    } catch {
      message("Connection interrupted. Check the log before retrying.");
    } finally {
      busy(false);
    }
  }
  return (
    <div className="grid gap-4">
      {info && <p role="status">{info}</p>}
      {!data && !info && <p>Checking connections…</p>}
      {data && (
        <>
          <p>
            Test messages contain no task data. Email tests go only to your
            confirmed account. Slack tests go to the connected channel.
          </p>
          {(["email", "slack"] as const).map((channel) => {
            const mail = channel === "email",
              ready = mail ? data.configured : data.webhook,
              enabled = mail ? data.mail : data.slack;
            return (
              <div key={channel} className="box grid gap-3">
                <div className="line">
                  {mail ? <Mail size={18} /> : <Hash size={18} />}
                  <b>{mail ? "Resend" : "Slack"}</b>
                  <div className="grow" />
                  {ready ? "Configured" : "Setup needed"}
                </div>
                {mail ? (
                  !ready && (
                    <p>
                      In Supabase Vault add sprintlane_resend and
                      sprintlane_from. Authentication emails use separate SMTP
                      settings.
                    </p>
                  )
                ) : (
                  <>
                    <label>
                      {ready ? "Replace webhook" : "Incoming webhook"}
                      <input
                        type="password"
                        placeholder="Paste securely from Slack"
                        autoComplete="off"
                        value={url}
                        onChange={(e) => input(e.target.value)}
                      />
                    </label>
                    <div className="line">
                      <button
                        className="outline"
                        type="button"
                        disabled={!url.trim() || locked}
                        onClick={() =>
                          action(
                            "set_hook",
                            { url: url.trim() },
                            "Saved. Run a test to check delivery.",
                          )
                        }
                      >
                        Save webhook
                      </button>
                      {ready && (
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() =>
                            confirm("Disconnect Slack?") &&
                            action("set_hook", { url: "" }, "Disconnected")
                          }
                        >
                          Disconnect
                        </button>
                      )}
                    </div>
                  </>
                )}
                <div className="line">
                  <button
                    type="button"
                    className="outline"
                    disabled={locked || !ready}
                    onClick={() =>
                      action(
                        "preferences",
                        {
                          m: mail ? !enabled : data.mail,
                          s: mail ? data.slack : !enabled,
                        },
                        "Preferences updated",
                      )
                    }
                  >
                    {enabled ? "Disable" : "Enable"} alerts
                  </button>
                  <button
                    className="primary"
                    type="button"
                    disabled={!ready || locked}
                    onClick={() =>
                      action(
                        "test_delivery",
                        { medium: channel },
                        "Test queued. Allow two minutes, then check the log and destination.",
                      )
                    }
                  >
                    <Send />
                    Test {channel}
                  </button>
                </div>
              </div>
            );
          })}
          <div className="line">
            <b>Recent deliveries</b>
            <button type="button" onClick={reload}>
              <RefreshCw />
              Refresh
            </button>
          </div>
          <p>
            Accepted means the provider accepted the request. Check your inbox
            or channel for receipt.
          </p>
          {!data.logs.length && <p>No delivery attempts yet.</p>}
          {data.logs.map((l) => (
            <div className="box" key={l.id}>
              <b>
                {l.kind} · {l.channel}
              </b>
              <p>
                {l.status} {l.result ? " · HTTP " + l.result : ""} ·{" "}
                {l.attempts} attempts
              </p>
              <time>{new Date(l.created).toLocaleString()}</time>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
type Note = { id: string; author: string; body: string; at: string };
export function Discussion({
  db,
  team,
  id,
  people,
  write,
}: {
  db: SupabaseClient;
  team: string;
  id: string;
  people: Person[];
  write: boolean;
}) {
  const [notes, set] = useState<Note[]>([]),
    [draft, type] = useState(""),
    [err, warn] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    let active = true,
      version = 0;
    async function load() {
      const v = ++version;
      const { data, error } = await db
        .from("comments")
        .select()
        .eq("team", team)
        .eq("task", id)
        .order("at");
      if (active && v === version) {
        if (error) warn(error.message);
        else set(data);
      }
    }
    load();
    const ch = db
      .channel("thread-" + id)
      .on(
        "postgres_changes",
        {
          schema: "public",
          table: "comments",
          event: "INSERT",
          filter: "task=eq." + id,
        },
        load,
      )
      .subscribe((s) => {
        if (s === "SUBSCRIBED") load();
      });
    const timer = setInterval(load, 15000);
    return () => {
      active = false;
      clearInterval(timer);
      db.removeChannel(ch);
    };
  }, [team, id]);
  return (
    <div className="grid gap-2">
      <b>Discussion</b>
      {notes.map((n) => (
        <div className="box break-words" key={n.id}>
          <b>
            {people.find((p) => p.uid === n.author)?.name || "Former member"}
          </b>{" "}
          <time>{new Date(n.at).toLocaleString()}</time>
          <p>{n.body}</p>
        </div>
      ))}
      {err && <p role="alert">{err}</p>}
      {write && (
        <div className="line">
          <input
            aria-label="Comment"
            placeholder="Write a comment"
            maxLength={2000}
            value={draft}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          <button
            className="outline"
            type="button"
            disabled={!draft.trim() || busy}
            onClick={async () => {
              lock(true);
              const { error, data } = await db
                .from("comments")
                .insert({ task: id, team, body: draft.trim() })
                .select()
                .single();
              lock(false);
              if (error) return warn(error.message);
              warn("");
              type("");
              set((prev) =>
                prev.some((n) => n.id === data.id) ? prev : [...prev, data],
              );
            }}
          >
            Post
          </button>
        </div>
      )}
    </div>
  );
}
export function Inbox({
  db,
  onJoin,
}: {
  db: SupabaseClient;
  onJoin: (s: string) => void;
}) {
  const [items, set] = useState<{ id: string; name: string; access: string }[]>(
      [],
    ),
    [err, warn] = useState("");
  useEffect(() => {
    db.rpc("pending").then(({ data, error }) => {
      if (error) warn(error.message);
      else set(data);
    });
  }, []);
  return (
    <>
      {err && <p>{err}</p>}
      {items.map((i) => (
        <button
          type="button"
          className="primary"
          key={i.id}
          onClick={async () => {
            const { data, error } = await db.rpc("accept_invite", { k: i.id });
            if (error) warn(error.message);
            else onJoin(data);
          }}
        >
          Join {i.name} as {i.access}
        </button>
      ))}
    </>
  );
}
export function Metrics({ tasks, cycles }: { tasks: Task[]; cycles: Cycle[] }) {
  const [since, range] = useState(""),
    [show, toggle] = useState(true);
  const rows = tasks.filter(
      (t) => !since || (t.updated || "").slice(0, 10) >= since,
    ),
    done = rows.filter((t) => t.stage === 3).length;
  function download() {
    const csv = [
      ["ID", "Task", "Status", "Priority", "Due", "Hours"],
      ...rows.map((t) => [
        t.num,
        t.title,
        ["To do", "In progress", "In review", "Done"][t.stage],
        t.priority,
        t.due,
        t.hours,
      ]),
    ]
      .map((r) =>
        r
          .map((v) => {
            const s = String(v ?? "");
            return (
              '"' +
              (/^[\s]*[=+@-]/.test(s) ? "'" : "") +
              s.replaceAll('"', '""') +
              '"'
            );
          })
          .join(","),
      )
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "sprintlane.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="panel my-5">
      <div className="line flex-wrap">
        <h2>Workspace overview</h2>
        <label>
          Updated since{" "}
          <input
            type="date"
            value={since}
            onChange={(e) => range(e.target.value)}
          />
        </label>
        <button className="outline" onClick={download}>
          <Download />
          CSV
        </button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 my-4">
        {Object.entries({
          Tasks: rows.length,
          Completed: done,
          Pending: rows.length - done,
          Overdue: rows.filter((t) => t.due && t.stage !== 3 && t.due < date())
            .length,
          "Active sprints": cycles.filter((s) => s.phase === "Active").length,
        }).map(([key, v]) => (
          <div className="box" key={key}>
            <p>{key}</p>
            <h2>{v}</h2>
          </div>
        ))}
      </div>
      <button onClick={() => toggle(!show)}>
        {show ? "Hide" : "Show"} sprint progress
      </button>
      {show &&
        cycles.map((s) => {
          const all = rows.filter((t) => t.cycle === s.id),
            count = all.filter((t) => t.stage === 3).length;
          return (
            <details key={s.id} className="my-3">
              <summary>
                {s.name} · {count} of {all.length} complete
              </summary>
              <p>
                {s.goal || "No goal recorded"} · {s.phase}
              </p>
              {s.velocity != null && (
                <p>Velocity at close · {s.velocity} completed tasks</p>
              )}
              <p>{s.retro}</p>
              <div className="track">
                <div
                  style={{ width: (100 * count) / (all.length || 1) + "%" }}
                />
              </div>
            </details>
          );
        })}
      <h2 className="mt-6">Selected sprint</h2>
    </div>
  );
}
