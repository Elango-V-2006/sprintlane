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
import {
  Trends,
  Files,
  ProjectBar,
  ProjectStats,
  type Project,
} from "./project";
import { Notifications, Discussion, Inbox as Invites, Metrics } from "./tools";
import { Landing } from "./landing";
import { Moon, Sun } from "lucide-react";
import { Scenery } from "./scenery";
const origin = process.env.NEXT_PUBLIC_SITE_URL;
if (origin && !/^https:\/\/[a-zA-Z0-9.-]+$/.test(origin))
  throw Error("Invalid site origin");
if (
  !process.env.NEXT_PUBLIC_SUPABASE_URL ||
  !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
)
  throw Error("Missing Supabase public configuration");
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
  const [explore, preview] = state(false),
    [dark, theme] = state(false),
    [sort, order] = state("Newest"),
    [names, find] = state(""),
    [page, turn] = state(0),
    [calendar, cal] = state(false),
    [tick, setTick] = state(0);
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
  const [projects, setProjects] = state<Project[]>([]),
    [project, selectProject] = state(""),
    [all, globalSearch] = state(false),
    [cancelled, archive] = state(false);
  const local = !uid,
    me = local ? "0" : uid,
    { cycles, people, tasks, events } = board;
  const sprint = cycles.find((s) => s.id === cycle) || cycles[0],
    cid = sprint?.id || null,
    role = people.find((p) => p.uid === me)?.access,
    owner = role === "Owner",
    manage = owner || role === "Admin",
    plan = manage || role === "Editor" || role === "Project Manager",
    write = plan || role === "Developer";
  const name = local
    ? "Orbit Studio"
    : teams.find((t) => t.id === team)?.name || "My workspace";
  const scoped = tasks.filter(
    (t) => (!project || view === 3 || project === t.project) && !t.cancelled,
  );
  const pool = scoped.filter((t) =>
    view === 1 ? !t.cycle : view === 2 ? t.person === me : t.cycle === cid,
  );
  const visible = (
    cancelled
      ? tasks.filter((t) => t.cancelled)
      : all
        ? tasks.filter((t) => !t.cancelled)
        : pool
  ).filter(
    (t) =>
      (!filter || t.priority === filter) &&
      (!member || t.person === member) &&
      (
        t.title +
        " SL-" +
        t.num +
        " " +
        t.tag +
        " " +
        t.detail +
        " " +
        (projects.find((p) => p.id === t.project)?.name || "")
      )
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  if (sort === "Due date")
    visible.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  if (sort === "Priority")
    visible.sort(
      (a, b) =>
        ["Critical", "High", "Medium", "Low"].indexOf(a.priority) -
        ["Critical", "High", "Medium", "Low"].indexOf(b.priority),
    );
  const done = pool.filter((t) => t.stage === 3).length,
    pct = pool.length ? Math.round((done * 100) / pool.length) : 0;
  function reset() {
    globalSearch(false);
    archive(false);
    turn(0);
    cal(false);
    find("");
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
    setProjects([]);
    selectProject("");
    choose(id);
    pick("");
    set(empty);
    nav(0);
  }
  useEffect(() => {
    theme(localStorage.getItem("theme") === "night");
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") {
        user(s?.user.id || "");
        wait(false);
        popup("Reset password");
        return;
      }
      if (event === "SIGNED_OUT") {
        switching("");
        setTeams([]);
        preview(false);
      }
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
      if (
        e.key === "/" &&
        !(
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement
        )
      ) {
        const el = document.querySelector<HTMLInputElement>(".search input");
        if (el) {
          e.preventDefault();
          el.focus();
        }
      }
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
    let active = true,
      initialized = false;
    async function loadTeams() {
      const { data, error } = await db.from("teams").select("*").order("name");
      if (!active) return;
      if (error) return warn(error.message);
      setTeams(data);
      if (
        !data.some((t) => t.id === team) &&
        (data.length || team || !initialized)
      ) {
        initialized = true;
        switching(data[0]?.id || "");
        if (!data.length)
          open((m) => (m === "Reset password" ? m : "Workspace"));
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
    const [c, p, t, e, pr] = await Promise.all([
      db
        .from("cycles")
        .select("*")
        .eq("team", team)
        .order("starts", { ascending: false }),
      db.from("people").select("*").eq("team", team),
      db
        .from("tasks")
        .select(
          "id,num,title,detail,stage,tag,priority,due,person,cycle,rev,created,updated,reporter,starts,hours,project,parent,blocker,cancelled",
        )
        .eq("team", team)
        .order("num", { ascending: false }),
      db
        .from("events")
        .select("*")
        .eq("team", team)
        .order("id", { ascending: false })
        .limit(60),
      db.from("projects").select("id,name").eq("team", team).order("name"),
    ]);
    if (n !== ticket.current) return;
    const failure = c.error || p.error || t.error || e.error || pr.error;
    if (failure) return warn(failure.message);
    setProjects(pr.data!);
    set({ cycles: c.data!, people: p.data!, tasks: t.data!, events: e.data! });
  }
  useEffect(() => {
    if (!uid || !team) return;
    refresh();
    const beat = () => {
      setTick(Date.now());
      if (!document.hidden)
        void db.rpc("heartbeat", { t: team }).then(() => {});
    };
    beat();
    const pulse = setInterval(beat, 30000);
    const ch = db
      .channel("board-" + team)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "projects",
          filter: "team=eq." + team,
        },
        refresh,
      )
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
      clearInterval(pulse);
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
    const { id, num, rev, created, updated, reporter, ...fields } = t;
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
      if (id)
        set((b) => ({
          ...b,
          tasks: remove
            ? b.tasks.filter((x) => x.id !== id)
            : b.tasks.map((x) => (x.id === id ? t : x)),
        }));
      const query = id
        ? (remove ? db.from("tasks").delete() : db.from("tasks").update(fields))
            .eq("id", id)
            .eq("team", team)
            .eq("rev", rev)
        : db.from("tasks").insert({ ...fields, team });
      const { error, data } = await query.select("id");
      if (error) {
        set(board);
        await refresh();
        throw error;
      }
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
      if (modal === "New project") {
        const { data, error } = await db
          .from("projects")
          .insert({ team, name: f.name.trim() })
          .select()
          .single();
        if (error) throw error;
        selectProject(data.id);
        await refresh();
        nav(0);
        return;
      }
      if (modal === "Notifications") return;
      if (modal === "Forgot password") {
        const r = await db.auth.resetPasswordForEmail(f.email.trim(), {
          redirectTo: (origin || location.origin) + "/",
        });
        if (r.error) throw r.error;
        warn(
          "If the account is eligible, check its inbox for the recovery link.",
        );
        return;
      }
      if (modal === "Reset password") {
        const r = await db.auth.updateUser({ password: f.password });
        if (r.error) throw r.error;
        open("");
        return;
      }
      if (modal === "Profile") {
        const r = await db.rpc("my_name", { t: team, label: f.name });
        if (r.error) throw r.error;
        if (manage && f.org !== name) {
          const x = await db
            .from("teams")
            .update({ name: f.org })
            .eq("id", team);
          if (x.error) throw x.error;
          setTeams(
            teams.map((t) => (t.id === team ? { ...t, name: f.org } : t)),
          );
        }
        await refresh();
        open("");
        return;
      }
      if (modal === "Sign in") {
        const creds = { email: f.email.trim(), password: f.password };
        const { data, error } = signup
          ? await db.auth.signUp({
              ...creds,
              options: { emailRedirectTo: (origin || location.origin) + "/" },
            })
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
      if (modal === "New sprint" || modal === "Edit sprint") {
        if (f.starts > f.ends)
          throw Error("Choose an end date on or after the start date.");
        const s = {
          name: f.name.trim(),
          starts: f.starts,
          ends: f.ends,
          phase: f.phase,
          goal: f.goal,
          retro: f.retro,
        };
        if (!s.name) throw Error("Enter a sprint name.");
        if (modal === "Edit sprint") {
          if (local)
            persist(
              {
                ...board,
                cycles: cycles.map((c) => (c.id === cid ? { ...c, ...s } : c)),
              },
              "Updated " + s.name,
            );
          else {
            const r = await db
              .from("cycles")
              .update(s)
              .eq("id", cid)
              .eq("team", team)
              .select()
              .single();
            if (r.error) throw r.error;
            await refresh();
          }
          open("");
          return;
        }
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
            .insert({
              name: s.name,
              starts: s.starts,
              ends: s.ends,
              goal: s.goal,
              phase: s.phase,
              team,
            })
            .select()
            .single();
          if (error) throw error;
          await refresh();
          pick(data.id);
        }
        nav(0);
        return;
      }
      if (modal === "Add teammate") {
        const { error } = await db.rpc("invite", {
          t: team,
          address: f.email,
          permission: f.access,
        });
        if (error) throw error;
        popup("Invitation created");
        return;
      }
      if (!f.title.trim()) throw Error("Enter a task title.");
      await save({
        ...draft!,
        title: f.title.trim(),
        detail: f.detail,
        stage: f.stage === "cancelled" ? draft!.stage : +f.stage,
        cancelled: f.stage === "cancelled",
        project: f.project || null,
        parent: f.parent || null,
        blocker: f.blocker || null,
        priority: f.priority,
        person: f.person || null,
        cycle: f.cycle || null,
        due: f.due || null,
        tag: f.tag,
        starts: f.starts || null,
        hours: f.hours ? Number(f.hours) : null,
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
    const Icon = [ArrowUp, Minus, ArrowDown, ArrowUp][
      priorities.indexOf(t.priority)
    ];
    return (
      <button
        key={t.id}
        className={"card " + (list ? "row" : "")}
        draggable={!!write && !all && !cancelled}
        onDragStart={() => (drag.current = t)}
        onDragEnd={() => (drag.current = null)}
        onClick={() => task(t)}
      >
        <div className="line">
          <span className={"tag t" + tags.indexOf(t.tag)}>{t.tag}</span>
          <Ellipsis size={17} />
        </div>
        <strong>{t.title}</strong>
        {t.cancelled && <p>Cancelled</p>}
        {t.parent && (
          <p>Subtask of SL-{tasks.find((x) => x.id === t.parent)?.num}</p>
        )}
        {t.blocker &&
          tasks.some(
            (x) => x.id === t.blocker && !x.cancelled && x.stage !== 3,
          ) && <p className="High">Blocked</p>}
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
    <div className={dark ? "shell night" : "shell"}>
      {loading ? (
        <div className="skeleton" role="status">
          Opening SprintLane…
        </div>
      ) : local && !explore ? (
        <Landing
          sign={(create) => {
            register(create);
            popup("Sign in");
          }}
          demo={() => preview(true)}
          dark={dark}
          theme={() => {
            theme(!dark);
            localStorage.setItem("theme", dark ? "day" : "night");
          }}
        />
      ) : (
        <>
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
              {plan && (
                <button
                  aria-label="New sprint"
                  onClick={() => popup("New sprint")}
                >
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
                    Changes stay in this browser. Sign in to work with your
                    team.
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
                aria-label="Switch theme"
                onClick={() => {
                  theme(!dark);
                  localStorage.setItem("theme", dark ? "day" : "night");
                }}
              >
                {dark ? <Sun /> : <Moon />}
              </button>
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
                {view === 4 && (manage || local) && teamButton}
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
                      {plan && (
                        <button
                          className="editSprint"
                          title="Edit sprint"
                          onClick={() => popup("Edit sprint")}
                        >
                          <Settings2 />
                        </button>
                      )}
                      <span className="dates">
                        {fmt(sprint.starts)} – {fmt(sprint.ends)}
                      </span>
                    </div>
                    <div className="progress">
                      <div>
                        {sprint.phase} {sprint.goal?.slice(0, 55)}
                      </div>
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
              {view === 3 && (
                <>
                  {!local && cid && (
                    <Trends
                      key={cid}
                      db={db}
                      team={team}
                      sprint={cid}
                      event={events[0]?.at}
                    />
                  )}
                  {!local && <ProjectStats tasks={tasks} projects={projects} />}
                  <Metrics
                    tasks={tasks.filter((t) => !t.cancelled)}
                    cycles={cycles}
                  />
                </>
              )}
              {view <= 2 && (
                <>
                  {!local && team && (
                    <ProjectBar
                      storage={uid + team}
                      projects={projects}
                      selected={project}
                      select={(v) => {
                        selectProject(v);
                        reset();
                      }}
                      create={plan ? () => popup("New project") : undefined}
                    />
                  )}
                  <div className="toolbar">
                    <select
                      aria-label="Sort"
                      value={sort}
                      onChange={(e) => order(e.target.value)}
                    >
                      <option>Newest</option>
                      <option>Due date</option>
                      <option>Priority</option>
                    </select>
                    <button
                      aria-label="Calendar"
                      onClick={() => cal(!calendar)}
                    >
                      <CalendarDays />
                    </button>
                    <div className="modes">
                      <button
                        className={!list ? "on" : ""}
                        onClick={() => (cal(false), toggle(false))}
                      >
                        <Columns3 />
                        Board
                      </button>
                      <button
                        className={list ? "on" : ""}
                        onClick={() => (cal(false), toggle(true))}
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
                        onChange={(e) => (turn(0), search(e.target.value))}
                      />
                    </label>
                    <button
                      className={
                        "outline " + (filter || member ? "active" : "")
                      }
                      onClick={() => popup("Filters")}
                    >
                      <SlidersHorizontal />
                      Filter
                    </button>
                  </div>
                  {(q || member || filter || all || cancelled) && (
                    <button className="mb-3" onClick={reset}>
                      {visible.length}{" "}
                      {all
                        ? "workspace results"
                        : cancelled
                          ? "cancelled tasks"
                          : "results"}{" "}
                      · Clear filters <X size={14} />
                    </button>
                  )}
                  {calendar ? (
                    <div className="panel">
                      {!visible.length && <p>No scheduled tasks</p>}
                      {Array.from(
                        new Set(visible.map((t) => t.due || "Unscheduled")),
                      )
                        .sort()
                        .map((d) => (
                          <div key={d}>
                            <h2>{d}</h2>
                            {visible
                              .filter((t) => (t.due || "Unscheduled") === d)
                              .map(card)}
                          </div>
                        ))}
                    </div>
                  ) : list ? (
                    <div className="rows">
                      {visible.slice(page * 25, page * 25 + 25).map(card)}
                      {(page > 0 || visible.length > 25) && (
                        <div className="line">
                          <button
                            disabled={!page}
                            onClick={() => turn(page - 1)}
                          >
                            Previous
                          </button>
                          {page + 1}
                          <button
                            disabled={(page + 1) * 25 >= visible.length}
                            onClick={() => turn(page + 1)}
                          >
                            Next
                          </button>
                        </div>
                      )}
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
                                    width:
                                      (100 * count) / (pool.length || 1) + "%",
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
                  <div className="line">
                    <input
                      placeholder="Find a teammate"
                      value={names}
                      onChange={(e) => find(e.target.value)}
                    />
                    {!local && team && (
                      <button
                        className="outline"
                        onClick={() => popup("Profile")}
                      >
                        Profile
                      </button>
                    )}
                  </div>
                  {people
                    .filter((p) =>
                      p.name.toLowerCase().includes(names.toLowerCase()),
                    )
                    .map((p) => (
                      <div className="person" key={p.uid}>
                        {avatar(p.uid)}
                        <div>
                          {p.name}
                          {!local && (
                            <p>
                              {p.seen &&
                              tick - new Date(p.seen).getTime() < 75000
                                ? "Online"
                                : "Offline"}
                            </p>
                          )}
                        </div>
                        <div className="grow" />
                        {manage &&
                        !local &&
                        p.uid !== me &&
                        p.access !== "Owner" &&
                        (owner || p.access !== "Admin") ? (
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
                              {owner && <option>Admin</option>}
                              <option>Project Manager</option>
                              <option>Developer</option>
                              {p.access === "Editor" && <option>Editor</option>}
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
        </>
      )}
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
            {modal === "Notifications" ? (
              <Notifications db={db} team={team} />
            ) : modal === "Invitation created" ? (
              <p>
                The invitation is available in Workspaces for seven days.
                Delivery depends on email settings. Check Notifications for
                provider status.
              </p>
            ) : modal === "Filters" ? (
              <>
                <label>
                  Scope
                  <select
                    value={cancelled ? "cancelled" : all ? "all" : "here"}
                    onChange={(e) => {
                      archive(e.target.value === "cancelled");
                      globalSearch(e.target.value === "all");
                      turn(0);
                      if (e.target.value !== "here") toggle(true);
                    }}
                  >
                    <option value="here">Current view</option>
                    <option value="all">Entire workspace</option>
                    <option value="cancelled">Cancelled tasks</option>
                  </select>
                </label>
                <label>
                  Priority
                  <select
                    value={filter}
                    onChange={(e) => (turn(0), by(e.target.value))}
                  >
                    <option value="">All priorities</option>
                    {priorities.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Assignee
                  <select
                    value={member}
                    onChange={(e) => (turn(0), who(e.target.value))}
                  >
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
                {modal === "New project" ? (
                  <label>
                    Project name
                    <input name="name" required maxLength={80} />
                  </label>
                ) : modal === "Forgot password" ? (
                  <label>
                    Account email
                    <input required name="email" type="email" />
                  </label>
                ) : modal === "Reset password" ? (
                  <label>
                    New password
                    <input
                      required
                      minLength={8}
                      type="password"
                      name="password"
                      autoComplete="new-password"
                    />
                  </label>
                ) : modal === "Profile" ? (
                  <>
                    <label>
                      Your display name
                      <input
                        required
                        name="name"
                        maxLength={60}
                        defaultValue={people.find((p) => p.uid === me)?.name}
                      />
                    </label>
                    {manage && (
                      <label>
                        Workspace name
                        <input
                          name="org"
                          required
                          maxLength={70}
                          defaultValue={name}
                        />
                      </label>
                    )}
                  </>
                ) : modal === "Sign in" ? (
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
                    {!signup && (
                      <button
                        type="button"
                        onClick={() => popup("Forgot password")}
                      >
                        Forgot password?
                      </button>
                    )}
                  </>
                ) : modal === "Workspace" ? (
                  <>
                    <Invites db={db} onJoin={switching} />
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
                      Invitees can accept under Workspaces after verifying their
                      account. Email is optional and requires enabled Resend
                      alerts.
                    </p>
                    <label>
                      Email
                      <input name="email" type="email" required />
                    </label>
                    <label>
                      Role
                      <select name="access">
                        <option>Viewer</option>
                        {owner && <option>Admin</option>}
                        <option>Project Manager</option>
                        <option>Developer</option>
                      </select>
                    </label>
                  </>
                ) : modal === "New sprint" || modal === "Edit sprint" ? (
                  <>
                    <label>
                      Sprint name
                      <input
                        name="name"
                        defaultValue={
                          modal === "Edit sprint" ? sprint?.name : ""
                        }
                        required
                        maxLength={80}
                      />
                    </label>
                    <label>
                      Starts
                      <input
                        required
                        type="date"
                        name="starts"
                        defaultValue={
                          modal === "Edit sprint" ? sprint.starts : date()
                        }
                      />
                    </label>
                    <label>
                      Ends
                      <input
                        required
                        type="date"
                        name="ends"
                        defaultValue={
                          modal === "Edit sprint" ? sprint.ends : date(13)
                        }
                      />
                    </label>
                    <label>
                      Goal
                      <input
                        name="goal"
                        maxLength={500}
                        defaultValue={
                          modal === "Edit sprint" ? sprint.goal : ""
                        }
                      />
                    </label>
                    <label>
                      Phase
                      <select
                        name="phase"
                        defaultValue={
                          modal === "Edit sprint" ? sprint.phase : "Planned"
                        }
                      >
                        <option>Planned</option>
                        <option>Active</option>
                        <option>Completed</option>
                      </select>
                    </label>
                    {modal === "Edit sprint" && (
                      <label>
                        Retrospective
                        <textarea
                          name="retro"
                          maxLength={2000}
                          defaultValue={sprint.retro}
                        />
                      </label>
                    )}
                  </>
                ) : (
                  draft && (
                    <fieldset disabled={!write}>
                      {!draft.id && (
                        <label>
                          Start from a template
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              const form = e.target.form!;
                              const el = form.elements.namedItem(
                                "detail",
                              ) as HTMLTextAreaElement;
                              if (el.value && !confirm("Replace description?"))
                                return;
                              el.value =
                                e.target.value === "bug"
                                  ? "Steps to reproduce\n\nExpected result\n\nActual result"
                                  : e.target.value === "story"
                                    ? "As a … I want … so that …\n\nAcceptance criteria"
                                    : "";
                            }}
                          >
                            <option value="">Blank</option>
                            <option value="bug">Bug report</option>
                            <option value="story">User story</option>
                          </select>
                        </label>
                      )}
                      {!local && (
                        <label>
                          Project
                          <select
                            name="project"
                            defaultValue={
                              draft.id ? draft.project || "" : project
                            }
                          >
                            <option value="">No project</option>
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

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
                          <select
                            name="stage"
                            defaultValue={
                              draft.cancelled ? "cancelled" : draft.stage
                            }
                          >
                            <option value="cancelled">Cancelled</option>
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
                      <div className="grid grid-cols-2 gap-3">
                        <label>
                          Start date
                          <input
                            type="date"
                            name="starts"
                            defaultValue={draft.starts || ""}
                          />
                        </label>
                        <label>
                          Estimated hours
                          <input
                            name="hours"
                            type="number"
                            min={0}
                            max={10000}
                            step=".25"
                            defaultValue={draft.hours ?? ""}
                          />
                        </label>
                      </div>
                      {draft.created && (
                        <p>
                          Reported by{" "}
                          {people.find((p) => p.uid === draft.reporter)?.name ||
                            "Former member"}{" "}
                          · {new Date(draft.created).toLocaleDateString()}
                        </p>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        {(["parent", "blocker"] as const).map((key) => (
                          <label key={key}>
                            {key === "parent" ? "Parent task" : "Blocked by"}
                            <select name={key} defaultValue={draft[key] || ""}>
                              <option value="">None</option>
                              {tasks
                                .filter((t) => t.id !== draft.id)
                                .map((t) => (
                                  <option key={t.id} value={t.id}>
                                    SL-{t.num} · {t.title}
                                  </option>
                                ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )
                )}
                {modal === "Task details" && draft?.id && !local && (
                  <>
                    <Files db={db} team={team} task={draft.id} write={write} />
                    <details>
                      <summary>Recent task history</summary>
                      {events
                        .filter((e) => e.task === draft.id)
                        .map((e, i) => (
                          <p key={i}>
                            {new Date(e.at).toLocaleString()} · {e.body}
                          </p>
                        ))}
                    </details>
                    <Discussion
                      team={team}
                      db={db}
                      id={draft.id}
                      people={people}
                      write={write}
                    />
                  </>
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
                          : modal === "Forgot password"
                            ? "Send reset link"
                            : modal === "Add teammate"
                              ? "Create invitation"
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
