-- After the first live trial (1 Jan 2027).
-- 1. Private links stay visible: the organiser can read a link again after leaving or reloading the page.
--    The token is kept next to its hash. Only the contest's organiser can read it (the existing policy on
--    round_access_links); judges still reach their sheet through the hash. Links made before this change have
--    no stored token and show as "made earlier" until the organiser makes a new one.
-- 2. A contest keeps one list of judges. Each round's panel is picked from it on the contest page.
--    Round panels still copy the name into round_judges, so judges' sheets and links are unchanged.

alter table round_access_links add column token text;

create table contest_judges (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references contests (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  created_at timestamptz not null default now()
);

create unique index contest_judges_one_name on contest_judges (contest_id, lower(btrim(name)));
create index contest_judges_contest_idx on contest_judges (contest_id);

alter table contest_judges enable row level security;

create policy "organiser manages judge list" on contest_judges
  for all to authenticated using (owns_contest(contest_id)) with check (owns_contest(contest_id));

grant select, insert, update, delete on contest_judges to authenticated;
