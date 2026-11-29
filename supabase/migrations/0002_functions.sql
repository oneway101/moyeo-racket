-- 모여라켓 쓰기 함수. 화면은 테이블을 직접 바꾸지 않고 이 함수들만 부른다.
-- 함수마다 누가 무엇을 할 수 있는지 다시 확인한다.

-- ── 공통 ────────────────────────────────────────────────────────────────

create function public.fail(msg text) returns void language plpgsql as $$
begin
  raise exception using message = msg, errcode = 'P0001';
end $$;

create function public.my_name() returns text
language sql stable security definer set search_path = public as $$
  select name from profiles where id = auth.uid()
$$;

create function public.new_code() returns text language plpgsql as $$
declare
  chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.clubs where code = c);
  end loop;
  return c;
end $$;

-- ── 내 이름 ─────────────────────────────────────────────────────────────

-- 실명은 처음 한 번만 정할 수 있다
create function public.set_my_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := btrim(p_name);
begin
  if auth.uid() is null then perform fail('로그인이 필요해요'); end if;
  if char_length(n) not between 1 and 10 then perform fail('이름은 1자 이상 10자 이하로 적어 주세요'); end if;
  insert into profiles (id, name) values (auth.uid(), n)
  on conflict (id) do update set name = excluded.name where profiles.name is null;
end $$;

-- ── 클럽 ────────────────────────────────────────────────────────────────

create function public.create_club(p_name text, p_nick text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if my_name() is null then perform fail('먼저 이름을 정해 주세요'); end if;
  insert into clubs (name, code, created_by) values (btrim(p_name), new_code(), auth.uid()) returning id into c;
  insert into memberships (club_id, user_id, role, status, nick) values (c, auth.uid(), 'admin', 'approved', left(btrim(coalesce(p_nick, '')), 6));
  return c;
end $$;

-- 초대 코드로 클럽을 찾는다. 가입 전이라 클럽 이름과 회원 수만 알려 준다
create function public.find_club(p_code text) returns table (id uuid, name text, member_count int)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, (select count(*)::int from memberships m where m.club_id = c.id and m.status = 'approved')
  from clubs c where c.code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'))
$$;

create function public.join_club(p_code text, p_nick text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid; cur memberships;
begin
  if my_name() is null then perform fail('먼저 이름을 정해 주세요'); end if;
  select id into c from clubs where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));
  if c is null then perform fail('클럽을 찾지 못했어요'); end if;
  select * into cur from memberships where club_id = c and user_id = auth.uid();
  if cur.status in ('pending', 'approved') then return c; end if;
  if cur.status = 'removed' then
    -- 탈퇴 처리된 사람이 다시 신청하면 승인 대기로 돌아간다. 이름은 그대로다
    update memberships set status = 'pending', role = 'member', rejoin = true, requested_at = now(),
      nick = left(btrim(coalesce(p_nick, '')), 6)
    where club_id = c and user_id = auth.uid();
  else
    insert into memberships (club_id, user_id, nick) values (c, auth.uid(), left(btrim(coalesce(p_nick, '')), 6));
  end if;
  return c;
end $$;

create function public.set_my_nick(p_club uuid, p_nick text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update memberships set nick = left(btrim(coalesce(p_nick, '')), 6)
  where club_id = p_club and user_id = auth.uid() and status = 'approved';
end $$;

-- 운영진이 혼자인 클럽에서는 그 운영진이 나갈 수 없다
create function public.leave_club(p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if is_admin(p_club) and not exists (
    select 1 from memberships where club_id = p_club and role = 'admin' and status = 'approved' and user_id <> auth.uid()
  ) then
    perform fail('운영진이 나 혼자라서 나갈 수 없어요');
  end if;
  delete from memberships where club_id = p_club and user_id = auth.uid();
end $$;

create function public.rename_club(p_club uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  update clubs set name = btrim(p_name) where id = p_club;
end $$;

create function public.regenerate_code(p_club uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text := new_code();
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  update clubs set code = c where id = p_club;
  return c;
end $$;

-- 클럽과 모든 모임, 투표 기록, 회원 명단이 함께 지워진다
create function public.delete_club(p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  delete from clubs where id = p_club;
end $$;

-- ── 회원 관리 (운영진) ──────────────────────────────────────────────────

create function public.approve_member(p_club uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  update memberships set status = 'approved' where club_id = p_club and user_id = p_user and status = 'pending';
end $$;

-- 거절하면 신청이 지워진다
create function public.reject_member(p_club uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  delete from memberships where club_id = p_club and user_id = p_user and status = 'pending';
end $$;

-- 운영진으로 지정할 수 있는 사람은 승인된 회원뿐이고, 자기 자신은 해제할 수 없다
create function public.set_member_role(p_club uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  if p_user = auth.uid() then perform fail('내 역할은 직접 바꿀 수 없어요'); end if;
  if p_role not in ('admin', 'member') then perform fail('알 수 없는 역할이에요'); end if;
  update memberships set role = p_role where club_id = p_club and user_id = p_user and status = 'approved';
end $$;

-- 운영진은 바로 탈퇴 처리할 수 없다. 이미 한 투표와 게스트는 그대로 둔다
create function public.remove_member(p_club uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  if p_user = auth.uid() then perform fail('나 자신은 탈퇴 처리할 수 없어요'); end if;
  update memberships set status = 'removed', role = 'member'
  where club_id = p_club and user_id = p_user and status = 'approved' and role = 'member';
end $$;

-- ── 모임 ────────────────────────────────────────────────────────────────

create function public.meeting_status(m meetings) returns text language sql stable as $$
  select case when now() < m.opens_at then 'ready' when now() < m.closes_at then 'open' else 'closed' end
$$;

-- 이미 참석이 확정된 인원. 정원에 포함되는 게스트 중 자리를 받은 사람도 센다
create function public.seated_count(p_meeting uuid) returns int
language sql stable security definer set search_path = public as $$
  select least(
    (select count(*) from votes where meeting_id = p_meeting and choice <> 'no'),
    coalesce((select capacity from meetings where id = p_meeting) -
      (select count(*) from guests g join meetings m on m.id = g.meeting_id
       where g.meeting_id = p_meeting and g.admitted and m.guest_in_capacity), 1000)
  )::int + (select count(*) from guests g join meetings m on m.id = g.meeting_id
            where g.meeting_id = p_meeting and g.admitted and m.guest_in_capacity)::int
$$;

create function public.check_meeting_input(p jsonb) returns void language plpgsql as $$
declare
  at_ timestamptz := (p->>'at')::timestamptz;
  open_ timestamptz := (p->>'opens_at')::timestamptz;
  close_ timestamptz := (p->>'closes_at')::timestamptz;
  cap int := nullif(p->>'capacity', '')::int;
  mn int := nullif(p->>'min_people', '')::int;
begin
  if char_length(btrim(coalesce(p->>'title', ''))) not between 1 and 50 then perform fail('제목은 1자 이상 50자 이하로 적어 주세요'); end if;
  if char_length(coalesce(p->>'place', '')) > 100 then perform fail('장소는 100자까지 적을 수 있어요'); end if;
  if cap is not null and cap not between 1 and 999 then perform fail('정원은 1명부터 999명까지예요'); end if;
  if mn is not null and cap is not null and mn > cap then perform fail('최소 인원은 정원보다 클 수 없어요'); end if;
  if open_ < at_ - interval '14 days' then perform fail('투표 시작은 모임 14일 전부터 고를 수 있어요'); end if;
  if close_ <= open_ then perform fail('마감은 시작보다 뒤여야 해요'); end if;
  if close_ > at_ then perform fail('마감은 모임 시각보다 늦을 수 없어요'); end if;
end $$;

create function public.save_meeting(p_club uuid, p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  cur meetings;
  new_id uuid;
  cap int := nullif(p->>'capacity', '')::int;
  in_cap boolean := coalesce((p->>'guest_in_capacity')::boolean, false) and nullif(p->>'capacity', '') is not null;
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  perform check_meeting_input(p);
  if p_id is null then
    if (p->>'closes_at')::timestamptz <= now() then perform fail('마감 시각이 이미 지났어요'); end if;
    insert into meetings (club_id, title, at, place, capacity, min_people, open_rule, opens_at, close_rule, closes_at, guest_allowed, guest_in_capacity)
    values (p_club, btrim(p->>'title'), (p->>'at')::timestamptz, coalesce(p->>'place', ''), cap, nullif(p->>'min_people', '')::int,
      p->>'open_rule', (p->>'opens_at')::timestamptz, p->>'close_rule', (p->>'closes_at')::timestamptz,
      coalesce((p->>'guest_allowed')::boolean, true), in_cap)
    returning id into new_id;
    return new_id;
  end if;

  select * into cur from meetings where id = p_id and club_id = p_club;
  if cur.id is null then perform fail('모임을 찾지 못했어요'); end if;
  -- 이미 참석이 확정된 인원보다 적게는 정원을 정할 수 없다
  if cap is not null and cap is distinct from cur.capacity and cap < seated_count(p_id) then
    perform fail('이미 참석이 확정된 인원보다 적게 정할 수 없어요');
  end if;
  -- 게스트가 등록된 모임은 정원 포함 여부를 바꿀 수 없다
  if exists (select 1 from guests where meeting_id = p_id) then in_cap := cur.guest_in_capacity; end if;
  update meetings set title = btrim(p->>'title'), at = (p->>'at')::timestamptz, place = coalesce(p->>'place', ''),
    capacity = cap, min_people = nullif(p->>'min_people', '')::int, open_rule = p->>'open_rule',
    opens_at = (p->>'opens_at')::timestamptz, close_rule = p->>'close_rule', closes_at = (p->>'closes_at')::timestamptz,
    guest_allowed = coalesce((p->>'guest_allowed')::boolean, true), guest_in_capacity = in_cap
  where id = p_id;
  return p_id;
end $$;

create function public.delete_meeting(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select club_id into c from meetings where id = p_meeting;
  if c is null or not is_admin(c) then perform fail('운영진만 할 수 있어요'); end if;
  delete from meetings where id = p_meeting;
end $$;

-- 마감 처리: 회원을 모두 앉히고도 자리가 남으면 대기 중인 게스트를 등록 순서대로 참석으로 바꾼다.
-- 여러 번 실행해도 결과가 같다
create function public.process_close(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; free int;
begin
  select * into m from meetings where id = p_meeting;
  if m.id is null or now() < m.closes_at or m.capacity is null or not m.guest_in_capacity then return; end if;
  free := m.capacity
    - (select count(*) from guests where meeting_id = p_meeting and admitted)
    - (select count(*) from votes where meeting_id = p_meeting and choice <> 'no');
  if free <= 0 then return; end if;
  update guests set admitted = true
  where meeting_id = p_meeting and host_id in (
    select host_id from guests where meeting_id = p_meeting and not admitted order by seq limit free
  );
end $$;

create function public.close_now(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings;
begin
  select * into m from meetings where id = p_meeting;
  if m.id is null or not is_admin(m.club_id) then perform fail('운영진만 할 수 있어요'); end if;
  if meeting_status(m) <> 'open' then perform fail('진행 중인 모임만 마감할 수 있어요'); end if;
  update meetings set closes_at = now(), close_rule = 'custom' where id = p_meeting;
  perform process_close(p_meeting);
end $$;

create function public.run_close_process(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select club_id into c from meetings where id = p_meeting;
  if c is null or not is_admin(c) then perform fail('운영진만 할 수 있어요'); end if;
  perform process_close(p_meeting);
end $$;

-- ── 투표 ────────────────────────────────────────────────────────────────

-- 마감 전인 모임에서, 그 클럽의 승인된 회원만 투표할 수 있다
create function public.open_meeting_for_me(p_meeting uuid) returns meetings
language plpgsql security definer set search_path = public as $$
declare m meetings;
begin
  select * into m from meetings where id = p_meeting;
  if m.id is null or not is_member(m.club_id) then perform fail('모임을 찾지 못했어요'); end if;
  if meeting_status(m) <> 'open' then perform fail('투표 시간이 아니에요'); end if;
  return m;
end $$;

-- "참석" 버튼. 참석이나 늦참인 사람이 다시 누르면 투표가 취소되어 미정으로 돌아간다
create function public.vote_attend(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; cur votes; nk text;
begin
  m := open_meeting_for_me(p_meeting);
  select * into cur from votes where meeting_id = p_meeting and user_id = auth.uid();
  if cur.choice in ('attend', 'late') then
    delete from votes where meeting_id = p_meeting and user_id = auth.uid();
    return;
  end if;
  select nick into nk from memberships where club_id = m.club_id and user_id = auth.uid();
  insert into votes (meeting_id, user_id, choice, name, nick) values (p_meeting, auth.uid(), 'attend', my_name(), coalesce(nk, ''))
  on conflict (meeting_id, user_id) do update set choice = 'attend', seq = nextval('vote_seq'), late_time = null,
    name = excluded.name, nick = excluded.nick;
end $$;

-- "불참" 버튼. 이미 불참인 사람이 다시 누르면 미정으로 돌아간다
create function public.vote_no(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; cur votes; nk text;
begin
  m := open_meeting_for_me(p_meeting);
  select * into cur from votes where meeting_id = p_meeting and user_id = auth.uid();
  if cur.choice = 'no' then
    delete from votes where meeting_id = p_meeting and user_id = auth.uid();
    return;
  end if;
  select nick into nk from memberships where club_id = m.club_id and user_id = auth.uid();
  insert into votes (meeting_id, user_id, choice, name, nick) values (p_meeting, auth.uid(), 'no', my_name(), coalesce(nk, ''))
  on conflict (meeting_id, user_id) do update set choice = 'no', seq = nextval('vote_seq'), late_time = null,
    name = excluded.name, nick = excluded.nick;
end $$;

-- 늦참으로 바꾸거나 도착 시간을 고친다. 참석이던 사람은 순번을 유지한다
create function public.vote_late(p_meeting uuid, p_time text) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; cur votes; nk text;
begin
  m := open_meeting_for_me(p_meeting);
  if p_time !~ '^[0-2][0-9]:[0-5][0-9]$' then perform fail('도착 시간을 다시 골라 주세요'); end if;
  select * into cur from votes where meeting_id = p_meeting and user_id = auth.uid();
  if cur.choice in ('attend', 'late') then
    update votes set choice = 'late', late_time = p_time where meeting_id = p_meeting and user_id = auth.uid();
    return;
  end if;
  select nick into nk from memberships where club_id = m.club_id and user_id = auth.uid();
  insert into votes (meeting_id, user_id, choice, late_time, name, nick) values (p_meeting, auth.uid(), 'late', p_time, my_name(), coalesce(nk, ''))
  on conflict (meeting_id, user_id) do update set choice = 'late', seq = nextval('vote_seq'), late_time = p_time;
end $$;

-- 늦참을 취소하면 순번을 새로 받아 정시 참석자 맨 뒤로 간다
create function public.vote_cancel_late(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform open_meeting_for_me(p_meeting);
  update votes set choice = 'attend', late_time = null, seq = nextval('vote_seq')
  where meeting_id = p_meeting and user_id = auth.uid() and choice = 'late';
end $$;

-- ── 게스트 ──────────────────────────────────────────────────────────────

-- 게스트를 받는 모임에서, 내가 참석이나 늦참(대기 포함)일 때만 한 명 등록할 수 있다
create function public.add_guest(p_meeting uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; n text := btrim(p_name);
begin
  m := open_meeting_for_me(p_meeting);
  if not m.guest_allowed then perform fail('게스트를 받지 않는 모임이에요'); end if;
  if not exists (select 1 from votes where meeting_id = p_meeting and user_id = auth.uid() and choice <> 'no') then
    perform fail('참석이나 늦참을 고른 뒤에 게스트를 등록할 수 있어요');
  end if;
  if char_length(n) not between 1 and 20 then perform fail('게스트 이름은 1자 이상 20자 이하로 적어 주세요'); end if;
  insert into guests (meeting_id, host_id, host_name, name) values (p_meeting, auth.uid(), my_name(), n)
  on conflict (meeting_id, host_id) do nothing;
end $$;

-- 마감 전에는 데려온 회원이 취소할 수 있다
create function public.remove_guest(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform open_meeting_for_me(p_meeting);
  delete from guests where meeting_id = p_meeting and host_id = auth.uid();
end $$;

-- ── 운영진의 취소 처리 ──────────────────────────────────────────────────

-- 마감 전이면 명단에서 지워 본인이 다시 투표할 수 있고, 마감 뒤면 기록이 남는다
create function public.admin_cancel(p_meeting uuid, p_user uuid, p_guest boolean) returns void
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
end $$;

-- ── 알림 설정 ───────────────────────────────────────────────────────────

create function public.set_notify(p_type text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_type not in ('start', 'soon', 'promote', 'eve', 'cancel') then perform fail('알 수 없는 알림이에요'); end if;
  insert into notify_settings (user_id) values (auth.uid()) on conflict do nothing;
  execute format('update notify_settings set %I = $1 where user_id = $2', p_type) using p_on, auth.uid();
end $$;
