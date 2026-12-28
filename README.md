# Swingscore

Live scoring for West Coast Swing contests: phone judging, chief judge cuts, finals draw and Relative Placement results.

**Live:** https://swingscore-flame.vercel.app · **Try it:** [/demo](https://swingscore-flame.vercel.app/demo) (made-up dancers, no sign-in, runs in your browser)

## What it does

- **Organiser** signs in with an email link, adds a contest, pastes the dancer list, builds heats, sets the judging panel and sends each judge a private link. A public heat list link shows dancers which heat they are in.
- **Judges** score on their phones from that link, with no account: double-tap a dancer's bar to score out of 100. Scores save as they go and keep working through a dropped connection.
- **Chief judge** sets the Yes and Alternate counts, sees every judge's marks combined into one ranking per role, and decides the cut. Their own raw scores break ties.
- **Finals**: partners are drawn, judges score couples, and placements come from Relative Placement per the WSDC rules. Judges can look back at how their marks or placings compared with the result.
- **Emcee** gets a link with names, heats and who went through, and no scores.
- **Practice judges** can score alongside the real panel without counting.

See `CONTEXT.md` for the words the code and docs use.

## Layout

- `src/core/` pure scoring logic: scores in tenths, ordinals, Relative Placement per the WSDC paper, callback marks, ranking with the chief judge tie-break, round rules.
- `src/data/` the data layer screens use (`ContestStore` for the organiser, `AccessStore` for private links), an in-memory version, and the contract tests every version must pass. `demo-access.ts` is the pretend contest behind `/demo`; it never talks to Supabase.
- `supabase/migrations/` database setup SQL. Run each file once in the Supabase SQL editor, in name order.
- `src/lib/supabase/` Supabase clients for the browser, server and middleware. Only `src/data/supabase-store.ts` and the sign-in routes use them.
- `src/app/` the Next.js app: `/demo` (public demo), `/sign-in`, `/auth/callback`, `/contests/...` (organiser), `/l/[token]` (judge, chief judge and emcee links) and `/h/[token]` (public heat list).

## Commands

```bash
npm install
npm run dev        # http://localhost:3000 (see TESTING.md for a ready-made demo contest)
npm test           # unit tests
npm run typecheck
npm run lint
npm run test:live  # store contract and sign-in flow against the real Supabase project (needs all three keys)
```

## Environment

Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the publishable key). `SUPABASE_SERVICE_ROLE_KEY` is only needed for the live tests and the `npm run demo` script (they create and delete throwaway organisers and contests). It must never be committed, used in client code or set on the hosting.

Sign-in: in Supabase, Authentication, URL Configuration must list every address the app runs on (for example `http://localhost:3000` and the deployed address). The default email link must be opened in the same browser that asked for it.
