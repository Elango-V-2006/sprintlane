# SprintLane

[Open SprintLane](https://sprintlane-elango.vercel.app) · [Integration setup](#notification-setup) · [Verification](#verification)

A shared sprint workspace by **Elango V**. Plan a sprint, assign work, discuss decisions on the task, and review progress from one board.

![SprintLane landing page](docs/home.jpg)

## First steps

Choose **Try the board** for a browser-local sandbox, separate from shared data. The landing preview is illustrative. For real work, sign in with a confirmed email, create a workspace, and open Team. Team invitations expire after seven days. The recipient must sign in with the invited address, then select the workspace switcher and accept the invitation. In-app invitations work independently of email.

![Board in dark mode with sample data](docs/board.jpg)

## Explore the implementation

| Question | Code | Verification |
| --- | --- | --- |
| How does the board represent work? | [Task and sprint model](./app/model.ts) | [Model tests](./tests/model.test.mjs) |
| Where are workspace rules enforced? | [Database migrations](./supabase/migrations) | [Database checks](./supabase/test.sql) |
| How are integrations handled? | [Server route](./app/api/integrations/route.ts) | [Transport checks](./supabase/transport_test.sql) |

## Architecture

Next.js App Router, TypeScript and Tailwind render the public landing page and authenticated workspace. Supabase Auth manages persisted sessions and automatic refresh. The client uses a publishable key. PostgreSQL policies and authorized functions control workspace access. The app uses bearer tokens for database requests. It has no custom cookie-based API or privileged browser client.

| Capability | Roles |
| --- | --- |
| Read workspace and reports | All members including Viewer |
| Manage tasks and comments | Developer and higher |
| Plan and update sprints | Project Manager, Admin and Owner |
| Manage non-admin members and rename workspace | Admin and Owner |
| Manage admins and integrations | Owner |

Existing Editor memberships retain task and sprint access. The database stores workspaces in teams, members in people, sprints in cycles and activity in events. Composite foreign keys keep tasks, comments and assignees within their workspace. The app uses revision checks on edits. Database triggers write events within the mutation transaction. Authorized Realtime subscribers reload affected data with periodic refresh as a fallback. Presence is an approximate indicator based on a 30-second visible-tab heartbeat and 75-second cutoff.

## Install and deploy

1. Use Node.js 24. Run npm ci.
2. For a fresh Supabase database, apply the numbered files in supabase/migrations in ascending order, once each. Use Supabase with Vault, pg_net, pg_cron and Realtime. For upgrades, apply only missing migrations. Never run test fixtures as migrations.
3. Create an untracked .env.local with these public settings. The production URL below belongs to this deployment. Use your own URL for a fork or omit the last variable for localhost.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
NEXT_PUBLIC_SITE_URL=https://sprintlane-elango.vercel.app
```

4. Run npm run dev. In Supabase Authentication → URL Configuration, set the production Site URL and exact allowed redirect to https://sprintlane-elango.vercel.app/ and enable Confirm email under the email provider. Use a separate development project for localhost. Test both verification and recovery links.
5. Configure the same three public variables in Vercel Production. Select Next.js, run the build checks, then deploy. This release uses a direct Vercel deployment. Automatic Git deployments require a separate repository connection.

## Notification setup

The Supabase worker owns outbound delivery. Auth SMTP is separate. The Next.js server route can import a Slack webhook and check optional Resend provider status. No service-role key is required. Never use NEXT_PUBLIC_ for any of these four variables.

| Vercel Production setting | Use |
| --- | --- |
| RESEND_FROM_EMAIL | Match the address in Vault. Use onboarding@resend.dev only for account testing. |
| RESEND_TEST_EMAIL | Confirmed Resend mailbox and authorized integration operator. Match the sprintlane_test_email Vault entry. |
| RESEND_API_KEY | Optional server-side email status lookup. The worker sends with sprintlane_resend in Vault. A sending-only key may lack read access. Prefer the Resend dashboard to granting broader privileges. |
| SLACK_WEBHOOK_URL | Incoming webhook for one authorized channel. Store as Sensitive. Redeploy after changing production variables. |

The deployment operator must sign in with the confirmed test address and own the workspace. Only the operator can import the Vercel webhook. Stored URLs never return to the client. Disconnect before replacing a connection. Scope this deployment to a single operator-controlled Slack destination. Changing a Vercel value does not change Vault or a previously saved webhook.


| Place | Setting |
| --- | --- |
| [Resend Domains](https://resend.com/domains) | Verify DNS for a domain you control. A Gmail address alone cannot verify gmail.com. |
| [Resend API Keys](https://resend.com/api-keys) | Create separate sending-only keys for transactional messages and Auth. Use the narrowest domain scope available. |
| Supabase Vault | Create sprintlane_resend with the transactional key, sprintlane_from with the sender address and sprintlane_test_email with your authorized test mailbox. The onboarding@resend.dev sender only supports testing to your Resend account email. |
| Supabase Authentication → Emails → SMTP Settings | Enable custom SMTP after verification. Use smtp.resend.com, port 465, username resend, the separate API key as password, SprintLane as sender name and the verified address. Keep email tracking off for auth links. |
| [Slack Apps](https://api.slack.com/apps) | Create an app in your workspace, enable Incoming Webhooks and select Add New Webhook to Workspace. Choose a private test channel and authorize it. |
| SprintLane → Team → Notifications | As the authorized owner, choose Save webhook from server. The webhook is stored in a private database schema. Replacing it disables automatic Slack delivery until explicitly enabled again. |

Never paste secrets into issues, commits, public environment variables or screenshots. Rotate exposed credentials. Adjust Auth email limits and configure provider-side abuse controls before public rollout.

### Delivery semantics

Tests are owner-only, limited to one per minute per owner and channel, and contain no task content. Test email targets the owner's confirmed address. Start with automatic alerts off. Check **Recent deliveries** after two minutes, then verify the actual inbox, Resend delivery events and Slack channel. HTTP acceptance alone does not establish receipt.

Enabling alerts shares task titles, identifiers and status with the selected channel or relevant assignee. Email skips the actor. Sprint changes can email the whole team. Invitation email requires enabled email alerts at invitation time. Account confirmation can queue welcome mail when Vault is configured. Auth verification and password recovery run independently through Supabase SMTP. Workspace invitation emails use the Resend API.

The private outbox worker runs every minute and sends up to 25 queued requests. It records HTTP outcomes, uses a stable Resend idempotency key and limits retries to three attempts within 23 hours. Slack retries explicit throttling only. Ambiguous Slack transport failures require inspection to prevent duplicates. An unresolved Slack request can have unknown delivery status. Check the channel before sending again. Daily due alerts run at 03:30 UTC. Review cron job history for worker failures. Workspace logs exclude payloads, keys and recipient addresses. Welcome and Auth provider logs are separate.

### Authentication templates

After configuring SMTP from a verified sender domain, copy [confirmation](docs/confirmation.html), [password reset](docs/recovery.html) and [Auth invitation](docs/invite.html) into the corresponding Supabase Auth templates. Use the ConfirmationURL variable unchanged. Workspace invitations use the application outbox independently. Keep the production origin and exact root redirect allowlisted without wildcards. Test with a dedicated mailbox and verify each destination before opening signup broadly.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Run supabase/transport_test.sql for rollback-only retry, duplicate, recipient guard and project event checks. Run supabase/test.sql on an isolated Supabase test project. It creates temporary fixtures in a transaction and rolls back. It checks role permissions, workspace isolation, comments, task revisions and retry classifications. The CI workflow uses build-only environment placeholders and does not send messages.

For multi-session checks, sign in with two separate browser profiles, accept an invitation and verify changes to a sprint, task and comment. Edit the same version of a task in both windows and confirm a stale save is rejected. Check that the second user cannot access owner settings.

## Project workflow

Create a project on the board, filter the workspace, and use the star to mark a favorite. Recent and favorite project IDs stay in the current browser. Projects share workspace membership. For separate access boundaries, create separate workspaces.

- Use **Filters → Scope** for workspace-wide search or cancelled tasks. Press / to focus search. Use a task's sprint selector to move it into the backlog.
- Attach a parent task or blocker to an existing or new task. Finish a blocking task before completing its dependent. Use the description templates for bugs and stories.
- Open a saved task to post a comment or attach a small PNG or JPEG. Attachments are member-only, download-only database objects. Limits are 1 MiB per file, five images per task and 100 per workspace. The server checks extension, MIME, size and file signature. These checks do not provide malware scanning.
- Analytics includes remaining and completed counts by UTC day, plus workspace event counts. Days before recorded scope are shown without data. Closing a sprint snapshots velocity as the number of completed tasks at that time. Reopening it clears the snapshot.
- The transactional SQL test covers dependency checks, attachment validation, project creation, recorded progress and velocity in addition to role tests.

## Current scope

Designed for small teams. The board reads one Supabase API page per table, with client-side list pages. Reports cover loaded rows and the activity view shows the latest 60 events. The calendar groups tasks by due date. Project-specific access lists, self-service account deletion, nested comment replies, project templates and billing are outside this release. Production email and Slack delivery require real credentials and destination checks.

### Deployment smoke test

Before the first workspace exists, the database administrator can run `select internal.check_slack()` once from the trusted SQL editor. It requests one fixed, non-sensitive Slack message through the production server, using a single-use 90-second proof. The result is a pg_net request ID. Check only its HTTP status and returned reference, then match that reference to the actual Slack channel. The operator check is separate from team delivery history. Never log HTTP headers, webhook addresses or the private request queue.
