# Swingscore

Live scoring for West Coast Swing contests: phone judging, chief judge cuts, finals draw and Relative Placement results.

**Live:** https://swingscore-flame.vercel.app · **Try it:** [/demo](https://swingscore-flame.vercel.app/demo) (made-up dancers, no sign-in, runs in your browser)

![The judge sheet, the chief judge's cut and a final's results on a phone, with made-up dancers](docs/screens/phone-judge-chief-results.png)

## What it does

- **Organiser** signs in with an email link, adds a contest, pastes the dancer list, adds the judges once, then adds each round and ticks who judges it. On a round's page they build heats and make a private link for each judge (links stay on the page to copy again). Settings and panels save by themselves. A public heat list link shows dancers which heat they are in.
- **Judges** score on their phones from that link, with no account: double-tap a dancer's bar to score out of 100, then press and drag to fine-tune. Scores save as they go and keep working through a dropped connection.
- **Chief judge** sets the Yes and Alternate counts, sees every judge's marks combined into one ranking per role, and decides the cut. Their own raw scores break ties.
- **Finals**: partners are drawn, judges score couples, and placements come from Relative Placement per the WSDC rules. Judges can then compare their marks or placings with the result.
- **Emcee** gets a link with names, heats and who went through, and no scores.
- **Practice judges** can score alongside the real panel without counting.

`CONTEXT.md` defines the words the code and docs use.

## How it's built

Next.js (App Router) on Vercel, with Supabase for the database and organiser sign-in. Judges have no accounts: each private link carries a random token, and database functions check it on every call by its hash. The token itself is kept too, readable only by the contest's organiser, so links can be shown again.

- `src/core/` pure scoring logic: scores in tenths, ordinals, Relative Placement per the WSDC paper, callback marks, ranking with the chief judge tie-break, round rules, heats and the partner draw.
- `src/data/` the data layer screens use: `ContestStore` for the organiser and `AccessStore` for private links, with Supabase and in-memory versions and the contract tests every version must pass. `demo-access.ts` is the pretend contest behind `/demo`; it never talks to Supabase.
- `src/app/` the screens: `/demo` (public demo), `/sign-in`, `/contests/...` (organiser), `/l/[token]` (judge, chief judge and emcee links) and `/h/[token]` (public heat list).
- `src/lib/supabase/` Supabase clients for the browser, server and middleware. Only the data layer and the sign-in routes use them.
- `supabase/migrations/` database setup SQL. Run each file once in the Supabase SQL editor, in name order.

## Run it yourself

```bash
npm install
npm run dev        # http://localhost:3000 (TESTING.md shows how to make a ready-made demo contest)
npm test           # unit tests
npm run typecheck
npm run lint
npm run test:live  # store contract and sign-in flow against a real Supabase project (needs all three keys)
```

Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the publishable key) from your own Supabase project. `SUPABASE_SERVICE_ROLE_KEY` is only needed for the live tests and the demo contest script, which create and delete throwaway organisers. Never commit it, use it in client code or add it to the hosting.

Sign-in: in Supabase, Authentication, URL Configuration must list every address the app runs on (for example `http://localhost:3000` and the deployed address). The email link must be opened in the same browser that asked for it.
