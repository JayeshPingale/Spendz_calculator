# SpendCalculater

Black & White team expense scanner, calculator, WhatsApp message generator, and Excel/PDF export web app.

## Stack
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 (Pure Black & White theme with Light/Dark switcher)
- **Backend:** Express 5 (mounted as Vercel Serverless Function at `/api/*`)
- **Database:** **Neon Postgres** (`DATABASE_URL`) — stores users, batches, expenses, audit logs, settings, and receipt PDFs/images (`receipt_files` table). Automatically falls back to local embedded SQLite (`data/spendcalculater.db`) when `DATABASE_URL` is empty locally.
- **Scanning:** Direct free PDF parser (`pdf-parse` for Uber & Rapido PDFs) + optional **Gemini 3.5 Flash-Lite** API fallback for photo receipts and non-standard PDFs.

## Local Run
```bash
cd spendcalculater
npm install
npm run build
npm start
```
Open `http://localhost:3001`

## Authentication (No Demo Logins)
- On a **brand-new empty database** (e.g., fresh Neon Postgres on Vercel), `/login` automatically shows a **one-time First-Run Setup** screen to create your real Admin email & strong password (min 8 chars). Once created, the setup screen disables itself permanently.
- Alternatively, set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in Vercel Environment Variables to create the admin automatically.
- Admins can add/manage team members and reset passwords in **Settings → Team Members**.
- Every user can change their own password in **Settings → Change My Password**.

## Deploy Live on Vercel + Neon Postgres (For Team Phones)
1. Create a free database at [neon.tech](https://neon.tech) and copy the connection string (`DATABASE_URL`).
2. Push this `spendcalculater` folder to a GitHub repository.
3. Import the repo in [vercel.com](https://vercel.com) (Root Directory: `spendcalculater`).
4. Add Environment Variables in Vercel Project Settings:
   - `DATABASE_URL` = your Neon Postgres connection string
   - `JWT_SECRET` = any long random string
   - `GEMINI_API_KEY` = optional (can also be added/updated inside **Settings → AI Scanner** by an Admin)
5. Deploy and open the live URL once to complete First-Run Admin Setup!

## Safety Features
- **No permanent deletion:** Deleting an expense moves it to **Deleted Expenses** (restorable in Settings).
- **Soft Reset:** Resetting a cycle archives the current batch and starts a fresh cycle — every old batch stays viewable, exportable, and restorable.
- **Preview before every action:** Add, Edit (with Before/After diff), Delete, and Reset all show a confirmation preview first.
