-- 지금까지의 게임 기록으로 시드 정하기. 대진표가 자동으로 만들어질 때마다 다시 고른다.
-- 운영진이 대진표 손보기에서 다시 만들면 그때 고른 시드를 그대로 쓴다.

alter table public.meetings add column seeds_by_hand boolean not null default false;

-- 같은 클럽의 다른 모임에서 4게임 이상 치고 절반 이상 이긴 회원을 승률, 게임당 득실차 순으로 고른다.
-- 잘 치는 사람끼리 파트너가 되지 않게 하려는 것이라, 자리가 남아도 절반을 못 이긴 사람은 시드로 두지 않는다.
-- 기록이 없는 사람과 게스트, 그날 더한 사람은 고르지 않는다. 취소했거나 대진표를 끈 모임의 점수는 세지 않는다
create function public.pick_seeds(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n int; seeds_max int; club uuid;
begin
  update game_players set seed = false where meeting_id = p_meeting and seed;
  select club_id into club from meetings where id = p_meeting;
  select count(*) into n from game_players where meeting_id = p_meeting and not out;
  if n < 6 then return; end if;
  select sum(length(draw_seeds(size))) into seeds_max from draw_groups(n);
  update game_players p set seed = true
  from (
    select t.person
    from meetings m
    join games g on g.meeting_id = m.id and g.sa is not null
    cross join lateral (values (g.a1, g.sa, g.sb), (g.a2, g.sa, g.sb), (g.b1, g.sb, g.sa), (g.b2, g.sb, g.sa)) t (person, mine, theirs)
    join game_players me on me.meeting_id = p_meeting and me.person = t.person and me.user_id is not null and not me.out
    where m.club_id = club and m.id <> p_meeting and m.games_on and m.canceled_at is null
    group by t.person
    having count(*) >= 4 and count(*) filter (where t.mine > t.theirs) * 2 >= count(*)
    order by avg((t.mine > t.theirs)::int) desc, avg(t.mine - t.theirs) desc, random()
    limit seeds_max
  ) best
  where p.meeting_id = p_meeting and p.person = best.person;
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

-- 0011과 같다. 운영진이 시드를 직접 골랐다고 적어 둔다
create or replace function public.remake_draw(p_meeting uuid, p_people jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; n int; seeds int; seeds_max int;
begin
  select * into m from meetings where id = p_meeting for update;
  if m.id is null or not is_admin(m.club_id) then perform fail('운영진만 할 수 있어요'); end if;
  if not m.games_on or m.canceled_at is not null or now() < m.closes_at then perform fail('투표가 마감된 뒤에 손볼 수 있어요'); end if;
  if jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people) > 1000 then perform fail('다시 시도해 주세요'); end if;

  update game_players g set out = coalesce((x->>'out')::boolean, false),
    seed = coalesce((x->>'seed')::boolean, false) and not coalesce((x->>'out')::boolean, false)
  from jsonb_array_elements(p_people) x where g.meeting_id = p_meeting and g.person = x->>'person';
  if exists (select 1 from jsonb_array_elements(p_people) x
             where x->>'person' is null and char_length(btrim(coalesce(x->>'name', ''))) not between 1 and 10) then
    perform fail('이름은 1자 이상 10자 이하로 적어 주세요');
  end if;
  insert into game_players (meeting_id, person, name, seed)
  select p_meeting, 'add:' || gen_random_uuid(), btrim(x->>'name'), coalesce((x->>'seed')::boolean, false)
  from jsonb_array_elements(p_people) x where x->>'person' is null and not coalesce((x->>'out')::boolean, false);

  select count(*), count(*) filter (where seed) into n, seeds from game_players where meeting_id = p_meeting and not out;
  if n < 4 then perform fail('4명부터 만들 수 있어요'); end if;
  select sum(length(draw_seeds(size))) into seeds_max from draw_groups(n);
  if seeds > seeds_max then perform fail('시드가 너무 많아요'); end if;
  update meetings set seeds_by_hand = true where id = p_meeting;
  perform build_draw(p_meeting);
end $$;

revoke execute on function public.pick_seeds(uuid) from public, anon, authenticated;
