-- 모임 일시 변경. 투표가 열린 뒤에 모임 일시를 바꾸면 회원에게 알린다. 이미 한 투표와 게스트는 그대로 둔다.
-- 바뀐 사실은 moved_from에 적어 두고, 1분마다 도는 예약 작업이 알림으로 쌓는다.
-- 1분 안에 여러 번 고치면 마지막 일시로 한 번만 알리고, 원래 일시로 되돌리면 알리지 않는다.

-- 아직 알리지 않은 변경이 있으면, 회원이 알고 있는 예전 일시
alter table public.meetings add column moved_from timestamptz;

alter table public.notify_settings add column change boolean not null default true;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('start', 'soon', 'promote', 'eve', 'cancel', 'change'));

create or replace function public.set_notify(p_type text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_type not in ('start', 'soon', 'promote', 'eve', 'cancel', 'change') then perform fail('알 수 없는 알림이에요'); end if;
  insert into notify_settings (user_id) values (auth.uid()) on conflict do nothing;
  execute format('update notify_settings set %I = $1 where user_id = $2', p_type) using p_on, auth.uid();
end $$;

create or replace function public.wants(p_user uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case p_kind when 'start' then start when 'soon' then soon when 'promote' then promote
    when 'eve' then eve when 'cancel' then cancel when 'change' then change end from notify_settings where user_id = p_user), true)
$$;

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
  return p_id;
end $$;

-- 일시가 바뀐 모임을 알린다. 투표할 수 있으면 승인된 회원 모두에게, 마감됐으면 참석이거나 대기인 회원에게만.
-- 지난 일시로 고친 경우(기록 정정)는 알리지 않는다
create function public.queue_moved_meetings() returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; r record;
begin
  for m in select * from meetings where moved_from is not null for update loop
    update meetings set moved_from = null where id = m.id;
    continue when m.moved_from = m.at or m.at <= now();
    for r in select ms.user_id from memberships ms where ms.club_id = m.club_id and ms.status = 'approved'
             and (now() < m.closes_at or exists (
               select 1 from votes v where v.meeting_id = m.id and v.user_id = ms.user_id and v.choice <> 'no')) loop
      perform queue(r.user_id, m.id, 'change', '모임 일시가 바뀌었어요',
        m.title || ' · ' || kst_label(m.moved_from) || ' → ' || kst_label(m.at),
        m.id || ':change:' || r.user_id || ':' || extract(epoch from now())::bigint);
    end loop;
  end loop;
end $$;

-- 예약 작업에 일시 변경 알림을 더한다. 나머지는 0004와 같다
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

revoke execute on function public.queue_moved_meetings() from public, anon, authenticated;
