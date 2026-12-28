-- Swingscore: the judge's result review. After the chief judge decides a role's cut (prelims) or the organiser
-- publishes the placements (finals), each judge link can load who got through and every judge's mark or placing.
-- Raw scores never leave the database: only marks (Yes, Alt 1 to 3, No) and placings (1st, 2nd, ...).
-- Practice judges see their own marks next to everyone else's, but nobody else sees a practice judge's marks.
-- Run this once in the Supabase SQL editor, after 20261228090000_mock_judges.sql.

create function load_review(token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  link round_access_links;
  rnd rounds;
  me round_judges;
  decided contest_dancer_role[];
begin
  link := link_for_token(token);
  if link.id is null or link.kind <> 'judge' then return null; end if;
  select * into me from round_judges where id = link.judge_id;
  select * into rnd from rounds where id = link.round_id;

  if rnd.kind = 'callback' then
    -- Only the roles this judge scored whose cut is decided.
    select coalesce(array_agg(c.role), '{}') into decided from round_cuts c
    where c.round_id = rnd.id and c.role = any (judge_roles(me.assignment));
    if cardinality(decided) = 0 then return null; end if;

    return jsonb_build_object(
      'kind', 'callback',
      'roles', to_jsonb(decided),
      'judges', coalesce((
        select jsonb_agg(jsonb_build_object('id', j.id, 'name', j.name, 'isChief', j.is_chief, 'isYou', j.id = me.id, 'isMock', j.is_mock) order by j.is_chief desc, j.created_at)
        from round_judges j where j.round_id = rnd.id and (not j.is_mock or j.id = me.id)
      ), '[]'::jsonb),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'competitorId', r.competitor_id, 'bib', cc.bib, 'name', cc.name, 'role', r.role,
          'rank', r.rank, 'status', r.status, 'alternateOrder', r.alternate_order
        ) order by r.role, r.rank)
        from round_results r join contest_competitors cc on cc.id = r.competitor_id
        where r.round_id = rnd.id and r.role = any (decided)
      ), '[]'::jsonb),
      -- Each submitted judge's mark per dancer, from their own ranking and the round's Yes and Alternate counts.
      'marks', coalesce((
        select jsonb_agg(jsonb_build_object('judgeId', m.judge_id, 'competitorId', m.competitor_id, 'mark',
          case when m.pos <= rnd.yes_count then 'yes'
               when m.pos <= rnd.yes_count + rnd.alt_count then 'alt' || least(m.pos - rnd.yes_count, 3)
               else 'no' end))
        from (
          select cs.judge_id, cs.competitor_id,
            row_number() over (partition by cs.judge_id, cc.role order by cs.tenths desc, cc.bib) as pos
          from callback_scores cs
          join contest_competitors cc on cc.id = cs.competitor_id
          join round_judges j on j.id = cs.judge_id
          where cs.round_id = rnd.id and cs.tenths is not null and cc.role = any (decided)
            and (not j.is_mock or j.id = me.id)
            and exists (select 1 from sheet_submissions s where s.judge_id = cs.judge_id and s.role = cc.role)
            and exists (select 1 from round_heat_slots h where h.round_id = rnd.id and h.competitor_id = cs.competitor_id and not h.redancer)
        ) m
      ), '[]'::jsonb)
    );
  end if;

  -- Finals: only once the placements are published.
  if not exists (select 1 from final_round_placements p where p.round_id = rnd.id) then return null; end if;
  return jsonb_build_object(
    'kind', 'final',
    'judges', coalesce((
      select jsonb_agg(jsonb_build_object('id', j.id, 'name', j.name, 'isChief', j.is_chief, 'isYou', j.id = me.id, 'isMock', j.is_mock,
        'counts', not j.is_mock and (not j.is_chief or rnd.chief_judge_counts)) order by j.is_chief, j.created_at)
      from round_judges j where j.round_id = rnd.id and (not j.is_mock or j.id = me.id)
    ), '[]'::jsonb),
    'couples', coalesce((
      select jsonb_agg(jsonb_build_object(
        'coupleId', fc.id, 'place', p.place,
        'leaderBib', l.bib, 'leaderName', l.name, 'followerBib', f.bib, 'followerName', f.name
      ) order by p.place)
      from final_couples fc
      join final_round_placements p on p.couple_id = fc.id
      join contest_competitors l on l.id = fc.leader_id
      join contest_competitors f on f.id = fc.follower_id
      where fc.round_id = rnd.id
    ), '[]'::jsonb),
    'placings', coalesce((
      select jsonb_agg(jsonb_build_object('judgeId', o.judge_id, 'coupleId', o.couple_id, 'place', o.pos))
      from (
        select fs.judge_id, fs.couple_id, row_number() over (partition by fs.judge_id order by fs.tenths desc) as pos
        from final_scores fs join round_judges j on j.id = fs.judge_id
        where fs.round_id = rnd.id and fs.tenths is not null and (not j.is_mock or j.id = me.id)
          and exists (select 1 from final_submissions s where s.judge_id = fs.judge_id)
      ) o
    ), '[]'::jsonb)
  );
end;
$$;

grant execute on function load_review(text) to anon, authenticated;
