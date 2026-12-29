import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Person, Task, Cycle } from "./model";
import { date } from "./model";
import { Mail, Hash, RefreshCw, Send, Download } from "lucide-react";
type Settings = {
  configured: boolean;
  operator: boolean;
  sandbox: boolean;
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
    confirmed_at?: string;
    own_test: boolean;
    provider_ref?: string;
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
    [server, status] = useState<{
      hook: boolean;
      lookup: boolean;
      from: boolean;
      modeMatches: boolean;
    }>();
  async function backend(action: string, id?: string) {
    const {
      data: { session },
    } = await db.auth.getSession();
    if (!session) throw Error("Sign in again");
    const r = await fetch("/api/integrations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + session.access_token,
      },
      body: JSON.stringify({ action, team, id }),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
    return result;
  }
  async function call(action: string, id?: string) {
    busy(true);
    try {
      const r = await backend(action, id);
      message(
        r.saved
          ? "Saved in the private workspace. Run a Slack test."
          : "Resend event: " + r.event,
      );
      await reload();
    } catch (e) {
      message(e instanceof Error ? e.message : "Connection interrupted");
    } finally {
      busy(false);
    }
  }
  useEffect(() => {
    if (data?.operator)
      backend("status")
        .then(status)
        .catch(() => message("Server settings unavailable"));
  }, [data?.operator, team]);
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
            Tests contain no task data. Email goes to the signed-in owner. Slack
            goes to the connected channel. Tests work with automatic alerts off.
          </p>
          {data.sandbox && (
            <p className="box">
              Resend test mode · Only the configured Resend account can receive
              email. Other recipients are blocked. Signup and reset emails use
              Supabase Auth.
            </p>
          )}
          {(["email", "slack"] as const).map((channel) => {
            const mail = channel === "email",
              ready = mail ? data.configured : data.webhook,
              enabled = mail ? data.mail : data.slack,
              last = data.logs.find((l) => l.channel === channel),
              restricted = mail && data.sandbox && !data.operator;
            return (
              <div key={channel} className="box grid gap-3">
                <div className="line">
                  {mail ? <Mail size={18} /> : <Hash size={18} />}
                  <b>{mail ? "Resend" : "Slack"}</b>
                  <div className="grow" />
                  {ready ? "Configured" : "Setup needed"}
                </div>
                <p>
                  Last attempt ·{" "}
                  {last
                    ? (last.confirmed_at
                        ? "Receipt confirmed by owner"
                        : last.status) +
                      " · " +
                      new Date(last.created).toLocaleString()
                    : "None recorded"}
                </p>
                {mail ? (
                  <>
                    {!ready && (
                      <p>Configure the key and sender in Supabase Vault.</p>
                    )}
                    {restricted && (
                      <p>This account is outside the test allowlist.</p>
                    )}
                    {server && (
                      <p>
                        Vercel sender mode{" "}
                        {server.modeMatches ? "matches" : "needs review"} ·
                        Provider lookup{" "}
                        {server.lookup ? "configured" : "optional"}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    {ready ? (
                      <button
                        type="button"
                        className="outline"
                        disabled={locked}
                        onClick={() =>
                          confirm(
                            "Disconnect Slack and stop automatic alerts?",
                          ) && action("set_hook", { url: "" }, "Disconnected")
                        }
                      >
                        Disconnect Slack
                      </button>
                    ) : data.operator ? (
                      <>
                        <p>
                          {server?.hook
                            ? "Server webhook available. Connect only the intended workspace."
                            : "Add SLACK_WEBHOOK_URL in Vercel Production, then redeploy."}
                        </p>
                        <button
                          className="outline"
                          type="button"
                          disabled={!server?.hook || locked}
                          onClick={() => call("connect")}
                        >
                          Save webhook from server
                        </button>
                      </>
                    ) : (
                      <p>
                        Ask the deployment owner to configure Slack for this
                        workspace.
                      </p>
                    )}
                  </>
                )}
                <div className="line">
                  <button
                    type="button"
                    className="outline"
                    disabled={locked || (!enabled && (!ready || restricted))}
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
                    disabled={!ready || locked || restricted}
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
              {l.provider_ref && server?.lookup && (
                <button
                  type="button"
                  className="outline"
                  disabled={locked}
                  onClick={() => call("lookup", l.id)}
                >
                  Check Resend event
                </button>
              )}
              {l.confirmed_at ? (
                <p>
                  Receipt confirmed by owner ·{" "}
                  {new Date(l.confirmed_at).toLocaleString()}
                </p>
              ) : (
                l.own_test &&
                l.kind === "Test" &&
                l.status === "accepted" && (
                  <button
                    type="button"
                    className="outline"
                    disabled={locked}
                    onClick={() =>
                      confirm(
                        "Have you seen this specific test in the destination?",
                      ) &&
                      action("confirm_receipt", { k: l.id }, "Receipt recorded")
                    }
                  >
                    I received this test
                  </button>
                )
              )}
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
