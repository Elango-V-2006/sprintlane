# Sprintlane

[**Open the live sprint board ↗**](https://sprintlane-elango.vercel.app)

Plan a sprint, assign work and see what is waiting for review. Built by **Elango** with Next.js, TypeScript, Tailwind CSS, Supabase and Vercel.

## Try it in a minute

1. Open the demo and drag **Design onboarding flow** to **Done**. On a phone, open the task and change its status.
2. Check the completion bar, then open **Analytics** for task counts by status, assignee, priority and category.
3. Create a sprint with the plus button beside **Sprints**. Open a backlog task and select the new sprint.

Demo edits stay in local storage. For shared work, register and confirm your email, sign in and create a workspace. Each teammate must first register and confirm their email. The workspace owner can then use **Team → Add teammate**.

## Permissions

| Capability | Owner | Editor | Viewer |
| --- | --- | --- | --- |
| Read board, activity and reports | Yes | Yes | Yes |
| Create sprints and manage tasks | Yes | Yes | — |
| Manage members and Slack integration | Yes | — | — |

## How updates work

The browser uses a Supabase publishable key and the signed-in user's session. PostgreSQL row-level policies check team membership. Composite foreign keys keep sprint and assignee references within each team. Updates include the task revision so a stale editor gets a conflict message.

A database trigger writes a team activity event for each task mutation. Realtime subscriptions to events, sprints and memberships refresh the board. A periodic refresh recovers missed changes. The dashboard computes counts from the selected sprint. The activity view shows the latest 60 changes. The current app targets small teams and reads one API page per table.

## Local setup

Use Node.js 24 and a fresh Supabase project. Run [the migration](supabase/migrations/001_board.sql) once in the SQL editor. Under Authentication → URL Configuration, set the Site URL to your deployment origin or http://localhost:3000 for local testing. Configure SMTP for public confirmation emails.

Create an untracked `.env.local` file with your own values.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

```sh
npm ci
npm run dev
```

Run `npm run build` for the production and TypeScript checks. Deploy as a Next.js app on Vercel with the same two environment variables. Keep service credentials out of client code.

## Notifications

Activity works without external services. For optional external delivery, use an authorized destination.

- **Slack** — An owner can enter a Slack incoming webhook under **Team → Notifications**. Clear the field and save to disconnect. Task titles, actor names and status go to that channel.
- **Email** — Store a Resend API key as `sprintlane_resend` and a verified sender address as `sprintlane_from` in Supabase Vault. This enables project-wide task emails to confirmed assignees when someone else changes their tasks. Use a separate SMTP configuration for Auth.
- Delivery uses asynchronous pg_net requests. Monitor provider logs for failures. No automatic retry is configured.

## Verification

Run [the transactional SQL test](supabase/test.sql) in a test project's SQL editor after migration. It checks tenant isolation, viewer restrictions, editor writes and revision changes, then rolls back. For end-to-end testing, open two signed-in browser profiles on the same sprint, move a task in one and check the other. Then edit the same card in both and verify that the second save prompts for a refresh.
