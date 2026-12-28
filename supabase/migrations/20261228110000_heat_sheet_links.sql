-- Swingscore: a public heat list link per callback round, for the competitors' group chat.
-- Run this once in the Supabase SQL editor, after 20261228090000_mock_judges.sql (any order with 20261228100000_judge_review.sql).
--
-- The link shows only the contest name, the round, and each heat's bibs, names and redancer marks.
-- It opens nothing a judge or emcee link can: no scores, no results, no panel. It is a separate table and
-- function from round_access_links, so a heat list token can never be used as a private link.
-- The token is stored as it is (not hashed) so the organiser can copy the link again at any time; it only
-- ever unlocks what is already meant to be public. Making a new link replaces the old one.

create table round_heat_sheet_links (
  round_id uuid primary key references rounds (id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{32,64}$'),
  created_at timestamptz not null default now()
);

alter table round_heat_sheet_links enable row level security;

create policy "organiser manages heat sheet links" on round_heat_sheet_links
  for all to authenticated using (owns_round(round_id)) with check (owns_round(round_id));

-- What a heat list link shows. Null when the token is wrong or replaced.
create function load_heat_sheet(token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'contest', c.name,
    'stage', r.stage,
    'heats', coalesce((
      select jsonb_agg(
        jsonb_build_object('heat_number', s.heat_number, 'role', s.role, 'slot', s.slot, 'bib', cc.bib, 'name', cc.name, 'redancer', s.redancer)
        order by s.heat_number, s.role, s.slot
      )
      from round_heat_slots s join contest_competitors cc on cc.id = s.competitor_id
      where s.round_id = r.id
    ), '[]'::jsonb)
  )
  from round_heat_sheet_links l
  join rounds r on r.id = l.round_id
  join contests c on c.id = r.contest_id
  where l.token = load_heat_sheet.token and r.kind = 'callback';
$$;

revoke all on function load_heat_sheet(text) from public;
grant execute on function load_heat_sheet(text) to anon, authenticated;
