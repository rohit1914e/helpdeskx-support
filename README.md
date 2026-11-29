<div align="center">

# HelpdeskX

**A customer support desk where the SLA clock, the internal notes and the file downloads are all enforced by the server.**

Workspaces for support teams, a public portal for customers, ticket queues with live updates, SLA tracking from real timestamps, and analytics computed from the tickets themselves.

[![CI](https://github.com/rohit1914e/helpdeskx-support/actions/workflows/ci.yml/badge.svg)](https://github.com/rohit1914e/helpdeskx-support/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-336791?logo=postgresql&logoColor=white)
![Prisma 7](https://img.shields.io/badge/Prisma-7-2d3748?logo=prisma)

<img src="docs/screenshots/queue.png" alt="HelpdeskX agent queue with filters, live indicator and SLA countdowns" width="900" />

</div>

## What it does

**Customers** (through a workspace's public portal, no agent access)
- Sign up at `/support/<workspace>`, open tickets with attachments, follow their status, reply, mark a ticket solved, or reopen a solved one. They only ever see their own tickets.

**Agents and admins** (the console at `/w/<workspace>`)
- **Queue** with built-in views (all unsolved, assigned to me, unassigned, SLA breached), saved custom views, and filters by status, priority, assignee, tag and date range.
- **Search** across ticket subjects, every public reply *and* internal notes, with PostgreSQL full-text search (`tsvector` columns with GIN indexes). You can also jump straight to `#42`.
- **Conversation** with **public replies** and **internal notes**, a status change in the same step, tags, priority and assignment, and a ticket history that records who changed what.
- **SLA tracking**: first-response and resolution targets per priority, with a countdown on every ticket and an "overdue by" figure once a target is missed. Targets are editable per workspace.
- **Assignment**: manual, "assign to me", or optional round-robin across agents who are available.
- **Live updates**: new tickets and replies appear in an open queue or ticket without a reload, over Server-Sent Events.
- **Notifications** in the app, and an **email outbox** (see Email below).
- **Analytics** from ticket timestamps: volume created and solved, median first response and resolution time, SLA attainment, reopen count, backlog by status and unsolved tickets by priority. **Agent performance** shows each agent's solved tickets, public replies, median first response and resolution time, first-response SLA attainment and open load.
- **Team**: invite admins and agents with single-use links, change roles, remove people.

| Ticket | Analytics |
| --- | --- |
| <img src="docs/screenshots/ticket.png" alt="Ticket with conversation, internal note switch and service-level countdowns" /> | <img src="docs/screenshots/analytics.png" alt="Analytics: median response, SLA attainment, volume and backlog" /> |
| **Agent performance** | **Customer portal** |
| <img src="docs/screenshots/agents.png" alt="Agent performance table" /> | <img src="docs/screenshots/portal.png" alt="Customer portal ticket list" /> |

<p align="center"><img src="docs/screenshots/mobile-queue.png" alt="The queue on a phone" width="300" /></p>

## Guarantees the server enforces

- **Internal notes never reach customers.** Notes are excluded in the data layer for customer viewers, so they can't appear in a ticket page, a list, a search result or the live stream. Integration and browser tests check this for the ticket page and the search results.
- **Ticket lifecycle is validated server-side.** `OPEN → PENDING / ON_HOLD / SOLVED`, `SOLVED → OPEN / CLOSED`, and `CLOSED` is final (a customer who writes again opens a follow-up). Customers can only mark solved or reopen.
- **Attachments are downloaded only through an authorised route.** Files are written outside the web root (`STORAGE_DIR`), never into the database. A request returns 401 when signed out and 404 for anything the viewer can't see, so ids can't be probed. Responses are always downloads with `X-Content-Type-Options: nosniff`.
- **Uploads are checked by content, not just name:** an allow-list (PNG, JPEG, GIF, WebP, PDF, TXT/LOG, CSV, JSON), magic-byte checks for binary types, a text check for text types, at most 3 files and 10 MB each (20 MB per message). Executables are refused.
- **Live events carry no content.** They say that something changed, never what, and each browser re-renders through the normal permission checks. Customers receive only public changes on their own tickets (`canReceive` in `src/lib/live-filter.ts`, unit-tested).
- **Ticket numbers and round-robin are serialised** by a row lock on the workspace, so concurrent tickets never share a number.

## Architecture

- **Next.js 16 App Router**: Server Components for pages, Server Actions for mutations, and route handlers for file downloads and the event stream.
- **PostgreSQL + Prisma 7** (`pg` driver adapter, sessions pinned to UTC). Search uses generated `tsvector` columns. Live events use `LISTEN/NOTIFY`: a change publishes inside its own transaction, so a rolled-back change is never announced, and every app instance hears it.
- **SLA maths** is a pure module (`src/lib/sla.ts`) over timestamps, in elapsed calendar time. A background sweep (started from the server's instrumentation hook) records each breach once as a history event and notifies the assignee, or the admins when the ticket is unassigned.
- **Storage** sits behind a small interface (`src/lib/storage.ts`) with a local-disk implementation that rejects path traversal.

**Data model:** `User` · `Session` · `Workspace` · `Membership` (admin, agent, customer) · `Invitation` · `SlaPolicy` · `Ticket` · `Tag` / `TicketTag` · `Message` (public or internal) · `Attachment` · `TicketEvent` (history) · `Notification` · `EmailMessage` (outbox) · `SavedView` · `RateLimit`. See [`prisma/schema.prisma`](prisma/schema.prisma).

## Security

bcrypt passwords with timing-safe handling of unknown emails; sessions are random tokens in `HttpOnly` cookies with only their hashes stored; every page, action and API route is scoped to the viewer's workspace and role (other workspaces return 404); invitation tokens are hashed and single-use; rate limits on sign-up, sign-in and live connections (the client IP is read from the right of `X-Forwarded-For`); CSP, `X-Frame-Options: DENY`, `nosniff` and HSTS in production.

## Email

With `SMTP_URL` set, emails are sent through Nodemailer. Without it, every message is written to the outbox with status **LOGGED** (Settings, then Email log) and the interface never claims it was delivered.

## Tech stack

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui (Radix) · Recharts · Prisma 7 · PostgreSQL 17 · Zod · Luxon · Vitest · Playwright

## Getting started

Requires Node.js 20.9+ and PostgreSQL 14+.

```bash
git clone https://github.com/rohit1914e/helpdeskx-support.git
cd helpdeskx-support
npm install
cp .env.example .env     # set DATABASE_URL
npm run db:deploy
npm run db:seed          # optional demo: "Lumen Cycles", about 45 tickets of fictional history
npm run dev              # http://localhost:3120
```

With the seed loaded, sign in as one of these (local demo data only), all with the password `helpdeskx-demo-2026`:

| Role | Email |
| --- | --- |
| Admin | `demo@helpdeskx.dev` |
| Agent | `arjun@helpdeskx.dev` |
| Customer | `kavya.raman@example.com` (portal at `/support/lumen-cycles`) |

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `APP_URL` | Public base URL used in email links |
| `STORAGE_DIR` | Where attachments are written; must be outside `public/` |
| `SMTP_URL`, `EMAIL_FROM` | Optional real email delivery |
| `TRUSTED_PROXY_HOPS` | Reverse proxies in front of the app (default 1) |

## Testing

```bash
npm test            # Vitest: unit + integration against real PostgreSQL
npm run test:e2e    # Playwright against a production build and its own database
npm run typecheck && npm run lint
```

- **Unit and integration (76 tests):** SLA calculations, lifecycle transitions, file validation, permissions, live-event routing, ticket creation and numbering, assignment and round-robin, internal-note privacy, attachment authorisation and analytics.
- **End to end (8 tests):** a customer opening a ticket and the agent seeing it live; reply, internal note and solve with the note hidden from the customer; reopen on customer reply; search including notes; analytics; attachment download authorisation; tenant isolation; refusal of dangerous uploads; security headers; phone layouts without sideways scroll.

CI runs all of it on every push.

## Deployment

Any Node host with PostgreSQL 14+ works. Because attachments are written to `STORAGE_DIR` and live updates use a long-lived connection per viewer, use a host with a persistent disk and long-lived connections (a container or VM) rather than a short-lived serverless runtime, or swap the storage implementation for object storage. No live deployment is linked yet.

## Known limitations

- SLA targets use elapsed calendar time, not business hours.
- Attachment storage is local disk (the interface is ready for object storage; see CloudNest for that approach).
- Customers are individuals: there are no customer organisations, and colleagues can't share a ticket.
- Email is an outbox unless SMTP is configured; there is no inbound email-to-ticket.

## License

[MIT](LICENSE) © 2026 Rohit A
