# Copilot instructions

Follow these rules for every change in this repository. Preserve existing behavior and conventions unless a requirement below explicitly changes them.

## Stack, repository, and deployment

- Use Next.js App Router route and page conventions in `app/` only, with React, TypeScript, Tailwind CSS, Supabase, and Vercel. Do not add a `pages/` directory.
- For Next.js-specific APIs, read the version-matched documentation available in the installed Next.js package before implementing changes.
- For every change, start a new branch from the latest `main` and open a pull request targeting `main`. Never push a follow-up change onto an already-merged pull request branch.
- Before adding an API route, inspect existing files under `app/api/`; before adding or changing components, inspect `components/`; before adding SQL, inspect `supabase/migrations/`. Reuse or extend existing functionality instead of duplicating it.
- Never hardcode secrets or commit `.env.local`. Add every new environment variable to the checked-in environment example (`.env.local.example`; this repository currently uses `.env.example`, which must remain aligned). If a `NEXT_PUBLIC_*` variable is added or changed, remind the user to trigger a clean Vercel redeploy and verify the live deployment's commit hash before testing.
- Always run `npm run build` and confirm there are zero TypeScript or build errors before opening a pull request.

## Supabase, authentication, and database hygiene

- Use real Supabase Auth and `@supabase/ssr` for session handling: `createBrowserClient` in browser code and `createServerClient` with the Next.js `cookies()` API on the server. Do not use localStorage-only accounts or plain `@supabase/supabase-js` for session handling.
- Supabase client configuration must accept both new `sb_publishable_` keys and legacy `anon` keys.
- Enable strict Row Level Security (RLS) on every table scoped to authenticated users or roles. Do not create open policies such as `USING (true)`. Use `auth.users(id)` for user foreign keys. Add matching grants and RLS policies for every required operation (`SELECT`, `INSERT`, `UPDATE`, and `DELETE`); in particular, cover user/profile tables referenced by foreign keys so `.insert().select()` and `.upsert()` work.
- Keep `supabase/schema.sql` and `supabase/migrations/` aligned with every `.insert()` and `.update()` payload, UUID format, and `CHECK` constraint. Provide a fallback when `crypto.randomUUID()` is unavailable.
- Whenever a pull request adds a table, column, policy, or enum option, state explicitly in the pull request summary whether the user must run an `ALTER TABLE` or other SQL in Supabase. If SQL is needed, include the exact SQL.
- Never silently fall back to localStorage when a Supabase write fails in production. Show a clear inline error alert in the relevant form or modal and log the actual error detail.
- Support solo/demo mode when `public.connections` has no active row and `receiver_id` is `null`.

## Portal separation, data privacy, and AI safeguards

- Keep `/parent-portal` (B2C) and `/professional-portal` (B2B) strictly separated. Resolve roles from `profiles.role` using `.maybeSingle()`, falling back to `user_metadata.portal_preference`. Pass both role values on signup and call `router.refresh()` after sign-in and sign-out.
- Never expose `public.user_reflections`, Daily Reflection, Mood Heatmap, or guardrail tallies in `/professional-portal` or default court exports.
- Never persist raw flagged drafts in `public.messages`: `original_text` must remain `null`; store only approved neutral text in `final_text`.
- The AI Communication Coach “Hard Stop” must never be bypassed. Include a deterministic built-in fallback when `OPENAI_API_KEY` is unset.

## Brand, CRUD, and mobile-first UX

- Use only Navy Blue, Slate Gray, and Crisp White on `bg-gray-50`. Do not show developer scaffold copy or `/api/health` links on user-facing pages.
- Every mutable user record must support Add, tap-to-edit, and Delete/Cancel from the start. Use clean in-page confirmation dialogs, never browser `alert()` or `confirm()`. Finalized court-admissible records (sent messages and saved Action Log entries) are append-only and must use “Add Update” instead of editing or deleting.
- Make forms behave cleanly when switching fields: clear and focus inputs appropriately, and handle optional relational fields cleanly.
- Prevent iOS auto-zoom: every `<input>`, `<textarea>`, and `<select>` must use at least 16px text on mobile (for example, `text-base sm:text-sm`).
- Set `overflow-x: clip` on both `html` and `body`; never use `overflow-x: hidden`. Avoid `w-screen` and fixed widths over 375px. Wrap page content and disclaimers in full-width, centered `max-w-*` containers with `w-full px-4 sm:px-6`.
- Keep portal pages top-aligned, never vertically centered, and include safe-area top padding. Blur active inputs before auth redirects. Add generous mobile bottom padding (`pb-24`) to screens and bottom-sheet modals so browser bars do not cover action buttons or bottom navigation.
- Give in-app sharing/export controls explicit labels such as “Share Summary” or “Export PDF”; never label a control only “Share”. Pair `navigator.share()` with a visible modal/copy fallback and a confirmation toast.

## Reporting and court-ready printing

- Date-range reports must support presets and custom Start/End dates and query Supabase for the full selected range. Do not generate reports only from currently loaded UI state.
- Add dedicated `@media print` CSS from the start. Hide navigation, headers, filters, and interactive buttons; use a clean white background, readable typography, and light borders. Apply `break-inside: avoid` to cards and sections so content does not split awkwardly across PDF pages.

## Feature invariants

- **Messages:** enforce a 72-hour SLA using `sla_due_at` and track `acknowledged_at`.
- **Expense Ledger:** use strictly structured, no-chat inputs; do not add a Notes or Comments text box. Automatically split expenses 50/50, support receipt uploads, and enforce a 30-day SLA.
- **Action Log:** enforce the four-tier privacy gate (Private, Household, Co-Parent, External), keep saved entries append-only with “Add Update”, store privacy levels per update, and run AI neutrality checks on all text inputs.
