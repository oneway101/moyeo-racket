-- 게임 기록: 모임마다 복식 대진표를 자동으로 만들고, 점수를 적으면 순위가 나온다. 순위 계산은 화면의 src/data/draw.ts가 한다.
-- 투표가 마감되면 참석이 확정된 사람으로 대진표를 만든다. 모임 시각 전이고 점수가 없으면 참석자가 바뀔 때마다 다시 만든다.
-- 새 칸은 모두 기본값이 있어서, 이 파일을 먼저 적용해도 예전 화면이 그대로 돌아간다.

alter table public.meetings
  add column games_on boolean not null default false,
  add column courts int not null default 3 check (courts between 1 and 8),
  -- 코트 번호. 비어 있으면(null) 1번부터 센다. 빈 글자가 섞이면 화면에서 남는 번호로 채운다
  add column court_names text[] check (cardinality(court_names) = courts);
alter table public.templates
  add column games_on boolean not null default false,
  add column courts int not null default 3 check (courts between 1 and 8),
  add column court_names text[] check (cardinality(court_names) = courts);

-- 대진표에 든 사람. 회원과 게스트의 person은 seated_people과 같고, 그날 더한 사람은 'add:'로 시작한다
create table public.game_players (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  person text not null,
  user_id uuid references auth.users (id) on delete set null,
  -- 만들 때의 이름. 클럽에서 빠진 사람도 이름을 남긴다
  name text not null,
  nick text not null default '',
  -- 게스트면 데려온 회원의 이름
  guest_of text,
  late_time text,
  -- 운영진이 뺐는지. 오지 않은 사람이다
  out boolean not null default false,
  seed boolean not null default false,
  -- 몇 조의 몇 번인지. 뺀 사람은 비어 있다
  grp int,
  slot int,
  primary key (meeting_id, person)
);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  grp int not null,
  -- 치는 순서. 모임 안에서 1부터 센다
  no int not null,
  round int not null default 0,
  -- 몇 번째 코트인지. 1부터 센다
  court int not null default 0,
  -- 앞의 두 사람과 뒤의 두 사람이 겨룬다
  a1 text not null, a2 text not null, b1 text not null, b2 text not null,
  sa int, sb int,
  scored_by uuid references auth.users (id) on delete set null,
  scored_name text,
  scored_at timestamptz,
  unique (meeting_id, no),
  -- 6게임을 먼저 따면 이긴다. 5:5면 6:5로 끝난다
  check ((sa is null and sb is null) or (sa = 6 and sb between 0 and 5) or (sb = 6 and sa between 0 and 5))
);

alter table public.game_players enable row level security;
alter table public.games enable row level security;
create policy "모임을 볼 수 있는 사람" on public.game_players for select
  using (exists (select 1 from public.meetings m where m.id = meeting_id and public.is_member(m.club_id)));
create policy "모임을 볼 수 있는 사람" on public.games for select
  using (exists (select 1 from public.meetings m where m.id = meeting_id and public.is_member(m.club_id)));

-- ── 대진표 ──────────────────────────────────────────────────────────────

-- 인원별 대진표. 네 글자가 한 게임이고 앞 둘과 뒤 둘이 겨룬다. 10번부터는 A, B, C…로 적는다.
-- 5명부터는 모두 네 게임씩, 4명은 세 게임씩 치고 같은 파트너를 두 번 만나지 않는다. 한울 방식(2021.9.23) 표를 그대로 옮겼다
create function public.draw_table(n int) returns text[] language sql immutable as $$
  select string_to_array(case n
    when 4 then '1234 1324 1423'
    when 5 then '1234 1325 1435 1524 2345'
    when 6 then '1234 1546 2356 1425 2436 1635'
    when 7 then '1234 5617 3524 1467 2357 1625 4637'
    when 8 then '1234 5678 1357 2468 3748 1526 1638 2547'
    when 9 then '1234 5678 1957 2368 4938 1526 1789 3645 2479'
    when 10 then '1234 5678 236A 1958 3A45 2789 4A68 1379 4659 172A'
    when 11 then '1234 5678 1B9A 2368 4A57 269B 135B 498A 1728 5A6B 3947'
    when 12 then '1234 5678 9ABC 3748 295A 1B6C 1357 249B 68AC 172B 356A 498C'
    when 13 then '1234 5678 9ABC 1D25 374A 689B CD13 265A 478B 9C2D 15AB 3C67 489D'
    when 14 then '1234 5678 9ABC DE13 2457 689B 26CD 79AE 148B 5E6A 3C7B 2D89 3E45 AC1D'
    when 15 then '1234 5678 9ABC DE1F 2357 46AB 8D9E 4F5C 136B 278A 9C5E 36DF 1B8C 47EF 2A9D'
    when 16 then '1234 5678 9ABC DEFG 1357 2468 9BDF ACEG 159D 37BF 26AE 48CG 192A 5D6E 3B4C 7F8G'
  end, ' ')
$$;

-- 시드가 받는 번호. 이 번호끼리는 파트너가 되지 않는다
create function public.draw_seeds(n int) returns text language sql immutable as $$
  select case n
    when 6 then '13'
    when 7 then '15'
    when 8 then '17'
    when 9 then '148'
    when 10 then '18A'
    when 11 then '1589'
    when 12 then '238A'
    when 13 then '146B'
    when 14 then '258C'
    when 15 then '145AD'
    when 16 then '16BG7A'
    else '' end
$$;

-- 16명까지 한 조. 넘으면 되도록 똑같이 나눈다
create function public.draw_groups(n int) returns table (grp int, size int) language sql immutable as $$
  with g as (select greatest(1, ceil(n / 16.0)::int) as c)
  select i, n / c + case when i <= n % c then 1 else 0 end from g, generate_series(1, c) i
$$;

-- 아직 치지 않은 게임을 라운드와 코트에 놓는다. 순서대로 보며 같은 라운드에 겹치는 사람이 없으면 넣는다.
-- 점수가 있으면 마지막으로 점수가 적힌 라운드까지는 그대로 두고 그 뒤만 다시 놓는다
create function public.pack_games(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c int; r int; k int; busy text[]; g games;
begin
  select courts into c from meetings where id = p_meeting;
  select coalesce(max(round), 0) into r from games where meeting_id = p_meeting and sa is not null;
  update games set round = 0, court = 0 where meeting_id = p_meeting and sa is null and (round > r or court > c);
  while exists (select 1 from games where meeting_id = p_meeting and round = 0) loop
    r := r + 1; k := 0; busy := '{}';
    for g in select * from games where meeting_id = p_meeting and round = 0 order by no loop
      exit when k = c;
      continue when busy && array[g.a1, g.a2, g.b1, g.b2];
      busy := busy || array[g.a1, g.a2, g.b1, g.b2];
      k := k + 1;
      update games set round = r where id = g.id;
    end loop;
    -- 조마다 코트가 붙어 있게 놓는다
    update games set court = x.rn from (
      select id, row_number() over (order by grp, no) as rn from games where meeting_id = p_meeting and round = r
    ) x where games.id = x.id;
  end loop;
end $$;

-- 대진표를 새로 만든다. 번호는 무작위로 뽑고 점수는 지워진다
create function public.build_draw(p_meeting uuid) returns void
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

  -- 시드가 시드 번호를 먼저 받는다. 늦게 오는 사람은 첫 게임이 늦은 번호를 받고, 나머지는 무작위다
  with slots as (
    select d.grp, i as slot, substr('123456789ABCDEFG', i, 1) as mark, nullif(position(substr('123456789ABCDEFG', i, 1) in draw_seeds(d.size)), 0) as seed_no
    from draw_groups(n) d, generate_series(1, d.size) i
  ), seeds as (
    select person, row_number() over (order by random()) as rn from game_players where meeting_id = p_meeting and not out and seed
  ), seed_slots as (
    select s.grp, s.slot, row_number() over (order by s.seed_no, s.grp) as rn from slots s where s.seed_no is not null
  ), taken as (
    select p.person, s.grp, s.slot from seeds p join seed_slots s using (rn)
  ), rest as (
    select p.person, row_number() over (order by (p.late_time is null), p.late_time desc, random()) as rn
    from game_players p where p.meeting_id = p_meeting and not p.out and not exists (select 1 from taken t where t.person = p.person)
  ), rest_slots as (
    select s.grp, s.slot, row_number() over (order by (
      select min(g.round) from games g where g.meeting_id = p_meeting and s.grp || '-' || s.mark in (g.a1, g.a2, g.b1, g.b2)
    ) desc, random()) as rn
    from slots s where not exists (select 1 from taken t where t.grp = s.grp and t.slot = s.slot)
  )
  update game_players p set grp = x.grp, slot = x.slot
  from (select * from taken union all select r.person, s.grp, s.slot from rest r join rest_slots s using (rn)) x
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

-- 마감된 모임의 대진표를 지금 참석자에 맞춘다. 여러 번 실행해도 참석자가 그대로면 바뀌지 않는다.
-- 모임 시각이 지났거나 점수가 하나라도 있으면 이미 있는 대진표를 건드리지 않는다. 그 뒤에는 운영진이 직접 다시 만든다
create function public.ensure_draw(p_meeting uuid) returns void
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
  perform build_draw(p_meeting);
end $$;

-- ── 설정 ────────────────────────────────────────────────────────────────

-- 코트 번호 칸. 넣지 않기로 했으면 null이다
create function public.names_of(p jsonb) returns text[] language sql immutable as $$
  select case when jsonb_typeof(p->'court_names') = 'array'
    then array(select btrim(coalesce(v, '')) from jsonb_array_elements_text(p->'court_names') with ordinality t (v, i) order by i) end
$$;

create function public.check_draw_settings(p jsonb) returns void language plpgsql as $$
declare c int := (p->>'courts')::int; names text[] := names_of(p);
begin
  if (p->>'games_on')::boolean is null then perform fail('대진표를 만들지 골라 주세요'); end if;
  if c is null or c not between 1 and 8 then perform fail('코트는 1면부터 8면까지예요'); end if;
  if names is null then return; end if;
  if cardinality(names) <> c then perform fail('코트 번호를 다시 확인해 주세요'); end if;
  if exists (select 1 from unnest(names) v where char_length(v) > 3) then perform fail('코트 번호는 3자까지 적을 수 있어요'); end if;
  if exists (select 1 from unnest(names) v where v <> '' group by v having count(*) > 1) then perform fail('같은 코트 번호가 있어요'); end if;
end $$;

-- 모임의 대진표 설정을 저장하고 대진표를 맞춘다. 예전 화면은 설정을 보내지 않으므로 그때는 그대로 둔다.
-- 끄면 화면에서만 사라지고 점수는 남는다. 다시 켜면 그대로 보인다
create function public.apply_draw_settings(p_meeting uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare was int;
begin
  if p ? 'games_on' then
    perform check_draw_settings(p);
    select courts into was from meetings where id = p_meeting for update;
    update meetings set games_on = (p->>'games_on')::boolean, courts = (p->>'courts')::int, court_names = names_of(p) where id = p_meeting;
    if was <> (p->>'courts')::int then perform pack_games(p_meeting); end if;
  end if;
  perform ensure_draw(p_meeting);
end $$;

create function public.set_draw(p_meeting uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select club_id into c from meetings where id = p_meeting;
  if c is null or not is_admin(c) then perform fail('운영진만 할 수 있어요'); end if;
  if not p ? 'games_on' then perform fail('대진표를 만들지 골라 주세요'); end if;
  perform apply_draw_settings(p_meeting, p);
end $$;

-- ── 점수와 손보기 ───────────────────────────────────────────────────────

-- 대진표에 든 회원과 운영진이 적고 고친다. 마지막에 적은 사람의 이름이 남는다
create function public.set_score(p_game uuid, p_sa int, p_sb int) returns void
language plpgsql security definer set search_path = public as $$
declare g games; m meetings;
begin
  select * into g from games where id = p_game;
  if g.id is null then perform fail('대진표가 새로 만들어졌어요. 다시 확인하고 적어 주세요'); end if;
  -- 대진표를 다시 만드는 일과 겹치지 않게 모임부터 잡는다
  select * into m from meetings where id = g.meeting_id for update;
  if not is_member(m.club_id) then perform fail('모임을 찾지 못했어요'); end if;
  if not is_admin(m.club_id) and not exists (
    select 1 from game_players where meeting_id = m.id and user_id = auth.uid() and not out) then
    perform fail('대진표에 있는 사람과 운영진만 적을 수 있어요');
  end if;
  if not m.games_on or m.canceled_at is not null or now() < m.closes_at then perform fail('지금은 점수를 적을 수 없어요'); end if;
  if now() < m.at - interval '1 hour' then perform fail('점수는 모임 한 시간 전부터 적을 수 있어요'); end if;
  if not coalesce((p_sa = 6 and p_sb between 0 and 5) or (p_sb = 6 and p_sa between 0 and 5), false) then
    perform fail('이긴 팀은 6점, 진 팀은 0점부터 5점까지예요');
  end if;
  update games set sa = p_sa, sb = p_sb, scored_by = auth.uid(), scored_name = my_name(), scored_at = now() where id = p_game;
  if not found then perform fail('대진표가 새로 만들어졌어요. 다시 확인하고 적어 주세요'); end if;
end $$;

-- 운영진의 대진표 손보기. p_people은 [{person, out, seed}]이고, 새로 더하는 사람은 person 없이 name을 보낸다. 점수는 지워진다
create function public.remake_draw(p_meeting uuid, p_people jsonb) returns void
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
  perform build_draw(p_meeting);
end $$;

-- ── 원래 있던 함수에 대진표 더하기 ──────────────────────────────────────
-- 아래 함수들은 대진표 부분만 더했고 나머지는 전과 같다

-- 0002와 같다. 마감하면 대진표를 만든다
create or replace function public.close_now(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings;
begin
  select * into m from meetings where id = p_meeting;
  if m.id is null or not is_admin(m.club_id) then perform fail('운영진만 할 수 있어요'); end if;
  if meeting_status(m) <> 'open' then perform fail('진행 중인 모임만 마감할 수 있어요'); end if;
  update meetings set closes_at = now(), close_rule = 'custom' where id = p_meeting;
  perform process_close(p_meeting);
  perform ensure_draw(p_meeting);
end $$;

create or replace function public.run_close_process(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select club_id into c from meetings where id = p_meeting;
  if c is null or not is_admin(c) then perform fail('운영진만 할 수 있어요'); end if;
  perform process_close(p_meeting);
  perform ensure_draw(p_meeting);
end $$;

create or replace function public.admin_cancel(p_meeting uuid, p_user uuid, p_guest boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; v votes; g guests; host text;
begin
  select * into m from meetings where id = p_meeting;
  if m.id is null or not is_admin(m.club_id) then perform fail('운영진만 할 수 있어요'); end if;
  if meeting_status(m) = 'ready' then perform fail('아직 투표가 시작되지 않았어요'); end if;
  if p_guest then
    delete from guests where meeting_id = p_meeting and host_id = p_user returning * into g;
    if g.host_id is null then return; end if;
    select name into host from profiles where id = p_user;
    if meeting_status(m) = 'closed' then
      insert into cancellations (meeting_id, user_id, is_guest, name, guest_of) values (p_meeting, p_user, true, g.name, coalesce(host, g.host_name));
    end if;
  else
    delete from votes where meeting_id = p_meeting and user_id = p_user returning * into v;
    if v.user_id is null then return; end if;
    if meeting_status(m) = 'closed' then
      insert into cancellations (meeting_id, user_id, is_guest, name, nick) values (p_meeting, p_user, false, v.name, v.nick);
    end if;
  end if;
  -- 마감 뒤에 빈자리가 생기면 대기 중인 회원이 먼저(순번 계산), 그다음 게스트가 들어간다
  perform process_close(p_meeting);
  perform ensure_draw(p_meeting);
end $$;

-- 0010과 같다. 취소를 되돌리면 대진표를 다시 맞춘다
create or replace function public.set_meeting_canceled(p_meeting uuid, p_canceled boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings;
begin
  select * into m from meetings where id = p_meeting for update;
  if m.id is null or not is_admin(m.club_id) then perform fail('운영진만 할 수 있어요'); end if;
  if now() < m.opens_at then perform fail('아직 투표가 시작되지 않았어요'); end if;
  if p_canceled then
    update meetings set canceled_at = coalesce(canceled_at, now()) where id = p_meeting;
  else
    update meetings set canceled_at = null where id = p_meeting;
    update votes set played = null where meeting_id = p_meeting and played is not null;
    perform ensure_draw(p_meeting);
  end if;
end $$;

-- 0006과 같다. 대진표 설정을 함께 저장한다
create or replace function public.save_meeting(p_club uuid, p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  cur meetings;
  new_id uuid;
  cap int := nullif(p->>'capacity', '')::int;
  in_cap boolean := coalesce((p->>'guest_in_capacity')::boolean, false) and nullif(p->>'capacity', '') is not null;
  new_at timestamptz := (p->>'at')::timestamptz;
  moved timestamptz;
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  if p_id is null then
    perform check_meeting_input(p);
    if (p->>'closes_at')::timestamptz <= now() then perform fail('마감 시각이 이미 지났어요'); end if;
    insert into meetings (club_id, title, at, place, capacity, min_people, open_rule, opens_at, close_rule, closes_at, guest_allowed, guest_in_capacity)
    values (p_club, btrim(p->>'title'), new_at, coalesce(p->>'place', ''), cap, nullif(p->>'min_people', '')::int,
      p->>'open_rule', (p->>'opens_at')::timestamptz, p->>'close_rule', (p->>'closes_at')::timestamptz,
      coalesce((p->>'guest_allowed')::boolean, true), in_cap)
    returning id into new_id;
    perform apply_draw_settings(new_id, p);
    return new_id;
  end if;

  select * into cur from meetings where id = p_id and club_id = p_club for update;
  if cur.id is null then perform fail('모임을 찾지 못했어요'); end if;
  if cur.opens_at <= now() and (p->>'opens_at')::timestamptz = cur.opens_at then
    -- 이미 열린 투표의 시작 시각을 그대로 두면, 모임을 뒤로 미뤄도 "14일 전부터"에 걸리지 않는다. 나머지는 똑같이 확인한다
    perform check_meeting_input(p || jsonb_build_object('opens_at', new_at - interval '14 days', 'closes_at', new_at));
    if (p->>'closes_at')::timestamptz <= cur.opens_at then perform fail('마감은 시작보다 뒤여야 해요'); end if;
    if (p->>'closes_at')::timestamptz > new_at then perform fail('마감은 모임 시각보다 늦을 수 없어요'); end if;
  else
    perform check_meeting_input(p);
  end if;
  -- 이미 참석이 확정된 인원보다 적게는 정원을 정할 수 없다
  if cap is not null and cap is distinct from cur.capacity and cap < seated_count(p_id) then
    perform fail('이미 참석이 확정된 인원보다 적게 정할 수 없어요');
  end if;
  -- 게스트가 등록된 모임은 정원 포함 여부를 바꿀 수 없다
  if exists (select 1 from guests where meeting_id = p_id) then in_cap := cur.guest_in_capacity; end if;
  -- 시작 전 모임은 회원이 아직 모르므로 알리지 않는다
  moved := cur.moved_from;
  if new_at <> cur.at and cur.opens_at <= now() then moved := coalesce(cur.moved_from, cur.at); end if;
  update meetings set title = btrim(p->>'title'), at = new_at, place = coalesce(p->>'place', ''),
    capacity = cap, min_people = nullif(p->>'min_people', '')::int, open_rule = p->>'open_rule',
    opens_at = (p->>'opens_at')::timestamptz, close_rule = p->>'close_rule', closes_at = (p->>'closes_at')::timestamptz,
    guest_allowed = coalesce((p->>'guest_allowed')::boolean, true), guest_in_capacity = in_cap, moved_from = moved
  where id = p_id;
  perform apply_draw_settings(p_id, p);
  return p_id;
end $$;

-- 0009와 같다. 정기 모임의 대진표 설정은 앞으로 만들어지는 회차에 복사된다
create or replace function public.save_template(p_club uuid, p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
  first_ timestamptz := (p->>'first_at')::timestamptz;
  first_date date := (first_ at time zone 'Asia/Seoul')::date;
  oo interval := make_interval(secs => (p->>'open_offset_ms')::bigint / 1000.0);
  co interval := make_interval(secs => (p->>'close_offset_ms')::bigint / 1000.0);
  cap int := nullif(p->>'capacity', '')::int;
  -- 예전 화면은 아래 세 값을 보내지 않는다
  every_ int := coalesce((p->>'repeat_every')::int, 1);
  days int[] := case when jsonb_typeof(p->'weekdays') = 'array' then array(select v::int from jsonb_array_elements_text(p->'weekdays') v) end;
  -- 다른 모임과 겹쳐서 건너뛰기로 한 날짜. 이미 건너뛴 날짜에 더한다
  skips_ date[] := case when jsonb_typeof(p->'skips') = 'array' then array(select v::date from jsonb_array_elements_text(p->'skips') v) else '{}' end;
  nths_ int[] := case when jsonb_typeof(p->'nths') = 'array' then array(select v::int from jsonb_array_elements_text(p->'nths') v) end;
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  perform check_meeting_input(jsonb_build_object('title', p->>'title', 'place', p->>'place', 'capacity', p->>'capacity',
    'min_people', p->>'min_people', 'at', first_, 'opens_at', first_ - oo, 'closes_at', first_ - co));
  if coalesce(p->>'repeat', '') not in ('weekly', 'biweekly', 'monthlyDate', 'monthlyNth') or every_ not between 1 and 4
    or not coalesce(days <@ array[0, 1, 2, 3, 4, 5, 6], true) or not coalesce(nths_ <@ array[1, 2, 3, 4, 5], true) then
    perform fail('반복 방법을 골라 주세요');
  end if;
  if not occurs_on(first_date, first_date, p->>'repeat', every_, days, nths_) then
    perform fail('첫 모임 날짜가 반복 조건에 맞지 않아요');
  end if;
  if nullif(p->>'end_date', '') is not null and (p->>'end_date')::date < first_date then
    perform fail('종료일은 첫 모임보다 뒤여야 해요');
  end if;
  if p_id is null then
    insert into templates (club_id, title, first_at, repeat, repeat_every, weekdays, nths, end_date, place, capacity, min_people,
      open_rule, open_offset, close_rule, close_offset, guest_allowed, guest_in_capacity, skips)
    values (p_club, btrim(p->>'title'), first_, p->>'repeat', every_, days, nths_, nullif(p->>'end_date', '')::date,
      coalesce(p->>'place', ''), cap, nullif(p->>'min_people', '')::int, p->>'open_rule', oo, p->>'close_rule', co,
      coalesce((p->>'guest_allowed')::boolean, true), coalesce((p->>'guest_in_capacity')::boolean, false) and cap is not null, skips_)
    returning id into new_id;
  else
    -- 정기 모임을 고쳐도 이미 만들어진 모임은 바뀌지 않는다
    update templates set title = btrim(p->>'title'), first_at = first_, repeat = p->>'repeat', repeat_every = every_,
      weekdays = days, nths = nths_, end_date = nullif(p->>'end_date', '')::date,
      place = coalesce(p->>'place', ''), capacity = cap, min_people = nullif(p->>'min_people', '')::int,
      open_rule = p->>'open_rule', open_offset = oo, close_rule = p->>'close_rule', close_offset = co,
      guest_allowed = coalesce((p->>'guest_allowed')::boolean, true),
      guest_in_capacity = coalesce((p->>'guest_in_capacity')::boolean, false) and cap is not null,
      skips = array(select distinct unnest(skips || skips_))
    where id = p_id and club_id = p_club returning id into new_id;
  end if;
  -- 예전 화면은 대진표 설정을 보내지 않는다. 그때는 그대로 둔다
  if p ? 'games_on' then
    perform check_draw_settings(p);
    update templates set games_on = (p->>'games_on')::boolean, courts = (p->>'courts')::int, court_names = names_of(p)
    where id = new_id;
  end if;
  -- 등록할 때 이미 투표가 열렸어야 하는 회차가 있으면 바로 만든다
  perform create_due_meetings();
  return new_id;
end $$;

create or replace function public.create_due_meetings() returns int
language plpgsql security definer set search_path = public as $$
declare
  t templates; d date; at_ timestamptz; made int := 0;
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  for t in select * from templates loop
    -- 투표는 모임 28일 전부터 열 수 있다
    for d in select today + i from generate_series(-1, 29) i loop
      exit when t.end_date is not null and d > t.end_date;
      continue when d = any (t.skips)
        or not occurs_on(d, (t.first_at at time zone 'Asia/Seoul')::date, t.repeat, t.repeat_every, t.weekdays, t.nths);
      at_ := (d + (t.first_at at time zone 'Asia/Seoul')::time) at time zone 'Asia/Seoul';
      continue when now() < at_ - t.open_offset or now() >= at_ - t.close_offset;
      insert into meetings (club_id, title, at, place, capacity, min_people, open_rule, opens_at, close_rule, closes_at,
        guest_allowed, guest_in_capacity, template_id, occurrence, games_on, courts, court_names)
      values (t.club_id, t.title, at_, t.place, t.capacity, t.min_people, t.open_rule, at_ - t.open_offset, t.close_rule,
        at_ - t.close_offset, t.guest_allowed, t.guest_in_capacity, t.id, d, t.games_on, t.courts, t.court_names)
      on conflict (template_id, occurrence) do nothing;
      if found then made := made + 1; end if;
    end loop;
  end loop;
  return made;
end $$;

-- 0006과 같다. 1분마다 대진표를 맞춘다
create or replace function public.run_scheduled_jobs() returns void
language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  perform create_due_meetings();
  for m in select distinct g.meeting_id from guests g join meetings mt on mt.id = g.meeting_id
           where not g.admitted and mt.guest_in_capacity and mt.capacity is not null
             and mt.closes_at <= now() and mt.closes_at > now() - interval '30 days' loop
    perform process_close(m);
  end loop;
  -- 막 마감된 모임의 대진표를 만들고, 모임 전에 참석자가 바뀌었으면 다시 만든다. 여기서 생긴 문제가 알림까지 막지 않게 한다
  for m in select id from meetings where games_on and canceled_at is null and closes_at <= now() and at > now() - interval '1 day' loop
    begin
      perform ensure_draw(m);
    exception when others then
      raise warning '대진표를 만들지 못했어요: % %', m, sqlerrm;
    end;
  end loop;
  perform queue_moved_meetings();
  perform queue_notifications();
  -- 보낼 알림이 있으면 send-push 함수를 깨운다
  if exists (select 1 from notifications where sent_at is null) then
    perform net.http_post(
      url := 'https://smxozbxvylyxdatfcorb.supabase.co/functions/v1/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-dispatch-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'dispatch_secret')),
      body := '{}'::jsonb
    );
  end if;
  -- 보낸 지 30일 지난 알림 기록은 지운다
  delete from notifications where sent_at < now() - interval '30 days';
end $$;

-- ── 함수 실행 권한 ──────────────────────────────────────────────────────

revoke execute on function public.draw_table(int), public.draw_seeds(int), public.draw_groups(int), public.pack_games(uuid),
  public.build_draw(uuid), public.ensure_draw(uuid), public.names_of(jsonb), public.check_draw_settings(jsonb),
  public.apply_draw_settings(uuid, jsonb), public.set_draw(uuid, jsonb), public.set_score(uuid, int, int),
  public.remake_draw(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.set_draw(uuid, jsonb), public.set_score(uuid, int, int), public.remake_draw(uuid, jsonb) to authenticated;
