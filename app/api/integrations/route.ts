import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const reply = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, status: number) => reply({ error }, status);
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

// Browser requests never carry a webhook, a provider key or a recipient.
export async function POST(req: Request) {
  try {
    const {
      NEXT_PUBLIC_SITE_URL: origin,
      NEXT_PUBLIC_SUPABASE_URL: url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
      RESEND_API_KEY: api,
      RESEND_FROM_EMAIL: from,
      RESEND_TEST_EMAIL: owner,
      SLACK_WEBHOOK_URL: hook,
    } = process.env;
    if (!origin || !url || !key || !owner)
      return fail("Server configuration incomplete", 503);
    if (
      req.headers.get("origin") !== origin ||
      !req.headers.get("content-type")?.startsWith("application/json")
    )
      return fail("Invalid request origin", 403);
    const valid =
      !!hook &&
      /^https:\/\/hooks\.slack\.com\/services\/[\w-]+\/[\w-]+\/[\w-]+$/.test(
        hook,
      );
    // A private SQL job can request a fixed pre-workspace test. Never return the hook.
    const challenge = req.headers.get("x-sprintlane-check");
    if (challenge) {
      if (!/^[a-f0-9]{64}$/.test(challenge)) return fail("Invalid check", 403);
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: ref, error } = await client.rpc("consume_slack_check", {
        challenge,
      });
      if (error || !ref || !uuid.test(ref))
        return fail("Check unavailable", 403);
      if (!valid || !hook) return fail("Slack is not configured", 409);
      const response = await fetch(hook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text:
            "SprintLane connection test · " +
            ref.slice(0, 8) +
            " · No task data included.",
          unfurl_links: false,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok || (await response.text()).trim() !== "ok")
        return fail("Check channel before retrying", 502);
      return reply({ accepted: true, reference: ref.slice(0, 8) }, 202);
    }
    const auth = req.headers.get("authorization");
    if (!auth?.startsWith("Bearer ")) return fail("Sign in first", 401);
    const body = await req.json().catch(() => null);
    if (
      !body ||
      !uuid.test(body.team) ||
      !["status", "connect", "lookup"].includes(body.action)
    )
      return fail("Invalid operation", 400);
    const db = createClient(url, key, {
      global: { headers: { Authorization: auth } },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    const {
      data: { user },
      error,
    } = await db.auth.getUser(auth.slice(7));
    if (
      error ||
      !user?.email_confirmed_at ||
      user.email?.toLowerCase() !== owner.trim().toLowerCase()
    )
      return fail("Verified integration owner required", 403);
    const { data: state, error: denied } = await db.rpc("delivery_settings", {
      t: body.team,
    });
    if (denied || !state?.operator)
      return fail("Workspace owner required", 403);
    if (body.action === "status")
      return reply({
        hook: valid,
        lookup: !!api,
        from: !!from,
        modeMatches:
          !!from &&
          from.trim().toLowerCase().includes("@resend.dev") === state.sandbox,
      });
    if (body.action === "connect") {
      if (!valid)
        return fail(
          "Set SLACK_WEBHOOK_URL in Vercel Production and redeploy.",
          409,
        );
      if (state.webhook)
        return fail("Disconnect the current channel before replacing it.", 409);
      const r = await db.rpc("set_hook", { t: body.team, url: hook });
      if (r.error) return fail("Slack connection could not be saved", 400);
      return reply({ saved: true });
    }
    const record = state.logs.find((x: { id: string }) => x.id === body.id);
    if (
      !api ||
      !record ||
      record.channel !== "email" ||
      !uuid.test(record.provider_ref)
    )
      return fail("No provider lookup available", 409);
    const res = await fetch(
      "https://api.resend.com/emails/" + record.provider_ref,
      {
        headers: { Authorization: "Bearer " + api },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok)
      return fail(
        "Resend lookup unavailable. Check key permissions or provider logs.",
        502,
      );
    const { last_event } = await res.json();
    const events = [
      "sent",
      "delivered",
      "delivery_delayed",
      "bounced",
      "complained",
      "failed",
      "opened",
      "clicked",
      "scheduled",
      "suppressed",
      "queued",
      "canceled",
    ];
    return reply({
      event: events.includes(last_event) ? last_event : "unknown",
    });
  } catch {
    return fail(
      "Integration unavailable. Check delivery history before retrying.",
      503,
    );
  }
}
