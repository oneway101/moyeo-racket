-- 지금까지의 게임 기록으로 시드와 순번 정하기, 대진표 미리 보기. 시드는 대진표가 자동으로 만들어질 때마다 다시 고른다.
-- 운영진이 대진표 손보기에서 다시 만들면 그때 고른 시드를 그대로 쓴다.

alter table public.meetings add column seeds_by_hand boolean not null default false;
-- 시드인지 아닌지만 적던 칸을 몇 번 시드인지로 바꾼다. 시드가 아니면 비어 있다
alter table public.game_players
  alter column seed drop default,
  alter column seed drop not null,
  alter column seed type int using case when seed then 1 end;
alter table public.game_players add check (seed > 0);

-- 대진표에 든 사람의 순번. 같은 클럽의 다른 모임에서 적은 점수로 승률, 게임당 득실차 순이다. 취소했거나 대진표를 끈 모임의 점수는 세지 않는다.
-- 기록이 없는 회원과 게스트가 그 뒤에 모임마다 다르게 섞이고, 그날 더한 사람이 이름순으로 맨 뒤다. 언제 불러도 순서가 같아야 미리 본 대로 만들어진다
create function public.rank_people(p_meeting uuid) returns table (person text, no int, played int, won int)
language sql stable security definer set search_path = public as $$
  select me.person,
    row_number() over (order by me.person like 'add:%', r.won::numeric / r.played desc nulls last, r.diff desc nulls last,
      case when me.person like 'add:%' then me.name end collate "C", md5(p_meeting || me.person))::int,
    coalesce(r.played, 0), coalesce(r.won, 0)
  from game_players me left join (
    select t.person, count(*)::int as played, (count(*) filter (where t.mine > t.theirs))::int as won, avg(t.mine - t.theirs) as diff
    from meetings now_ join meetings m on m.club_id = now_.club_id and m.id <> now_.id and m.games_on and m.canceled_at is null
    join games g on g.meeting_id = m.id and g.sa is not null
    cross join lateral (values (g.a1, g.sa, g.sb), (g.a2, g.sa, g.sb), (g.b1, g.sb, g.sa), (g.b2, g.sb, g.sa)) t (person, mine, theirs)
    where now_.id = p_meeting group by t.person
  ) r on r.person = me.person and me.user_id is not null
  where me.meeting_id = p_meeting
$$;

-- 0011과 같다. 번호를 무작위로 뽑지 않고 시드는 시드 순서로, 나머지는 순번대로 준다
create or replace function public.build_draw(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from games where meeting_id = p_meeting;
  update game_players set grp = null, slot = null where meeting_id = p_meeting;
  select count(*) into n from game_players where meeting_id = p_meeting and not out;
  if n < 4 then return; end if;

  -- 먼저 '조-번호'로 적어 두고 라운드에 놓는다. 여러 조면 번갈아 놓는다
  insert into games (meeting_id, grp, no, a1, a2, b1, b2)
  select p_meeting, d.grp, row_number() over (order by t.i, d.grp),
    d.grp || '-' || substr(t.g, 1, 1), d.grp || '-' || substr(t.g, 2, 1), d.grp || '-' || substr(t.g, 3, 1), d.grp || '-' || substr(t.g, 4, 1)
  from draw_groups(n) d, unnest(draw_table(d.size)) with ordinality t (g, i);
  perform pack_games(p_meeting);

  -- 1번 시드부터 순서대로 표의 시드 번호를 받는다. 여러 조면 1번은 1조, 2번은 2조처럼 돌아가며 들어간다.
  -- 늦게 오는 사람은 첫 라운드에 쉬는 번호가 있으면 먼저 받고, 나머지는 순번대로 남은 번호를 받는다
  with slots as (
    select d.grp, i as slot, substr('123456789ABCDEFG', i, 1) as mark, nullif(position(substr('123456789ABCDEFG', i, 1) in draw_seeds(d.size)), 0) as seed_no
    from draw_groups(n) d, generate_series(1, d.size) i
  ), people as (
    select p.person, p.seed, p.late_time, r.no from game_players p join rank_people(p_meeting) r using (person) where p.meeting_id = p_meeting and not p.out
  ), seeds as (
    select person, row_number() over (order by seed, no) as rn from people where seed is not null
  ), seed_slots as (
    select grp, slot, row_number() over (order by seed_no, grp) as rn from slots where seed_no is not null
  ), taken as (
    select p.person, s.grp, s.slot from seeds p join seed_slots s using (rn)
  ), rest_slots as (
    select s.grp, s.slot, (select min(g.round) from games g where g.meeting_id = p_meeting and s.grp || '-' || s.mark in (g.a1, g.a2, g.b1, g.b2)) as first_round
    from slots s where not exists (select 1 from taken t where t.grp = s.grp and t.slot = s.slot)
  ), late as (
    select l.person, s.grp, s.slot
    from (select person, row_number() over (order by late_time desc, no) as rn from people where seed is null and late_time is not null) l
    join (select grp, slot, row_number() over (order by first_round desc, slot, grp) as rn from rest_slots where first_round > 1) s using (rn)
  ), rest as (
    select r.person, s.grp, s.slot
    from (select p.person, row_number() over (order by p.no) as rn from people p where p.seed is null and not exists (select 1 from late l where l.person = p.person)) r
    join (select x.grp, x.slot, row_number() over (order by x.slot, x.grp) as rn from rest_slots x where not exists (select 1 from late l where l.grp = x.grp and l.slot = x.slot)) s using (rn)
  )
  update game_players p set grp = x.grp, slot = x.slot
  from (select * from taken union all select * from late union all select * from rest) x
  where p.meeting_id = p_meeting and p.person = x.person;

  update games g set a1 = who.names[1], a2 = who.names[2], b1 = who.names[3], b2 = who.names[4]
  from (
    select g2.id, array(
      select p.person from unnest(array[g2.a1, g2.a2, g2.b1, g2.b2]) with ordinality t (mark, i)
      join game_players p on p.meeting_id = p_meeting and p.grp || '-' || substr('123456789ABCDEFG', p.slot, 1) = t.mark order by t.i
    ) as names
    from games g2 where g2.meeting_id = p_meeting
  ) who where g.id = who.id;
end $$;

-- 다른 모임에서 4게임 이상 치고 절반 이상 이긴 회원을 순번대로 1번 시드부터 정한다.
-- 잘 치는 사람끼리 파트너가 되지 않게 하려는 것이라, 자리가 남아도 절반을 못 이긴 사람은 시드로 두지 않는다
create function public.pick_seeds(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update game_players set seed = null where meeting_id = p_meeting and seed is not null;
  select count(*) into n from game_players where meeting_id = p_meeting and not out;
  if n < 6 then return; end if;
  update game_players p set seed = best.seed_no
  from (
    select r.person, row_number() over (order by r.no) as seed_no
    from rank_people(p_meeting) r join game_players me on me.meeting_id = p_meeting and me.person = r.person and not me.out
    where r.played >= 4 and r.won * 2 >= r.played
  ) best
  where p.meeting_id = p_meeting and p.person = best.person and best.seed_no <= (select sum(length(draw_seeds(size))) from draw_groups(n));
end $$;

-- 0011과 같다. 만들기 전에 시드를 고른다
create or replace function public.ensure_draw(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; made boolean; seated_ text[]; had text[];
begin
  select * into m from meetings where id = p_meeting for update;
  if m.id is null or not m.games_on or m.canceled_at is not null or now() < m.closes_at then return; end if;
  made := exists (select 1 from game_players where meeting_id = p_meeting);
  if made and (now() >= m.at or exists (select 1 from games where meeting_id = p_meeting and sa is not null)) then return; end if;

  perform process_close(p_meeting);
  select coalesce(array_agg(s.person order by s.person), '{}') into seated_ from seated_people(p_meeting) s where s.seated;
  if m.min_people is not null and cardinality(seated_) < m.min_people then return; end if;
  select coalesce(array_agg(person order by person), '{}') into had from game_players where meeting_id = p_meeting and person not like 'add:%';
  if made and seated_ = had then return; end if;

  delete from game_players where meeting_id = p_meeting and person not like 'add:%' and person <> all (seated_);
  insert into game_players (meeting_id, person, user_id, name, nick, late_time)
  select p_meeting, v.user_id::text, v.user_id, v.name, v.nick, case when v.choice = 'late' then coalesce(v.late_time, '') end
  from votes v where v.meeting_id = p_meeting and v.user_id::text = any (seated_)
  on conflict (meeting_id, person) do nothing;
  insert into game_players (meeting_id, person, name, guest_of)
  select p_meeting, 'guest:' || g.host_id, g.name, coalesce(p.name, g.host_name)
  from guests g left join profiles p on p.id = g.host_id where g.meeting_id = p_meeting and 'guest:' || g.host_id = any (seated_)
  on conflict (meeting_id, person) do nothing;
  -- 운영진이 직접 고른 시드는 그대로 둔다
  if not m.seeds_by_hand then perform pick_seeds(p_meeting); end if;
  perform build_draw(p_meeting);
end $$;

-- 만들어진 대진표. 미리 본 것과 만든 것을 견주려고 쓴다. 그날 더한 사람은 만들 때마다 id가 달라서 이름으로 적는다
create function public.draw_result(p_meeting uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('group', g.grp, 'round', g.round, 'court', g.court, 'a', jsonb_build_array(k.a1, k.a2), 'b', jsonb_build_array(k.b1, k.b2)) order by g.round, g.court), '[]')
  from games g cross join lateral (
    select max(key) filter (where person = g.a1) as a1, max(key) filter (where person = g.a2) as a2, max(key) filter (where person = g.b1) as b1, max(key) filter (where person = g.b2) as b2
    from (select person, case when person like 'add:%' then 'add:' || name else person end as key from game_players where meeting_id = p_meeting) p
  ) k where g.meeting_id = p_meeting
$$;

-- 0011과 같다. seed는 몇 번 시드인지이고, 운영진이 시드를 직접 골랐다고 적어 둔다.
-- p_seen은 미리 본 대진표다. 그사이 참석자나 기록이 바뀌어 다르게 만들어지면 그만둔다
drop function public.remake_draw(uuid, jsonb);
create function public.remake_draw(p_meeting uuid, p_people jsonb, p_seen jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; n int; seeds int; seeds_max int;
begin
  select * into m from meetings where id = p_meeting for update;
  if m.id is null or not is_admin(m.club_id) then perform fail('운영진만 할 수 있어요'); end if;
  if not m.games_on or m.canceled_at is not null or now() < m.closes_at then perform fail('투표가 마감된 뒤에 손볼 수 있어요'); end if;
  if jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people) > 1000 then perform fail('다시 시도해 주세요'); end if;

  update game_players g set out = coalesce((x->>'out')::boolean, false),
    seed = case when not coalesce((x->>'out')::boolean, false) then (x->>'seed')::int end
  from jsonb_array_elements(p_people) x where g.meeting_id = p_meeting and g.person = x->>'person';
  if exists (select 1 from jsonb_array_elements(p_people) x
             where x->>'person' is null and char_length(btrim(coalesce(x->>'name', ''))) not between 1 and 10) then
    perform fail('이름은 1자 이상 10자 이하로 적어 주세요');
  end if;
  insert into game_players (meeting_id, person, name, seed)
  select p_meeting, 'add:' || gen_random_uuid(), btrim(x->>'name'), (x->>'seed')::int
  from jsonb_array_elements(p_people) x where x->>'person' is null and not coalesce((x->>'out')::boolean, false);

  select count(*), count(*) filter (where seed is not null) into n, seeds from game_players where meeting_id = p_meeting and not out;
  if n < 4 then perform fail('4명부터 만들 수 있어요'); end if;
  select sum(length(draw_seeds(size))) into seeds_max from draw_groups(n);
  if seeds > seeds_max then perform fail('시드가 너무 많아요'); end if;
  update meetings set seeds_by_hand = true where id = p_meeting;
  perform build_draw(p_meeting);
  if p_seen is not null and p_seen <> draw_result(p_meeting) then perform fail('그사이 참석자나 기록이 바뀌었어요. 바뀐 대진표를 다시 확인해 주세요'); end if;
end $$;

-- 저장하지 않고 미리 보기. 진짜로 만들어 본 뒤 모두 되돌리므로 정하기를 눌렀을 때와 똑같다
create function public.preview_draw(p_meeting uuid, p_people jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare made jsonb;
begin
  begin
    perform remake_draw(p_meeting, p_people);
    made := draw_result(p_meeting);
    raise exception using errcode = 'MR001';
  exception when sqlstate 'MR001' then null;
  end;
  return made;
end $$;

-- 손보기에서 보여줄 순번과 지난 기록
create function public.draw_records(p_meeting uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from meetings where id = p_meeting and is_admin(club_id)) then perform fail('운영진만 할 수 있어요'); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('person', person, 'no', no, 'played', played, 'won', won)), '[]') from rank_people(p_meeting));
end $$;

revoke execute on function public.pick_seeds(uuid), public.rank_people(uuid), public.draw_result(uuid),
  public.remake_draw(uuid, jsonb, jsonb), public.preview_draw(uuid, jsonb), public.draw_records(uuid) from public, anon, authenticated;
grant execute on function public.remake_draw(uuid, jsonb, jsonb), public.preview_draw(uuid, jsonb), public.draw_records(uuid) to authenticated;
