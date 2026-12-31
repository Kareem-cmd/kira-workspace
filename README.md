# Kira Workspace

Bilingual studio CRM with Arabic (RTL) and English (LTR) interfaces, a React frontend and shared Supabase authentication and storage. The main studio website and the workspace subdomain have separate builds.

## Reviewing this interface locally

- Run `npm test` to exercise the in-memory PostgreSQL migrations, role isolation, client link permissions, dashboard metrics and scheduling. The tests use local fixtures.
- Run `npm run preview:offline` for the three self-contained review files in `../Kira-Preview/`. Open `Kira.html` for the team experience, `Studio.html` for the workflow canvas or `Client.html` for a sample guest project. These demos cannot issue guest links, share live records or send invitations.
- Use `?lang=en` or `?lang=ar` for language, with optional preview parameters `view=journey`, `view=reports`, `view=portal`, `theme=cloud` or `theme=graphite`. Interface text is translated independently of stored stage names and document values.
- The live guest route uses the existing `kira_portal` function. The manager selects projects and issued documents. Anyone with a valid link can read its selected content until expiry or revocation. Share a project alone to omit document prices and terms.
- Schedules create 2–12 separate open tasks. Each save can trigger an assignment notification. A partially completed series can continue from the first unconfirmed date while the editor remains open. Check the task list before starting another series after a connection error.
- The primary build uses `VITE_BASE_PATH=/` for the workspace subdomain. The default build path is `/kira-workspace/` for GitHub Pages. Use only the matching build output for each destination. Keep review artifacts separate from hosted assets.
- The Glass release starts in light Kira Glass and Arabic. Later theme and language choices are saved on this browser. Members can dismiss the release welcome for one visit or permanently for their account. The dashboard reminds members to add their photo, job title and short bio until complete. Use `?preview=1&view=welcome&lang=ar` for an isolated sample. Use `?preview=1&view=builder&lang=ar` for a sandboxed workflow demo with no team session.
- After the existing workspace migrations, apply `supabase/migrations/20261230194000_glass_workflows.sql` once on the verified Kira project for team profiles, server-side workflow constraints and dedicated position updates. Until then, profiles are read-only, workflow checks run in this interface only and card moves use the existing versioned task edit permissions. The client never retries a denied or uncertain write as a regular task edit. Reload open tabs after migrating.

## Team invitations

Deploy `supabase/functions/kira-invite/index.ts` as `kira-invite` in the same project with JWT verification enabled. The function reads the caller's membership through the existing workspace RPC. Only an active administrator can invite another active member. The privileged Auth call uses the project's built-in server secrets. Keep all private keys out of Vite and GitHub Pages.

Configure a verified SMTP sender in Supabase Authentication → Emails → SMTP Settings for delivery to external staff. Keep the project Site URL set to https://workspace.kira-studios.com/ with the GitHub Pages address as an allowed redirect and retain the invitation confirmation link (`{{ .ConfirmationURL }}`) in the template. Check the provider and Supabase email limits before onboarding a large group. Sending is a separate step after saving. A failed or interrupted request leaves the membership in place and can be retried from the team list. Use a controlled recipient to test delivery, password creation and the assigned role before a rollout.

New active members get an invitation on save. A confirmed account can use its existing password. Send no automatic mail for edits, suspended members or the tour. The invitation callback recognizes a matching authenticated session before showing the password screen. Role and active status come from the database when the workspace opens.

## Monthly competition

Open the dashboard or team page and switch between people and teams. Administrators can adjust point weights, team names and individual monthly goals in the leaderboard. Defaults are 10 points per completed task, 50 per won deal and a 100-point goal per person. The provisional teams alternate by sorted email until an administrator saves the assignments. Settings carry over each month. Changing weights recalculates the current standings.

Scores reflect current record owners, active members and the Cairo calendar month. Reopening an item removes its points. Tasks completed with this version keep their completion date on edits. Older completed tasks use their last update date as an estimate. Imported deals without a close date are excluded. Teams rank by total points divided by total goals. Every active member gets the same monthly task and deal counts and points through the existing workspace call. The private database function uses the current settings, excludes inactive members and returns no customer data in the score summary. The record and activity lists still follow the existing role rules. The live leaderboard is unavailable if that summary is missing. The interactive tour calculates scores in memory. This is a motivational display, unsuitable for payroll decisions.

The speaker control adjusts local sound volume and reduced motion. Sounds play after browser interaction. Celebrations use changes observed while the workspace is open. The tour lets you try these features without writing to the shared database.

## Upgrade an existing Kira workspace

The front end can deploy independently. Before enabling team presence, verify that the connected Supabase project is the existing Kira database and that the workspace functions are installed. If presence is missing, apply `supabase/migrations/20261224102110_team_presence.sql` once. It adds a separate timestamp table and an authenticated function. Do not repeat the original bootstrap or create another owner.

While the tab is visible, verified members send a heartbeat every 15 seconds. A member counts once across tabs. Entries expire from the displayed roster after 45 seconds without a heartbeat, plus the next refresh. The server keeps the last timestamp per account and exposes only currently active member emails to verified members. Without that migration or when the connection fails, the UI indicates unavailable presence. A newly active member triggers a roster refresh. Routine heartbeats do not broadcast to the team.

### Team chat and Activity

Install `supabase/migrations/20261231092751_team_activity_chat.sql` alongside the instant workspace migration before enabling the frontend. The existing team channel transmits only refresh events. Authenticated members read the team room or their own direct conversations through `kira_team`. Each read cursor is specific to the reader and conversation. Send retries use the original nonce. New active members have access to team history. Direct messages are limited to their participants in the app, including when a third party is an administrator. Messages are stored in the project database.

Activity shows the latest 80 permitted business actions and can filter by member. The initial import uses earlier task events that have a verified actor. A task's current title comes from its authorized record. Private messages, attachment names and comment bodies stay out of the feed. Start and stop the task timer under Activity & time to show busy status. Online status follows the heartbeat described below. A timer can keep running after disconnection.

### Chat attachments and monthly reports

Apply `supabase/migrations/20261231104930_chat_media_monthly_reports.sql` after team chat. The private `kira-chat` bucket allows up to four files per message, 10 MiB each. Members can review a voice recording up to three minutes before sending. Downloads require a signed-in participant. Mentions never grant access to a room. Only active members in the conversation can be tagged. The first snapshot and personal messages sent by the current account are silent. Incoming chat alerts use the workspace volume and a separate browser mute setting while the app is visible. Interact with the page to enable audio.

Team & reports → Monthly report groups completed tasks by assignee or client. The CSV includes totals and individual tasks for the selection. Each task counts once per Cairo month and retains the assignee, client and deadline at completion. Finishing again in the same month updates that entry. An entry remains when reopened, subject to current access and recycle bin filters. Existing completed tasks with recorded dates use their assignment and deadline at migration. Missing completion history cannot be reconstructed from current state.

### Device notifications

Open the notification bell → Device and enable alerts separately on each device. On iOS/iPadOS 16.4 or later, add the workspace to the Home Screen and launch from the icon first. Use the test button to request a notification on this device only. Test alerts include a short-lived single-use receipt. After the browser accepts the display request, the worker confirms it and reports whether a workspace window was open. Timing includes the return trip. The result distinguishes provider acceptance from browser confirmation and cannot establish that a person noticed the alert. No app activity or receipt is sent for regular messages, mentions or tasks. Notifications depend on browser and OS support, permissions, connectivity and Focus settings. No private chat text or customer details are included.

The dispatch job checks pending events every eight seconds. It skips read messages and rechecks permissions, devices, assignments and task state. A separate minute job queues one alert per device and deadline from one hour before a timed deadline, or from 09:00 Cairo time for a date-only task. Only messages and assignments made after enabling alerts are queued. Sessions and devices are linked. Turning off a device or ending its session removes pending alerts.

The existing workspace installation uses `supabase/migrations/20261231112608_web_push.sql` and `supabase/migrations/20261231162226_push_test_receipt.sql` with pg_cron, Vault and the HTTP extension. Deploy `server/kira-push.php` only on the workspace PHP host with the transport digest placeholder replaced at deployment using the SHA-256 digest of the Vault entry named `kira_workspace_push_transport`. Never store the transport secret or signing key in the repository. Preserve the generated VAPID private key outside the public directory. Keep only the matching public key in `app/device-push.tsx`. A replacement key requires re-enrollment. The relay accepts authenticated POSTs only, limits destinations to browser push services, and does not follow redirects. No back-end credentials are used by the service worker.

### Live updates

Apply `supabase/migrations/20261231113000_instant_workspace.sql` after the Glass workflow migration. Supabase Realtime Broadcast handles change notifications. No CRM tables need to be added to a publication. Only active authenticated members can subscribe to the private team channel. Updates carry a scope and a generated message ID. Every read still uses the existing permission checks. A shared client link gets a separate random refresh address, rotated with the link. The address never grants access to the data.

The refresh button in the Glass dock has a green dot when connected and amber during fallback. A foreground tab batches change notifications, reloads after joining or returning and checks every three minutes for missed events. A disconnected tab retries the channel and checks every ten seconds when online. Long-running edits retain their original version for conflict detection. Reopen a changed task before saving. To verify a deployment, use two authorized sessions, move a card and inspect the second board. Test a revoked portal link with a disposable project.

The interactive tour is isolated in memory with fictional data and simulated presence. Leaving the tour discards changes. Production authentication and database permissions still apply to every real record. The theme choice persists on this device. Search with Ctrl/Cmd + K. Calendar reminders use Cairo dates and cover unpaid issued invoices, open opportunities, unfinished projects and open tasks.

The dashboard groups visible dated follow-ups by Cairo day or by Saturday through Friday. Unfinished overdue items carry forward. A completed overdue item uses its last update date as a proxy because there is no separate completion timestamp. Future items outside the selected period and undated tasks stay in the full follow-up list. A completed task can be reopened there.

## Production verification and recovery

Run `node scripts/check-live.mjs` to check the deployed Pages bundle, email confirmation and guest denial on workspace, finance and team operations, and an empty result for a nonexistent client portal key. The availability workflow is scheduled every six hours at 00:17, 06:17, 12:17 and 18:17 UTC and on demand in Actions. It uses the public key only, with no account credentials. Every run requests one row at most from the [Storage metadata API](https://supabase.com/docs/guides/storage/schema/design) as a guest. It expects HTTP 200 with an empty list. A newly visible bucket fails the check without logging any metadata. No new database grants are needed. Each protected read should return a 401 or 403 with PostgreSQL code 42501. The check retries transient connectivity failures once. A failed run includes a recovery guide in the job summary. A green check cannot certify individual sign-ins. Review failures in GitHub Actions. Scheduled jobs on a public repository can be disabled after 60 days without repository activity.

If requests fail, first check [provider status](https://status.supabase.com/) and project status. Restore a paused project from the Supabase dashboard and allow the services to finish starting. Re-run the availability workflow, open the live workspace as a member, check presence and finance as appropriate and refresh before retrying any write with an unknown outcome. Do not rerun bootstrap or reimport records to recover connectivity. The Free plan may pause low-activity projects. Monitoring cannot guarantee availability or resume a paused project. If Supabase sends a pause warning to the owner, visit the project dashboard and check real app usage. See [project pausing](https://supabase.com/docs/guides/platform/free-project-pausing). See the [production checklist](https://supabase.com/docs/guides/deployment/going-into-prod).

### Database update (manual, independent of the Pages deployment)

After finance and presence are installed, verify that `kira_private` is absent and will not be exposed in the Data API. Review and apply `supabase/migrations/20261224113454_private_rpc_boundary.sql` once on the target database. It moves five existing implementations to a private schema, preserves their membership and role checks and leaves caller-privilege entry points with the original signatures. Do not rerun the old schema scripts. Confirm the five entry points on the Security Advisor and verify access using the application. Deploying the website never applies SQL to the project.

After the private schema migration, apply `supabase/migrations/20261224150813_shared_monthly_standings.sql` once before releasing the matching frontend. It retains the existing role-filtered function as an internal helper, aggregates current-month scores after the membership check, and stamps task completions in Cairo time. It does not rewrite historical records. Keep the private schema outside exposed API schemas. Verify the ranking with an active member after deployment.

### Password policy

The registration and password recovery forms require 12 or more characters and check [Pwned Passwords](https://haveibeenpwned.com/API/v3#PwnedPasswords) on submit. Only a five-character digest prefix is sent for the padded lookup. The provider receives a network request from the user's IP. No account, full digest or password is sent to the lookup service. If the check fails, retry later. Existing password sign-in does not call it. This check only covers the web forms. Enable [Auth leaked password protection](https://supabase.com/docs/guides/auth/password-security) for server-side enforcement on a supported plan.

## New deployment

1. Create a Supabase project. Run `supabase/migrations/202610080001_kira_workspace.sql`, then `supabase/company-finance.sql` and the presence and private schema migrations above in its SQL editor in that order.
2. Replace the placeholders in `supabase/bootstrap-owner.sql` with the administrator's email and name, then run it once. There is no automatic first-user administrator.
3. Keep email confirmation enabled in Supabase Auth. Set the Site URL and allowed redirect URL to `https://Kareem-cmd.github.io/kira-workspace/`.
4. `public-config.json` contains the linked project's public URL and publishable key. To target a different project, override them with GitHub Actions variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never use a service-role or secret key.
5. Enable Pages with GitHub Actions as the source. The included workflow tests the database rules, checks configuration, builds, and deploys on pushes to `main`.
6. The administrator signs up with the exact seeded email and confirms it. Add active members from the team page to trigger invitations.

GitHub Free requires a public repository for Pages. A private repository requires a supporting GitHub plan. A private source repository does not itself make a Pages website private: CRM data is protected separately by Supabase authentication and server permissions.

## Local development

Copy `.env.example` to `.env.local`, fill in the public Supabase configuration, then run `npm ci` and `npm run dev`. For local authentication redirects, allow `http://127.0.0.1:5174/kira-workspace/` in Supabase.

Run `npm test` for PostgreSQL permission and business-rule checks and `npm run build` for type checking and the production bundle.

## Data and access

All shared records live in Supabase, not in the repository or browser local storage. Direct table access is denied; authenticated RPC functions enforce membership, role, client ownership, record versions, document snapshots, and payment limits. Administrators manage membership; sales, delivery, and finance roles have different access.

Issued documents are immutable. Payment entries cannot exceed an invoice's remaining total. Updates use version checks to avoid silently overwriting another team member's changes. Refresh the workspace to retrieve the latest changes.

The included database tests use an isolated embedded PostgreSQL database with synthetic users; they never connect to production.

## Existing workspace

This is a separate deployment copy. It does not transfer records from the existing Sites-hosted workspace automatically. Keep that workspace available and export its data before planning a verified migration. The legacy import screen supports the older Glitch clients and deals format; it is not a full backup restore facility.

## Fonts

## Company finance and interface

Company finance is restricted to active administrators and finance members, enforced inside the database. It stores editable income, expense, payroll, and asset entries with version checks. Payroll is one entry per employee per pay period and does not repeat automatically. Cancelled entries remain recorded but are excluded from totals.

Operating result uses invoice totals before tax plus manual income less expenses and payroll by entry date. Cash movement uses actual payment dates and includes asset purchases. Receivables include outstanding invoices and pending manual income across all periods. Currencies are never combined. This is a management estimate, excluding depreciation and tax adjustments, not a complete accounting ledger or bank balance. Do not duplicate invoice payments as manual income.

Sales cards support drag-and-drop, a touch drag handle, and an accessible stage selector. Lost opportunities request a reason before saving. Dashboard metrics open detail lists. Five local device themes and reduced-motion-aware animations are available.

## Font licensing

Cairo is distributed under the SIL Open Font License; the license is included in `public`.

## Team tasks and notifications

Apply `supabase/migrations/20261224161845_standalone_tasks.sql` after shared monthly standings, followed by `supabase/migrations/20261225114446_task_assignments.sql` once. The latter creates the private `kira-tasks` bucket and the assignment queue. Deploy `supabase/functions/kira-task-mail/index.ts` with JWT verification enabled and configure the sender's Hostinger app password as the Supabase function secret `KIRA_TASK_SMTP`. Never place it in public configuration, Vite variables or Git. Authentication invites use a separate configuration.

- Each active member can add their own task on the dashboard. Quick entry uses today's date in Cairo. The editor supports an optional time in Cairo, priority, instructions, checklist, files and client or project links. Client linkage is fixed on creation. Only an admin can assign a different active owner.
- Standalone tasks are visible to their current owner and administrators. They do not publish titles in the activity feed. Client-linked tasks follow client visibility. Editing and file access require the current owner or an administrator. Reassigning moves access to the files. Each file is limited to 10 MiB. Save failures for individual files are reported separately from the record. Reopen the task to review the files and retry failed uploads.
- Assigning an unfinished task to another member queues an email. The recipient comes from the stored assignment. The email contains the task title, assigner, deadline and a link that requires sign-in. Changes to details or status alone do not send more mail. Completion cancels pending delivery. The board shows SMTP acceptance, which does not confirm inbox placement. Review the provider's delivery logs for the final result.
- The browser requests dispatch after saving. While an administrator has the dashboard or workspace open in a visible online tab, it checks outstanding deliveries every 40 seconds. The database spaces retries and limits each assignment to six attempts. There is no always-on worker. If SMTP accepts a message and the subsequent database acknowledgement fails, a retry can deliver another copy. No notification is sent from the interactive tour.
- Completion counts toward the current owner's points. Members can earn points on tasks they create themselves.

## Team operations

Apply `supabase/migrations/20261225124641_team_operations.sql` once after task assignments, as the project database owner with pg_cron available. The standard migration leaves all existing tasks in place. Run `node --experimental-strip-types tests/database.mjs` with project dependencies to verify role behavior locally. The in-memory suite omits only the cron installation and scheduling block of this migration. The interactive tour uses sample data. It cannot publish links or send notifications to staff.

- The dashboard has filters and counts for مفتوحة, قيد التنفيذ, متوقفة, قيد المراجعة, مطلوب تعديل and مكتملة. Change the status on the card, in the editor or by dragging in the full board. A late deadline is independent of status. Changes are recorded from rollout onward.
- For new manager assignments, client work and tasks submitted for review, a non-admin owner can submit for review. An administrator can approve, request changes with a note or reopen approved work. Personal tasks can be completed directly. Use النشاط والوقت for comments, mentions, status history and time entries. The owner and admins can participate. Mentions are limited to those participants. Each person can run one timer. Reassignment, pausing, submission, change requests and completion stop running timers.
- Open the bell for in-app notifications and deadlines. Active tabs refresh workspace data and open discussions when a change arrives. Assignment email is separate. Meetings use Cairo local time, are visible to participants and administrators and can be edited or cancelled by the host or an administrator. The calendar also shows open work and due dates.
- Administrators can select projects and issued documents in a client profile. The read-only portal shows progress totals and selected document details, including prices and terms. Anyone with the link can read that selection until expiry or revocation. Copy the link once and share privately with the intended client. Publishing a replacement invalidates the old link. Expiry choices are 1, 7, 14 or 30 days. Portal URLs carry the key in a fragment. Only its digest is stored in the database. Do not log or commit links.
- The initial logical snapshot and scheduled 01:11 UTC job retain the seven most recent daily copies inside the same project. Administrators can download a JSON copy in Settings. This includes financial and member data, work logs and attachment paths. Auth accounts, passwords, portal keys and file contents are excluded. Keep downloaded copies private and maintain separate copies of the original files. Recovery from a snapshot requires a reviewed data restore. Monitor size, job status and available storage. A paused or unavailable project cannot run its own scheduled jobs. Settings also lets admins restore archived test tasks individually.
