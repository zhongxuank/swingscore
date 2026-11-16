-- Judges see dancer names too (the sheet's Names toggle). Before this, only the emcee link got names.
-- Same load_access as 20261113120000, with one line changed.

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
      'id', judge.id, 'name', judge.name, 'assignment', judge.assignment, 'isChief', judge.is_chief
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
