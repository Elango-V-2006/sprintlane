"use client";
import { useState as state, useEffect, useRef, FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  Layers,
  Columns3,
  Inbox,
  ChartNoAxesCombined,
  Users,
  Plus,
  ChevronDown,
  ChevronRight,
  Search,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  Clock3,
  List,
  SlidersHorizontal,
  X,
  Menu,
  LogIn,
  LogOut,
  Ellipsis,
  Bell,
  Trash2,
  Settings2,
  ChevronsUpDown,
  UserRound,
  Flag,
  PanelLeft,
  ArrowUp,
  ArrowDown,
  Minus,
  LayoutGrid,
  FolderKanban,
} from "lucide-react";
import {
  Board,
  Task,
  empty,
  stages,
  tags,
  priorities,
  fmt,
  date,
  demo,
} from "./model";
import { Scenery } from "./scenery";
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);
const views = [
  "Sprint board",
  "Backlog",
  "My tasks",
  "Analytics",
  "Team",
  "Activity",
];
const icons = [Columns3, Inbox, UserRound, ChartNoAxesCombined, Users, Bell],
  dots = [CircleDashed, Clock3, CircleDot, CheckCircle2];
const colors = ["#64748b", "#de8a16", "#8361d9", "#10936b"];
type Team = { id: string; name: string };
export default function Home() {
  const [uid, user] = state(""),
    [teams, setTeams] = state<Team[]>([]),
    [team, choose] = state(""),
    [board, set] = state<Board>(empty),
    [cycle, pick] = state(""),
    [view, go] = state(0),
    [list, toggle] = state(false),
    [q, search] = state(""),
    [filter, by] = state(""),
    [member, who] = state(""),
    [modal, open] = state(""),
    [draft, edit] = state<Task>(),
    [err, warn] = state(""),
    [busy, lock] = state(false),
    [menu, show] = state(false),
    [live, sync] = state(false),
    [signup, register] = state(false),
    [loading, wait] = state(true);
  const ticket = useRef(0),
    drag = useRef<Task | null>(null);
  const local = !uid,
    me = local ? "0" : uid,
    { cycles, people, tasks, events } = board;
  const sprint = cycles.find((s) => s.id === cycle) || cycles[0],
    cid = sprint?.id || null,
    role = people.find((p) => p.uid === me)?.access,
    owner = role === "Owner",
    write = owner || role === "Editor";
  const name = local
    ? "Orbit Studio"
    : teams.find((t) => t.id === team)?.name || "My workspace";
  const pool = tasks.filter((t) =>
    view === 1 ? !t.cycle : view === 2 ? t.person === me : t.cycle === cid,
  );
  const visible = pool.filter(
    (t) =>
      (!filter || t.priority === filter) &&
      (!member || t.person === member) &&
      (t.title + " SL-" + t.num + " " + t.tag)
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const done = pool.filter((t) => t.stage === 3).length,
    pct = pool.length ? Math.round((done * 100) / pool.length) : 0;
  function reset() {
    search("");
    by("");
    who("");
  }
  function nav(i: number) {
    go(i);
    reset();
    show(false);
    open("");
    warn("");
  }
  function popup(m: string) {
    warn("");
    open(m);
    show(false);
  }
  function switching(id: string) {
    ticket.current++;
    choose(id);
    pick("");
    set(empty);
    nav(0);
  }
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (
        event === "INITIAL_SESSION" ||
        event === "SIGNED_IN" ||
        event === "SIGNED_OUT"
      ) {
        user(s?.user.id || "");
        wait(false);
      }
    });
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        open("");
        show(false);
      }
    };
    window.addEventListener("keydown", keys);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("keydown", keys);
    };
  }, []);
  useEffect(() => {
    if (loading) return;
    if (!uid) {
      const load = () => {
        const data = localStorage.getItem("sl-v1");
        set(data ? JSON.parse(data) : demo());
      };
      load();
      window.addEventListener("storage", load);
      return () => window.removeEventListener("storage", load);
    }
    let active = true;
    async function loadTeams() {
      const { data, error } = await db.from("teams").select("*").order("name");
      if (!active) return;
      if (error) return warn(error.message);
      setTeams(data);
      if (!data.some((t) => t.id === team)) {
        switching(data[0]?.id || "");
        if (!data.length) open("Workspace");
      }
    }
    loadTeams();
    const timer = setInterval(loadTeams, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [uid, loading, team]);
  async function refresh() {
    if (!team || !uid) return;
    const n = ++ticket.current;
    const [c, p, t, e] = await Promise.all([
      db
        .from("cycles")
        .select("*")
        .eq("team", team)
        .order("starts", { ascending: false }),
      db.from("people").select("*").eq("team", team),
      db
        .from("tasks")
        .select("id,num,title,detail,stage,tag,priority,due,person,cycle,rev")
        .eq("team", team)
        .order("num", { ascending: false }),
      db
        .from("events")
        .select("*")
        .eq("team", team)
        .order("id", { ascending: false })
        .limit(60),
    ]);
    if (n !== ticket.current) return;
    const failure = c.error || p.error || t.error || e.error;
    if (failure) return warn(failure.message);
    set({ cycles: c.data!, people: p.data!, tasks: t.data!, events: e.data! });
  }
  useEffect(() => {
    if (!uid || !team) return;
    refresh();
    const ch = db
      .channel("board-" + team)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "events",
          filter: "team=eq." + team,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "cycles",
          filter: "team=eq." + team,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "people",
          filter: "team=eq." + team,
        },
        refresh,
      )
      .subscribe((s) => {
        sync(s === "SUBSCRIBED");
        if (s === "SUBSCRIBED") refresh();
      });
    const id = setInterval(refresh, 20000);
    return () => {
      ticket.current++;
      clearInterval(id);
      sync(false);
      db.removeChannel(ch);
    };
  }, [team, uid]);
  function persist(next: Board, body: string) {
    const b = {
      ...next,
      events: [{ body, at: new Date().toISOString() }, ...events].slice(0, 60),
    };
    localStorage.setItem("sl-v1", JSON.stringify(b));
    set(b);
  }
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    lock(true);
    warn("");
    try {
      await fn();
    } catch (e: any) {
      warn(e.message || "Could not save changes. Try again.");
    } finally {
      lock(false);
    }
  }
  async function save(t: Task, remove = false) {
    if (!write) return;
    const { id, num, rev, ...fields } = t;
    if (local) {
      const updated = {
        ...t,
        num: num || Math.max(0, ...tasks.map((t) => t.num)) + 1,
        id: id || crypto.randomUUID(),
      };
      persist(
        {
          ...board,
          tasks: remove
            ? tasks.filter((x) => x.id !== id)
            : id
              ? tasks.map((x) => (x.id === id ? updated : x))
              : [updated, ...tasks],
        },
        (remove ? "Removed " : id ? "Updated " : "Created ") + t.title,
      );
    } else {
      const query = id
        ? (remove ? db.from("tasks").delete() : db.from("tasks").update(fields))
            .eq("id", id)
            .eq("team", team)
            .eq("rev", rev)
        : db.from("tasks").insert({ ...fields, team });
      const { error, data } = await query.select("id");
      if (error) throw error;
      await refresh();
      if (!data.length)
        throw Error(
          "Task changed elsewhere. Reopen it to see the latest version.",
        );
    }
    open("");
  }
  function task(t?: Task, i = 0) {
    edit(
      t || {
        id: "",
        num: 0,
        rev: 1,
        title: "",
        detail: "",
        priority: "Medium",
        stage: i,
        tag: "Product",
        due: null,
        cycle: view === 1 ? null : cid,
        person: view === 2 ? me : null,
      },
    );
    popup(t ? "Task details" : "New task");
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    act(async () => {
      if (modal === "Sign in") {
        const creds = { email: f.email.trim(), password: f.password };
        const { data, error } = signup
          ? await db.auth.signUp(creds)
          : await db.auth.signInWithPassword(creds);
        if (error) throw error;
        if (!data.session) {
          register(false);
          warn("Confirm your email, then return here to sign in.");
          return;
        }
        switching("");
        return;
      }
      if (modal === "Workspace") {
        const { data, error } = await db.rpc("new_team", {
          label: f.name.trim(),
        });
        if (error) throw error;
        setTeams([...teams, { id: data, name: f.name }]);
        switching(data);
        return;
      }
      if (modal === "New sprint") {
        if (f.starts > f.ends)
          throw Error("Choose an end date on or after the start date.");
        const s = { name: f.name.trim(), starts: f.starts, ends: f.ends };
        if (!s.name) throw Error("Enter a sprint name.");
        if (local) {
          const id = crypto.randomUUID();
          persist(
            { ...board, cycles: [{ id, ...s }, ...cycles] },
            "Started " + s.name,
          );
          pick(id);
        } else {
          const { data, error } = await db
            .from("cycles")
            .insert({ ...s, team })
            .select()
            .single();
          if (error) throw error;
          await refresh();
          pick(data.id);
        }
        nav(0);
        return;
      }
      if (modal === "Add teammate" || modal === "Notifications") {
        const { error } =
          modal === "Notifications"
            ? await db.rpc("set_hook", { t: team, url: f.url.trim() })
            : await db.rpc("add_member", {
                t: team,
                email_address: f.email,
                level_name: f.access,
              });
        if (error) throw error;
        await refresh();
        open("");
        return;
      }
      if (!f.title.trim()) throw Error("Enter a task title.");
      await save({
        ...draft!,
        title: f.title.trim(),
        detail: f.detail,
        stage: +f.stage,
        priority: f.priority,
        person: f.person || null,
        cycle: f.cycle || null,
        due: f.due || null,
        tag: f.tag,
      });
    });
  }
  function avatar(id: string | null) {
    const p = people.find((x) => x.uid === id),
      i = people.findIndex((x) => x.uid === id);
    return (
      <span
        className="avatar"
        title={p?.name || "Unassigned"}
        style={{
          background: ["#ccebe0", "#ffdbbc", "#cedefa", "#eddbfc", "#f7d3dc"][
            i % 5
          ],
        }}
      >
        {p ? (
          p.name
            .split(/[ ._-]/)
            .map((x) => x[0])
            .join("")
            .slice(0, 2)
            .toUpperCase()
        ) : (
          <UserRound size={14} />
        )}
      </span>
    );
  }
  function card(t: Task) {
    const Icon = [ArrowUp, Minus, ArrowDown][priorities.indexOf(t.priority)];
    return (
      <button
        key={t.id}
        className={"card " + (list ? "row" : "")}
        draggable={!!write}
        onDragStart={() => (drag.current = t)}
        onDragEnd={() => (drag.current = null)}
        onClick={() => task(t)}
      >
        <div className="line">
          <span className={"tag t" + tags.indexOf(t.tag)}>{t.tag}</span>
          <Ellipsis size={17} />
        </div>
        <strong>{t.title}</strong>
        <div className="meta">
          <span>SL-{t.num}</span>
          <span className={t.priority}>
            <Icon size={13} />
            {t.priority}
          </span>
        </div>
        <footer>
          {avatar(t.person)}
          {list && (
            <span style={{ color: colors[t.stage] }}>{stages[t.stage]}</span>
          )}
          {t.due && (
            <span className={t.stage !== 3 && t.due < date() ? "High" : ""}>
              <CalendarDays size={13} />
              {fmt(t.due)}
            </span>
          )}
        </footer>
      </button>
    );
  }
  const teamButton = (
    <button
      className="primary"
      onClick={() => popup(local ? "Sign in" : "Add teammate")}
    >
      <Plus />
      Add teammate
    </button>
  );
  const sprintSelect = (
    <label className="switch">
      <Flag size={15} />
      {sprint?.name || "Select sprint"}
      <ChevronDown size={14} />
      <select
        aria-label="Select sprint"
        value={cid || ""}
        onChange={(e) => pick(e.target.value)}
      >
        {cycles.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="shell">
      {menu && <div className="veil" onClick={() => show(false)} />}
      <aside className={menu ? "shown" : ""}>
        <div className="brand">
          <i>
            <Layers size={22} />
          </i>
          Sprintlane
        </div>
        <button
          className="org"
          onClick={() => popup(local ? "Sign in" : "Workspace")}
        >
          <span className="tile">
            <FolderKanban size={18} />
          </span>
          <b>{name}</b>
          <ChevronsUpDown size={15} />
        </button>
        <small>Workspace</small>
        {views.map((v, i) => {
          const I = icons[i];
          return (
            <button
              key={i}
              className={"nav " + (view === i ? "selected" : "")}
              onClick={() => nav(i)}
            >
              <I />
              {v}
              {i === 1 && <em>{tasks.filter((t) => !t.cycle).length}</em>}
            </button>
          );
        })}
        <small>
          Sprints{" "}
          {write && (
            <button aria-label="New sprint" onClick={() => popup("New sprint")}>
              <Plus />
            </button>
          )}
        </small>
        <div className="cycles">
          {cycles.map((s) => (
            <button
              className="nav"
              key={s.id}
              onClick={() => {
                pick(s.id);
                nav(0);
              }}
            >
              <span className={"dot " + (cid === s.id ? "green" : "")} />
              {s.name}
            </button>
          ))}
        </div>
        <div className="bottom">
          {local ? (
            <>
              <b>Demo workspace</b>
              <p>
                Changes stay in this browser. Sign in to work with your team.
              </p>
              <button className="outline" onClick={() => popup("Sign in")}>
                <LogIn />
                Sign in
              </button>
            </>
          ) : (
            <>
              <div className="flex gap-2 items-center">
                {avatar(me)}
                {role}
              </div>
              <button
                className="nav"
                onClick={() =>
                  act(async () => {
                    await db.auth.signOut({ scope: "local" });
                    switching("");
                    setTeams([]);
                  })
                }
              >
                <LogOut />
                Sign out
              </button>
            </>
          )}
        </div>
      </aside>
      <main>
        <header>
          <button
            className="mobile"
            aria-label="Menu"
            onClick={() => show(true)}
          >
            <Menu />
          </button>
          <span className="crumb">
            <PanelLeft />
            {name}
            <ChevronRight size={14} />
          </span>
          {views[view]}
          <div className="grow" />
          <button title="Activity" onClick={() => nav(5)}>
            <Bell />
          </button>
          <button
            title="Account"
            onClick={() => popup(local ? "Sign in" : "Workspace")}
          >
            {avatar(me)}
          </button>
        </header>
        <section>
          <div className="line heading">
            <h1>{views[view]}</h1>
            <div className="grow" />
            {view <= 2 && write && (
              <button className="primary" onClick={() => task()}>
                <Plus />
                New task
              </button>
            )}
            {view === 4 && (owner || local) && teamButton}
          </div>
          {err && !modal && <p role="alert">{err}</p>}
          {!local && !team && (
            <button className="primary" onClick={() => popup("Workspace")}>
              Create workspace
            </button>
          )}
          {(view === 0 || view === 3) && sprint && (
            <div className="hero">
              <Scenery />
              <div className="relative">
                <div className="flex items-center gap-3">
                  {sprintSelect}
                  <span className="dates">
                    {fmt(sprint.starts)} – {fmt(sprint.ends)}
                  </span>
                </div>
                <div className="progress">
                  <div className="line">
                    <b>
                      {done} of {pool.length} tasks completed
                    </b>
                    <b>{pct}%</b>
                  </div>
                  <div className="track">
                    <div style={{ width: pct + "%" }} />
                  </div>
                </div>
              </div>
            </div>
          )}
          {view <= 2 && (
            <>
              <div className="toolbar">
                <div className="modes">
                  <button
                    className={!list ? "on" : ""}
                    onClick={() => toggle(false)}
                  >
                    <Columns3 />
                    Board
                  </button>
                  <button
                    className={list ? "on" : ""}
                    onClick={() => toggle(true)}
                  >
                    <List />
                    List
                  </button>
                </div>
                <div className="grow" />
                <div className="faces">
                  {people.slice(0, 5).map((p) => (
                    <button
                      key={p.uid}
                      className={member === p.uid ? "picked" : ""}
                      onClick={() => who(member === p.uid ? "" : p.uid)}
                    >
                      {avatar(p.uid)}
                    </button>
                  ))}
                  <button title="Team" onClick={() => nav(4)}>
                    <Plus size={14} />
                  </button>
                </div>
                <label className="search">
                  <Search />
                  <input
                    placeholder="Search tasks"
                    value={q}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <button
                  className={"outline " + (filter || member ? "active" : "")}
                  onClick={() => popup("Filters")}
                >
                  <SlidersHorizontal />
                  Filter
                </button>
              </div>
              {(q || member || filter) && (
                <button className="mb-3" onClick={reset}>
                  {visible.length} results · Clear filters <X size={14} />
                </button>
              )}
              {list ? (
                <div className="rows">
                  {visible.map(card)}
                  {!visible.length && <p>No matching tasks</p>}
                </div>
              ) : (
                <div className="lanes">
                  {stages.map((s, i) => {
                    const items = visible.filter((t) => t.stage === i),
                      Dot = dots[i];
                    return (
                      <article
                        key={s}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const t = drag.current;
                          if (t && t.stage !== i)
                            act(() => save({ ...t, stage: i }));
                        }}
                      >
                        <div className="lane">
                          <Dot color={colors[i]} />
                          {s}
                          <em>{items.length}</em>
                          <div className="grow" />
                          {write && (
                            <button
                              aria-label={"Add to " + s}
                              onClick={() => task(undefined, i)}
                            >
                              <Plus />
                            </button>
                          )}
                        </div>
                        {items.map(card)}
                        {write && (
                          <button
                            className="add"
                            onClick={() => task(undefined, i)}
                          >
                            <Plus />
                            Add task
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
          {view === 3 && (
            <div className="grid gap-5 md:grid-cols-2">
              {["Status", "Assignee", "Priority", "Category"].map(
                (title, i) => (
                  <div className="panel" key={title}>
                    <h2>{title}</h2>
                    {[
                      stages,
                      [...people.map((p) => p.name), "Unassigned"],
                      priorities,
                      tags,
                    ][i].map((label, j) => {
                      const count = pool.filter(
                        (t) =>
                          [
                            t.stage === j,
                            t.person === (people[j]?.uid || null),
                            t.priority === label,
                            t.tag === label,
                          ][i],
                      ).length;
                      return (
                        <div className="my-4" key={j}>
                          <div className="line">
                            {label}
                            <b>{count}</b>
                          </div>
                          <div className="track">
                            <div
                              style={{
                                background: colors[j % 4],
                                width: (100 * count) / (pool.length || 1) + "%",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ),
              )}
            </div>
          )}
          {view === 4 && (
            <div className="panel">
              {people.map((p) => (
                <div className="person" key={p.uid}>
                  {avatar(p.uid)}
                  {p.name}
                  <div className="grow" />
                  {owner && !local && p.uid !== me ? (
                    <>
                      <select
                        aria-label={"Role for " + p.name}
                        value={p.access}
                        onChange={(e) =>
                          act(async () => {
                            const { error } = await db
                              .from("people")
                              .update({ access: e.target.value })
                              .eq("team", team)
                              .eq("uid", p.uid);
                            if (error) throw error;
                            await refresh();
                          })
                        }
                      >
                        <option>Editor</option>
                        <option>Viewer</option>
                      </select>
                      <button
                        title="Remove member"
                        onClick={() => {
                          if (confirm("Remove this member?"))
                            act(async () => {
                              const { error } = await db
                                .from("people")
                                .delete()
                                .eq("team", team)
                                .eq("uid", p.uid);
                              if (error) throw error;
                              await refresh();
                            });
                        }}
                      >
                        <Trash2 />
                      </button>
                    </>
                  ) : (
                    p.access
                  )}
                </div>
              ))}
              {owner && !local && (
                <button
                  className="outline mt-4"
                  onClick={() => popup("Notifications")}
                >
                  <Settings2 />
                  Notifications
                </button>
              )}
            </div>
          )}
          {view === 5 && (
            <div className="panel">
              {!events.length && <p>Task changes will appear here.</p>}
              {events.map((e, i) => (
                <div key={i} className="person">
                  {e.body}
                  <div className="grow" />
                  <time>{new Date(e.at).toLocaleString()}</time>
                </div>
              ))}
            </div>
          )}
          <div className="status">
            <span className={"dot " + (live ? "green" : "")} />
            {local
              ? "Local demo"
              : live
                ? "Realtime connected"
                : "Refreshing periodically"}
          </div>
        </section>
      </main>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) open("");
          }}
        >
          <form role="dialog" aria-modal="true" onSubmit={submit}>
            <div className="line">
              <h2>
                {modal === "Sign in" && signup ? "Create account" : modal}
              </h2>
              <button type="button" aria-label="Close" onClick={() => open("")}>
                <X />
              </button>
            </div>
            {modal === "Filters" ? (
              <>
                <label>
                  Priority
                  <select value={filter} onChange={(e) => by(e.target.value)}>
                    <option value="">All priorities</option>
                    {priorities.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Assignee
                  <select value={member} onChange={(e) => who(e.target.value)}>
                    <option value="">Everyone</option>
                    {people.map((p) => (
                      <option key={p.uid} value={p.uid}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="primary"
                  onClick={() => open("")}
                >
                  Show {visible.length} tasks
                </button>
              </>
            ) : (
              <>
                {modal === "Sign in" ? (
                  <>
                    <p>
                      Use a shared workspace to collaborate in real time. Demo
                      tasks stay on this device.
                    </p>
                    <label>
                      Email
                      <input
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                      />
                    </label>
                    <label>
                      Password
                      <input
                        name="password"
                        minLength={8}
                        type="password"
                        autoComplete={
                          signup ? "new-password" : "current-password"
                        }
                        required
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        register(!signup);
                        warn("");
                      }}
                    >
                      {signup
                        ? "Already registered? Sign in"
                        : "New here? Create account"}
                    </button>
                  </>
                ) : modal === "Workspace" ? (
                  <>
                    {teams.map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        className="outline"
                        onClick={() => switching(t.id)}
                      >
                        {t.name}
                      </button>
                    ))}
                    <label>
                      New workspace name
                      <input name="name" required maxLength={70} />
                    </label>
                  </>
                ) : modal === "Add teammate" ? (
                  <>
                    <p>
                      Enter the email of a teammate with a confirmed Sprintlane
                      account. Editors can manage tasks and create sprints.
                      Viewers have read-only access.
                    </p>
                    <label>
                      Email
                      <input name="email" type="email" required />
                    </label>
                    <label>
                      Role
                      <select name="access">
                        <option>Viewer</option>
                        <option>Editor</option>
                      </select>
                    </label>
                  </>
                ) : modal === "Notifications" ? (
                  <>
                    <p>
                      Send task updates to a Slack channel. Save an empty field
                      to disconnect. Email alerts require server-side Resend
                      configuration.
                    </p>
                    <label>
                      Slack incoming webhook
                      <input name="url" type="password" autoComplete="off" />
                    </label>
                  </>
                ) : modal === "New sprint" ? (
                  <>
                    <label>
                      Sprint name
                      <input name="name" required maxLength={80} />
                    </label>
                    <label>
                      Starts
                      <input
                        required
                        type="date"
                        name="starts"
                        defaultValue={date()}
                      />
                    </label>
                    <label>
                      Ends
                      <input
                        required
                        type="date"
                        name="ends"
                        defaultValue={date(13)}
                      />
                    </label>
                  </>
                ) : (
                  draft && (
                    <fieldset disabled={!write}>
                      <label>
                        Title
                        <input
                          autoFocus
                          name="title"
                          required
                          maxLength={140}
                          defaultValue={draft.title}
                        />
                      </label>
                      <label>
                        Description
                        <textarea
                          name="detail"
                          maxLength={4000}
                          defaultValue={draft.detail}
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <label>
                          Status
                          <select name="stage" defaultValue={draft.stage}>
                            {stages.map((x, i) => (
                              <option key={x} value={i}>
                                {x}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Sprint
                          <select name="cycle" defaultValue={draft.cycle || ""}>
                            <option value="">Backlog</option>
                            {cycles.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Assignee
                          <select
                            name="person"
                            defaultValue={draft.person || ""}
                          >
                            <option value="">Unassigned</option>
                            {people.map((p) => (
                              <option key={p.uid} value={p.uid}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Due date
                          <input
                            name="due"
                            type="date"
                            defaultValue={draft.due || ""}
                          />
                        </label>
                        <label>
                          Priority
                          <select name="priority" defaultValue={draft.priority}>
                            {priorities.map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Category
                          <select name="tag" defaultValue={draft.tag}>
                            {tags.map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </fieldset>
                  )
                )}
                {err && <p role="alert">{err}</p>}
                <div className="line">
                  {modal === "Task details" && write && draft && (
                    <button
                      type="button"
                      className="High"
                      onClick={() => {
                        if (confirm("Delete this task?"))
                          act(() => save(draft, true));
                      }}
                    >
                      <Trash2 />
                      Delete
                    </button>
                  )}
                  <div className="grow" />
                  {(modal !== "Task details" || write) && (
                    <button className="primary" disabled={busy}>
                      {busy
                        ? "Saving…"
                        : modal === "Sign in"
                          ? signup
                            ? "Create account"
                            : "Sign in"
                          : modal === "Workspace"
                            ? "Create workspace"
                            : modal === "New sprint"
                              ? "Create sprint"
                              : modal === "New task"
                                ? "Create task"
                                : "Save changes"}
                    </button>
                  )}
                </div>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
