-- Swingscore: practice ("mock") judges. They get a private link, score and submit like anyone else, but their
-- scores never count: the chief judge's combined ranking leaves them out, and the cut never waits for them.
-- Run this once in the Supabase SQL editor, after 20261116090000_judge_names.sql.
-- Changes: a new is_mock column; load_round_scores and decide_cut ignore practice judges; load_access tells a
-- judge's sheet whether it is a practice sheet.

alter table round_judges add column is_mock boolean not null default false;
alter table round_judges add constraint round_judges_chief_not_mock check (not (is_chief and is_mock));

-- Everything the chief judge needs to combine a callback round: the panel, who has submitted, and every score.
create or replace function load_round_scores(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  link round_access_links;
  judge round_judges;
begin
  link := link_for_token(token);
  if link.id is null or link.kind <> 'judge' then return null; end if;
  select * into judge from round_judges where id = link.judge_id;
  if not judge.is_chief then return null; end if;
  return jsonb_build_object(
    'judges', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'name', j.name, 'assignment', j.assignment, 'isChief', j.is_chief))
      from round_judges j where j.round_id = link.round_id and not j.is_mock), '[]'::jsonb),
    'submissions', coalesce((select jsonb_agg(jsonb_build_object('judgeId', s.judge_id, 'role', s.role))
      from sheet_submissions s join round_judges j on j.id = s.judge_id where s.round_id = link.round_id and not j.is_mock), '[]'::jsonb),
    'scores', coalesce((select jsonb_agg(jsonb_build_object('judgeId', cs.judge_id, 'competitorId', cs.competitor_id, 'tenths', cs.tenths))
      from callback_scores cs join round_judges j on j.id = cs.judge_id where cs.round_id = link.round_id and cs.tenths is not null and not j.is_mock), '[]'::jsonb),
    'cuts', coalesce((select jsonb_agg(jsonb_build_object('role', c.role, 'cut', c.cut, 'alternates', c.alternates, 'decidedAt', c.decided_at))
      from round_cuts c where c.round_id = link.round_id), '[]'::jsonb)
  );
end;
$$;

-- The chief judge decides the cut for one role. Every judge scoring that role, and the chief judge, must
-- have submitted. results is a JSON array of {competitor_id, rank, points_x100, status, alternate_order},
-- computed on the chief judge's screen from the submitted scores.
create or replace function decide_cut(token text, cut_role contest_dancer_role, cut integer, alternates integer, results jsonb) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  link round_access_links;
  judge round_judges;
  rnd rounds;
  waiting integer;
  bad integer;
  advancing integer;
begin
  link := link_for_token(token);
  if link.id is null or link.kind <> 'judge' then raise exception 'This link cannot do that.' using errcode = 'P0002'; end if;
  select * into judge from round_judges where id = link.judge_id;
  select * into rnd from rounds where id = link.round_id;
  if not judge.is_chief then raise exception 'Only the chief judge can decide the cut.' using errcode = '22023'; end if;
  if rnd.kind <> 'callback' then raise exception 'Only callback rounds have a cut.' using errcode = '22023'; end if;

  select count(*) into waiting from round_judges j
  where j.round_id = rnd.id and not j.is_mock and cut_role = any (judge_roles(j.assignment))
    and not exists (select 1 from sheet_submissions s where s.judge_id = j.id and s.role = cut_role);
  if waiting > 0 then
    raise exception '% judges have not submitted yet.', waiting using errcode = '22023';
  end if;

  -- Every entry must be a dancer judged in this round, in this role, listed once.
  select count(*) into bad from jsonb_to_recordset(results) as r(competitor_id uuid)
  where not exists (
    select 1 from round_heat_slots s join contest_competitors cc on cc.id = s.competitor_id
    where s.round_id = rnd.id and s.competitor_id = r.competitor_id and not s.redancer and cc.role = cut_role
  );
  if bad > 0 then raise exception 'The results list someone who was not judged in this role.' using errcode = '22023'; end if;
  if (select count(distinct s.competitor_id) from round_heat_slots s join contest_competitors cc on cc.id = s.competitor_id
      where s.round_id = rnd.id and not s.redancer and cc.role = cut_role)
     <> (select count(distinct r.competitor_id) from jsonb_to_recordset(results) as r(competitor_id uuid))
     or jsonb_array_length(results) <> (select count(distinct r.competitor_id) from jsonb_to_recordset(results) as r(competitor_id uuid)) then
    raise exception 'The results must list every judged dancer once.' using errcode = '22023';
  end if;
  select count(*) into advancing from jsonb_to_recordset(results) as r(status callback_result_status) where r.status = 'advancing';
  if advancing <> cut then raise exception 'The cut does not match the results.' using errcode = '22023'; end if;

  delete from round_results where round_id = rnd.id and role = cut_role;
  insert into round_results (round_id, competitor_id, role, rank, points_x100, status, alternate_order)
  select rnd.id, r.competitor_id, cut_role, r.rank, r.points_x100, r.status, r.alternate_order
  from jsonb_to_recordset(results) as r(competitor_id uuid, rank integer, points_x100 integer, status callback_result_status, alternate_order integer);

  insert into round_cuts (round_id, role, cut, alternates) values (rnd.id, cut_role, cut, alternates)
  on conflict (round_id, role) do update set cut = excluded.cut, alternates = excluded.alternates, decided_at = now();

  if (select count(*) from round_cuts where round_id = rnd.id) = 2 then
    update rounds set status = 'complete' where id = rnd.id;
  end if;
  return 'decided';
end;
$$;

create or replace function load_access(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  link round_access_links;
  rnd rounds;
  judge round_judges;
  roles contest_dancer_role[];
begin
  link := link_for_token(token);
  if link.id is null then return null; end if;
  select * into rnd from rounds where id = link.round_id;
  if link.kind = 'judge' then
    select * into judge from round_judges where id = link.judge_id;
  end if;
  if link.kind = 'judge' and rnd.kind = 'callback' then
    roles := judge_roles(judge.assignment);
  else
    roles := array['leader', 'follower']::contest_dancer_role[];
  end if;

  return jsonb_build_object(
    'kind', link.kind,
    'contest', (select jsonb_build_object('id', c.id, 'name', c.name) from contests c where c.id = rnd.contest_id),
    'round', jsonb_build_object(
      'id', rnd.id, 'stage', rnd.stage, 'kind', rnd.kind, 'status', rnd.status, 'position', rnd.position,
      'yesCount', rnd.yes_count, 'altCount', rnd.alt_count, 'maxPerHeat', rnd.max_per_heat,
      'chiefJudgeCounts', rnd.chief_judge_counts
    ),
    'judge', case when judge.id is null then null else jsonb_build_object(
      'id', judge.id, 'name', judge.name, 'assignment', judge.assignment, 'isChief', judge.is_chief, 'isMock', judge.is_mock
    ) end,
    'roles', to_jsonb(roles),
    'competitors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', cc.id, 'bib', cc.bib, 'role', cc.role,
        'name', cc.name
      ))
      from contest_competitors cc where cc.contest_id = rnd.contest_id and cc.role = any (roles)
    ), '[]'::jsonb),
    'heats', coalesce((
      select jsonb_agg(jsonb_build_object(
        'role', s.role, 'heatNumber', s.heat_number, 'slot', s.slot, 'competitorId', s.competitor_id, 'redancer', s.redancer
      ))
      from round_heat_slots s where s.round_id = rnd.id and s.role = any (roles)
    ), '[]'::jsonb),
    'scores', coalesce((
      select jsonb_agg(jsonb_build_object('competitorId', cs.competitor_id, 'tenths', cs.tenths, 'clientAt', cs.client_at))
      from callback_scores cs where link.kind = 'judge' and cs.judge_id = link.judge_id and cs.tenths is not null
    ), '[]'::jsonb),
    'submitted', coalesce((
      select jsonb_agg(ss.role) from sheet_submissions ss where link.kind = 'judge' and ss.judge_id = link.judge_id
    ), '[]'::jsonb),
    'couples', coalesce((
      select jsonb_agg(jsonb_build_object('id', fc.id, 'number', fc.couple_number, 'leaderId', fc.leader_id, 'followerId', fc.follower_id) order by fc.couple_number)
      from final_couples fc where fc.round_id = rnd.id
    ), '[]'::jsonb),
    'finalScores', coalesce((
      select jsonb_agg(jsonb_build_object('coupleId', fs.couple_id, 'tenths', fs.tenths, 'clientAt', fs.client_at))
      from final_scores fs where link.kind = 'judge' and fs.judge_id = link.judge_id and fs.tenths is not null
    ), '[]'::jsonb),
    'finalSubmitted', link.kind = 'judge' and exists (select 1 from final_submissions where judge_id = link.judge_id),
    -- Stored results only, and only for the emcee.
    'cuts', case when link.kind = 'emcee' then coalesce((
      select jsonb_agg(jsonb_build_object('role', c.role, 'cut', c.cut, 'alternates', c.alternates)) from round_cuts c where c.round_id = rnd.id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'results', case when link.kind = 'emcee' then coalesce((
      select jsonb_agg(jsonb_build_object('competitorId', r.competitor_id, 'role', r.role, 'rank', r.rank, 'status', r.status, 'alternateOrder', r.alternate_order))
      from round_results r where r.round_id = rnd.id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'placements', case when link.kind = 'emcee' then coalesce((
      select jsonb_agg(jsonb_build_object('coupleId', p.couple_id, 'place', p.place) order by p.place) from final_round_placements p where p.round_id = rnd.id
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;
