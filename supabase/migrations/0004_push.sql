-- 알림(웹 푸시). 1분마다 보낼 알림을 모아 notifications에 쌓고, send-push 함수가 휴대폰으로 보낸다.
-- 알림은 모임마다 종류별로 한 사람에게 한 번만 보낸다. 승인된 회원에게만 보낸다.

-- 기기마다 하나. 같은 사람이 휴대폰과 태블릿에서 켜면 둘 다 받는다
create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "본인 기기" on public.push_subscriptions for select using (user_id = auth.uid());

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  meeting_id uuid references public.meetings (id) on delete cascade,
  kind text not null check (kind in ('start', 'soon', 'promote', 'eve', 'cancel')),
  title text not null,
  body text not null,
  url text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  -- 대기자 승급은 다시 대기가 됐다가 또 승급할 수 있어서 여러 번 보낼 수 있다
  dedupe text not null,
  unique (dedupe)
);
create index on public.notifications (sent_at) where sent_at is null;
alter table public.notifications enable row level security;

-- 대기자 승급을 알아채려고, 지난번에 본 자리(참석/대기)를 적어 둔다
create table public.seat_state (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  person text not null, -- 회원이면 회원 id, 게스트면 'guest:데려온 회원 id'
  seated boolean not null,
  primary key (meeting_id, person)
);
alter table public.seat_state enable row level security;

create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then perform fail('로그인이 필요해요'); end if;
  insert into push_subscriptions (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

create function public.remove_push_subscription(p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
end $$;

-- 지금 참석이 확정된 사람 (회원은 순번대로, 정원에 포함되는 게스트는 자리를 받은 사람만)
create function public.seated_people(p_meeting uuid) returns table (person text, user_id uuid, is_guest boolean, seated boolean)
language sql stable security definer set search_path = public as $$
  with m as (select * from meetings where id = p_meeting),
  admitted as (
    select count(*) as n from guests g, m where g.meeting_id = p_meeting and g.admitted and m.guest_in_capacity and m.capacity is not null
  ),
  line as (
    select v.user_id, row_number() over (order by (v.choice = 'late'), v.seq) as rn
    from votes v where v.meeting_id = p_meeting and v.choice <> 'no'
  )
  select l.user_id::text, l.user_id, false,
    (select m.capacity is null or l.rn <= m.capacity - (select n from admitted) from m)
  from line l
  union all
  select 'guest:' || g.host_id, g.host_id, true,
    (select m.capacity is null or not m.guest_in_capacity or g.admitted from m)
  from guests g where g.meeting_id = p_meeting
$$;

create function public.wants(p_user uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case p_kind when 'start' then start when 'soon' then soon when 'promote' then promote
    when 'eve' then eve when 'cancel' then cancel end from notify_settings where user_id = p_user), true)
$$;

create function public.queue(p_user uuid, p_meeting uuid, p_kind text, p_title text, p_body text, p_dedupe text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, meeting_id, kind, title, body, url, dedupe)
  select p_user, p_meeting, p_kind, p_title, p_body, '/meetings/' || p_meeting, p_dedupe
  where wants(p_user, p_kind)
  on conflict (dedupe) do nothing
$$;

-- 한국 시간으로 "12/5(토) 07:00"
create function public.kst_label(t timestamptz) returns text language sql immutable as $$
  select to_char(t at time zone 'Asia/Seoul', 'FMMM/FMDD') || '(' ||
    (array['일','월','화','수','목','금','토'])[extract(dow from t at time zone 'Asia/Seoul')::int + 1] || ') ' ||
    to_char(t at time zone 'Asia/Seoul', 'HH24:MI')
$$;

-- 1분마다: 보낼 알림을 모은다
create function public.queue_notifications() returns void
language plpgsql security definer set search_path = public as $$
declare
  m meetings; r record; seated_n int;
begin
  for m in select * from meetings where at > now() - interval '1 day' and at < now() + interval '15 days' loop
    -- 투표 시작: 열린 지 30분 안. 열리자마자 만들어진 모임은 만들어진 때부터 센다
    if now() >= m.opens_at and now() < m.closes_at and now() < greatest(m.opens_at, m.created_at) + interval '30 minutes' then
      for r in select user_id from memberships where club_id = m.club_id and status = 'approved' loop
        perform queue(r.user_id, m.id, 'start', '투표가 열렸어요', m.title || ' · ' || kst_label(m.at), m.id || ':start:' || r.user_id);
      end loop;
    end if;

    -- 마감 임박: 마감 3시간 전, 아직 투표하지 않은 회원. 시작하자마자 3시간 이내인 모임은 보내지 않는다
    if now() >= m.closes_at - interval '3 hours' and now() < m.closes_at and m.opens_at < m.closes_at - interval '3 hours' then
      for r in select ms.user_id from memberships ms where ms.club_id = m.club_id and ms.status = 'approved'
               and not exists (select 1 from votes v where v.meeting_id = m.id and v.user_id = ms.user_id) loop
        perform queue(r.user_id, m.id, 'soon', '투표 마감 3시간 전이에요', m.title || ' · 아직 투표하지 않았어요', m.id || ':soon:' || r.user_id);
      end loop;
    end if;

    if now() < m.opens_at then continue; end if;

    -- 대기자 승급: 지난번에 대기였던 사람이 지금 참석이면 알린다. 본인이 눌러 바로 참석이 된 경우는 지난 기록이 없어 보내지 않는다.
    -- 게스트가 승급하면 데려온 회원에게 알린다. 모임 시각이 지난 뒤의 승급은 알리지 않는다
    for r in select s.person, s.user_id, s.is_guest from seated_people(m.id) s
             join seat_state old on old.meeting_id = m.id and old.person = s.person
             where s.seated and not old.seated loop
      if now() < m.at then
        perform queue(r.user_id, m.id, 'promote',
          case when r.is_guest then '게스트가 참석으로 바뀌었어요' else '대기에서 참석으로 바뀌었어요' end,
          m.title || ' · ' || kst_label(m.at), m.id || ':promote:' || r.person || ':' || extract(epoch from now())::bigint);
      end if;
    end loop;
    delete from seat_state where meeting_id = m.id;
    insert into seat_state (meeting_id, person, seated) select m.id, s.person, s.seated from seated_people(m.id) s;

    select count(*) into seated_n from seated_people(m.id) s where s.seated;

    -- 모임 취소: 마감 뒤 참석 확정 인원이 최소 인원보다 적으면, 참석이거나 대기였던 회원에게
    if now() >= m.closes_at and now() < m.at and m.min_people is not null and seated_n < m.min_people and seated_n > 0 then
      for r in select v.user_id from votes v where v.meeting_id = m.id and v.choice <> 'no' loop
        perform queue(r.user_id, m.id, 'cancel', '모임이 취소됐어요', m.title || ' · 최소 ' || m.min_people || '명을 채우지 못했어요', m.id || ':cancel:' || r.user_id);
      end loop;
    end if;

    -- 모임 전날: 모임 24시간 전, 참석 확정자. 시작이 24시간 전보다 늦은 모임과 취소된 모임은 보내지 않는다
    if now() >= m.at - interval '24 hours' and now() < m.at and m.opens_at <= m.at - interval '24 hours'
       and not (now() >= m.closes_at and m.min_people is not null and seated_n < m.min_people) then
      for r in select distinct s.user_id from seated_people(m.id) s where s.seated and not s.is_guest loop
        perform queue(r.user_id, m.id, 'eve', '내일 모임이 있어요', m.title || ' · ' || kst_label(m.at), m.id || ':eve:' || r.user_id);
      end loop;
    end if;
  end loop;
end $$;

-- 보낼 알림을 꺼내 준다. send-push 함수만 부른다
create function public.claim_notifications(p_secret text) returns table (
  id bigint, endpoint text, p256dh text, auth text, title text, body text, url text, tag text
)
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'dispatch_secret') then
    perform fail('허락되지 않은 요청이에요');
  end if;
  return query
  with picked as (
    update notifications n set sent_at = now()
    where n.id in (select n2.id from notifications n2 where n2.sent_at is null order by n2.id limit 200)
    returning n.*
  )
  select p.id, s.endpoint, s.p256dh, s.auth, p.title, p.body, p.url, p.kind || ':' || coalesce(p.meeting_id::text, '')
  from picked p join push_subscriptions s on s.user_id = p.user_id
    -- 탈퇴 처리되거나 클럽을 나간 사람에게는 보내지 않는다
    and (p.meeting_id is null or exists (
      select 1 from meetings mt join memberships ms on ms.club_id = mt.club_id
      where mt.id = p.meeting_id and ms.user_id = p.user_id and ms.status = 'approved'));
end $$;

-- 휴대폰이 더 이상 받지 않는다고 하면 그 기기를 지운다
create function public.drop_push_subscription(p_secret text, p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'dispatch_secret') then
    perform fail('허락되지 않은 요청이에요');
  end if;
  delete from push_subscriptions where endpoint = p_endpoint;
end $$;

-- 예약 작업에 알림 모으기와 보내기를 더한다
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

revoke execute on function public.seated_people(uuid), public.wants(uuid, text), public.queue(uuid, uuid, text, text, text, text),
  public.queue_notifications(), public.run_scheduled_jobs() from public, anon, authenticated;
-- send-push 함수는 공개 키(anon)로 부르고, 비밀 값으로 확인한다
revoke execute on function public.claim_notifications(text), public.drop_push_subscription(text, text) from public, authenticated;
grant execute on function public.claim_notifications(text), public.drop_push_subscription(text, text) to anon;
grant execute on function public.save_push_subscription(text, text, text), public.remove_push_subscription(text) to authenticated;
revoke execute on function public.save_push_subscription(text, text, text), public.remove_push_subscription(text) from anon, public;
