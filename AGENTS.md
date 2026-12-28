# Swingscore agent notes

- Read `CONTEXT.md` first. Use its terms exactly (Contest, Round, Callback Round, Final Round, Entry, Chief Judge, Cut, Heat, Redancer, Draw).
- Work in small, test-first changes, one feature per pull request. `README.md` describes what the app does and how the code is laid out.
- Scores are whole tenths (0 to 1000, shown 0.0 to 100.0). An unscored entry has no value.
- Pure rules go in `src/core/` with no framework or database imports. Organiser screens talk to `ContestStore` and private-link screens to `AccessStore`, both in `src/data/`, never to Supabase directly.
- Database changes go in a new file in `supabase/migrations/` (never edit one that has run). Say in the pull request that it must be run in the Supabase SQL editor before the code that needs it is deployed.
- Any new store version must pass `runContestStoreContract` in `src/data/store.contract.ts`.
- Relative Placement follows the WSDC paper. Never break a tie by id or bib. Return it as unresolved.
- Chief judge raw scores never tie. They break ties in prelims and are not a Relative Placement tiebreaker.
- Never commit keys. The service role key stays out of the repo and out of client code.
- Before finishing: `npm run lint`, `npm run typecheck`, `npm test`.
- Live checks against the real Supabase project: `npm run test:live` (needs all three keys; in cloud sessions also set `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium`). It never sends email.
