-- 운영진의 모임 취소와, 취소된 모임에서 그래도 테니스를 쳤는지 묻기.
-- 최소 인원 미달로 취소된 모임은 지금처럼 저장하지 않고 계산한다.

alter table public.meetings add column canceled_at timestamptz;
-- 취소된 모임에서 그래도 테니스를 쳤는지. 답하지 않았으면 비어 있다
alter table public.votes add column played boolean;

-- 취소된 모임은 마감 시각 전이어도 마감으로 본다. 그래서 투표와 게스트 등록이 막힌다
create or replace function public.meeting_status(m meetings) returns text language sql stable as $$
  select case when now() < m.opens_at then 'ready' when m.canceled_at is null and now() < m.closes_at then 'open' else 'closed' end
$$;

-- 모임 취소와 되돌리기. 지난 모임도 취소할 수 있다. 되돌리면 쳤는지 답한 것도 지운다
create function public.set_meeting_canceled(p_meeting uuid, p_canceled boolean) returns void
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
  end if;
end $$;

-- 취소된 모임의 시각이 지난 뒤, 참석이거나 대기였던 회원이 그래도 테니스를 쳤는지 답한다. 다시 답하면 바뀐다
create function public.set_played(p_meeting uuid, p_played boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; seated_n int;
begin
  select * into m from meetings where id = p_meeting;
  if m.id is null or not is_member(m.club_id) then perform fail('모임을 찾지 못했어요'); end if;
  if p_played is null then perform fail('쳤는지 골라 주세요'); end if;
  if now() < m.at then perform fail('모임 시각이 지난 뒤에 답할 수 있어요'); end if;
  if m.canceled_at is null then
    perform process_close(p_meeting);
    select count(*) into seated_n from seated_people(p_meeting) s where s.seated;
    if m.min_people is null or seated_n >= m.min_people then perform fail('취소된 모임이 아니에요'); end if;
  end if;
  update votes set played = p_played where meeting_id = p_meeting and user_id = auth.uid() and choice <> 'no';
  if not found then perform fail('참석이나 대기였던 회원만 답할 수 있어요'); end if;
end $$;

revoke execute on function public.set_meeting_canceled(uuid, boolean), public.set_played(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_meeting_canceled(uuid, boolean), public.set_played(uuid, boolean) to authenticated;

-- 1분마다 알림 모으기. 취소된 모임 부분만 더했고 나머지는 0004와 같다
create or replace function public.queue_notifications() returns void
language plpgsql security definer set search_path = public as $$
declare
  m meetings; r record; seated_n int;
begin
  for m in select * from meetings where at > now() - interval '1 day' and at < now() + interval '15 days' loop
    -- 운영진이 취소한 모임: 모임 시각 전이면 참석이거나 대기였던 회원에게 취소를 알리고, 다른 알림은 보내지 않는다
    if m.canceled_at is not null then
      if now() < m.at then
        for r in select v.user_id from votes v where v.meeting_id = m.id and v.choice <> 'no' loop
          perform queue(r.user_id, m.id, 'cancel', '모임이 취소됐어요', m.title || ' · ' || kst_label(m.at), m.id || ':cancel:' || r.user_id);
        end loop;
      end if;
      continue;
    end if;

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

-- 일시 변경 알림. 운영진이 취소한 모임은 알리지 않는 것만 더했고 나머지는 0006과 같다
create or replace function public.queue_moved_meetings() returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; r record;
begin
  for m in select * from meetings where moved_from is not null for update loop
    update meetings set moved_from = null where id = m.id;
    continue when m.canceled_at is not null or m.moved_from = m.at or m.at <= now();
    for r in select ms.user_id from memberships ms where ms.club_id = m.club_id and ms.status = 'approved'
             and (now() < m.closes_at or exists (
               select 1 from votes v where v.meeting_id = m.id and v.user_id = ms.user_id and v.choice <> 'no')) loop
      perform queue(r.user_id, m.id, 'change', '모임 일시가 바뀌었어요',
        m.title || ' · ' || kst_label(m.moved_from) || ' → ' || kst_label(m.at),
        m.id || ':change:' || r.user_id || ':' || extract(epoch from now())::bigint);
    end loop;
  end loop;
end $$;
