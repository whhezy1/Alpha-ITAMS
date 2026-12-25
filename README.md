# Alpha Mead ITAMS

IT asset management system for Alpha Mead Group, built on the Ship Studio Next.js starter.

The app opens on the sign-in page. Sign in with a work email and password. The console is limited to Super Admin, Head of IT and IT Manager accounts, plus read-only Internal Control auditors. After signing in, open **How to use ITAMS** in the sidebar (under Help) for module tutorials.

## Running locally

Prerequisites: **Node.js ≥ 20.9** and a Supabase Postgres database (the app
connects to the same database in development and production — local changes
write to the live data, so use throwaway test rows and clean them up).

1. **Configure environment** — copy `.env.example` to `.env` and fill it in
   from the Supabase dashboard (Settings → Database → Connection string,
   transaction pooler on port 6543):
   ```bash
   cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env
   ```
   Required: `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct).
   `ADMIN_EMAIL` / `ADMIN_NAME` / `ADMIN_PASSWORD` seed the bootstrap Super
   Admin on first run (a local fallback password is used outside production
   when unset). Set `SESSION_SECRET` to a long random value in every
   environment so signed sessions verify consistently.

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start the development server**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000 on this machine (camera QR scanning only works
   on `localhost` or HTTPS — plain-HTTP LAN addresses block the camera).
   On Windows PowerShell, if `npx` is blocked by script policy, use
   `npx.cmd` / `npm.cmd`. Only one dev server per folder should run at a
   time; stop it before `next build` (Windows locks the Prisma engine DLL
   while dev runs).

4. **Sign in** with the bootstrap Super Admin from your env, then create
   Head of IT / IT Manager / Internal Control accounts in the backend Users
   section (`/api-docs`).

## Project structure

```
app/(app)/           # Signed-in console (dashboard, assets, custody, audits, …)
app/api-docs/        # Backend showcase + user/asset administration
app/api/             # Route handlers (auth, health, exports, admin assets)
app/actions/         # Server actions (assets, custody, repairs, intake, …)
components/          # Shared UI (AppShell, managers, modals)
lib/                 # RBAC, session (signed tokens), audit, seed, formatting
prisma/schema.prisma # Supabase Postgres schema (21 models)
```

`SITE.md` is the living product changelog and design record for this app.

## Tech stack

- [Next.js 16](https://nextjs.org/) (App Router, Turbopack) + React 19
- [Tailwind CSS v4](https://tailwindcss.com/) — monochrome grey + green theme
- [Prisma 6](https://www.prisma.io/) on [Supabase Postgres](https://supabase.com/)
- Self-hosted Inter + JetBrains Mono via `next/font`

## Deploy

Live site: **https://alphamead-itams.vercel.app**

Deploy to Vercel with one click:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new)

Or deploy from the terminal:
```bash
npx vercel deploy --prod
```

Or build and run locally:
```bash
npm run build
npm start
```

### How the database works

The app runs on **Supabase Postgres** (`prisma/schema.prisma` provider `postgresql`). `DATABASE_URL` is the pooled Supavisor connection used at runtime (`?pgbouncer=true`, port 6543); `DATABASE_URL_UNPOOLED` is the direct connection Prisma migrations use (wired via `directUrl`). Copy the connection string from the Supabase dashboard (Settings → Database → Connection string) into `.env` locally, and set the same variables in the Vercel project environment for production. Data persists across deploys and serverless instance recycles — users created in the backend remain able to sign in on the main page. The first request against an empty database seeds the demo estate and the bootstrap Super Admin.

### Sign-in accounts

There are **no demo accounts** — neither on the sign-in page nor in the database. A fresh database contains exactly one account: the bootstrap **Super Admin** created from `ADMIN_EMAIL` (default `admin@alphamead.com`), `ADMIN_NAME` and `ADMIN_PASSWORD` env vars. Sign in with it, then create Head of IT, IT Manager and Internal Control accounts in the backend Users section; all four roles can sign in (Internal Control is read-only). The public asset tracker at `/track?tag=...` needs no sign-in.

### Asset registry CSV import

Asset Registry → **Import CSV** accepts a drag-and-drop file or pasted rows. Download the template, then preview every row before importing. Name, Category and Site are required; category, site and custodian are matched by name or email. Asset tags are generated automatically (`AMG-IT-YYYY-XXXX`), and each imported asset writes an audit entry.

### Viewing the backend

Open **`/api-docs`** on the main site — or the permanent backend address: **https://api-alphamead-itams.vercel.app**. The address bar stays on that domain: the backend host proxies the same deployment instead of redirecting. That host is backend-only: its sign-in panel says "Sign in to ITAMS backend" and signing in lands in the showcase (not the main dashboard), while main-web console pages typed on that host forward to `/api-docs`. On the main site you still land on the sign-in page first if you are not signed in, and are returned to the showcase after signing in as IT leadership. The page shows HTTP endpoints with curl examples, the server-action catalogue with required permissions, database tables and fields with live row counts, and the roles × permissions matrix. It is also where backend editing happens: the **Users** section creates/edits accounts (role dropdown — Super Admin, Head of IT, IT Manager and read-only Internal Control, all of which can sign in on the main page immediately; hierarchy-gated so only a Super Admin can mint Super Admins), resets passwords, and activates/deactivates users; the **Assets checker** flags likely typos (duplicate/missing serials, malformed MAC/IMEI, inverted dates, status/custodian mismatches) and lets you correct asset information. Both write to the same Supabase database as the main web (changes appear in the Registry, profiles, dashboard, reports and `/track` immediately) and every edit is audit-logged. Programmatic access: `GET /api/health` (status; counts for leadership sessions only) and `GET /api/openapi.json` (OpenAPI 3.1 spec generated from `lib/api-catalogue.ts`). For raw database browsing, run `npx prisma studio` and open http://localhost:5555 — it connects through your `.env` to the same Supabase database the app uses.

---

Built for use with [Claude Code](https://claude.com/claude-code)
