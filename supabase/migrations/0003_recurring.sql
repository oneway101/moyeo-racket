-- 정기 모임과 1분마다 도는 예약 작업. 반복 규칙은 화면의 src/data/recurrence.ts와 같다.

-- k번째 회차의 날짜 (첫 모임이 0번째, 한국 시간 기준)
create function public.occurrence_at(p_first date, p_repeat text, k int) returns date
language plpgsql immutable as $$
declare
  y int; mo int; d int; total int; last_day int; wd int; nth int; first_of date; last_of date; target date;
begin
  if p_repeat = 'weekly' then return p_first + 7 * k; end if;
  if p_repeat = 'biweekly' then return p_first + 14 * k; end if;
  total := extract(year from p_first)::int * 12 + extract(month from p_first)::int - 1 + k;
  y := total / 12; mo := total % 12 + 1;
  first_of := make_date(y, mo, 1);
  last_day := extract(day from (first_of + interval '1 month - 1 day'))::int;
  d := extract(day from p_first)::int;
  if p_repeat = 'monthlyDate' then
    -- 그 날짜가 없는 달은 말일에 연다
    return make_date(y, mo, least(d, last_day));
  end if;
  -- 매월 몇째 주 그 요일. 첫 모임이 그 달의 마지막 그 요일이면 마지막 주
  wd := extract(dow from p_first)::int;
  if d + 7 > extract(day from (date_trunc('month', p_first) + interval '1 month - 1 day'))::int then
    last_of := make_date(y, mo, last_day);
    return last_of - ((extract(dow from last_of)::int - wd + 7) % 7);
  end if;
  nth := ceil(d / 7.0)::int;
  target := first_of + ((wd - extract(dow from first_of)::int + 7) % 7) + (nth - 1) * 7;
  return target;
end $$;

create function public.save_template(p_club uuid, p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
  first_ timestamptz := (p->>'first_at')::timestamptz;
  oo interval := make_interval(secs => (p->>'open_offset_ms')::bigint / 1000.0);
  co interval := make_interval(secs => (p->>'close_offset_ms')::bigint / 1000.0);
  cap int := nullif(p->>'capacity', '')::int;
begin
  if not is_admin(p_club) then perform fail('운영진만 할 수 있어요'); end if;
  perform check_meeting_input(jsonb_build_object('title', p->>'title', 'place', p->>'place', 'capacity', p->>'capacity',
    'min_people', p->>'min_people', 'at', first_, 'opens_at', first_ - oo, 'closes_at', first_ - co));
  if p->>'repeat' not in ('weekly', 'biweekly', 'monthlyDate', 'monthlyNth') then perform fail('반복 방법을 골라 주세요'); end if;
  if nullif(p->>'end_date', '') is not null and (p->>'end_date')::date < (first_ at time zone 'Asia/Seoul')::date then
    perform fail('종료일은 첫 모임보다 뒤여야 해요');
  end if;
  if p_id is null then
    insert into templates (club_id, title, first_at, repeat, end_date, place, capacity, min_people, open_rule, open_offset,
      close_rule, close_offset, guest_allowed, guest_in_capacity)
    values (p_club, btrim(p->>'title'), first_, p->>'repeat', nullif(p->>'end_date', '')::date, coalesce(p->>'place', ''), cap,
      nullif(p->>'min_people', '')::int, p->>'open_rule', oo, p->>'close_rule', co,
      coalesce((p->>'guest_allowed')::boolean, true), coalesce((p->>'guest_in_capacity')::boolean, false) and cap is not null)
    returning id into new_id;
  else
    -- 정기 모임을 고쳐도 이미 만들어진 모임은 바뀌지 않는다
    update templates set title = btrim(p->>'title'), first_at = first_, repeat = p->>'repeat', end_date = nullif(p->>'end_date', '')::date,
      place = coalesce(p->>'place', ''), capacity = cap, min_people = nullif(p->>'min_people', '')::int,
      open_rule = p->>'open_rule', open_offset = oo, close_rule = p->>'close_rule', close_offset = co,
      guest_allowed = coalesce((p->>'guest_allowed')::boolean, true),
      guest_in_capacity = coalesce((p->>'guest_in_capacity')::boolean, false) and cap is not null
    where id = p_id and club_id = p_club returning id into new_id;
  end if;
  -- 등록할 때 이미 투표가 열렸어야 하는 회차가 있으면 바로 만든다
  perform create_due_meetings();
  return new_id;
end $$;

-- 건너뛰기는 그 회차의 모임이 만들어지기 전에만 고를 수 있다. 취소하면 마감 전인 경우 다시 만들어진다
create function public.set_template_skip(p_template uuid, p_date date, p_skip boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select club_id into c from templates where id = p_template;
  if c is null or not is_admin(c) then perform fail('운영진만 할 수 있어요'); end if;
  if exists (select 1 from meetings where template_id = p_template and occurrence = p_date) then
    perform fail('이미 열린 회차는 건너뛸 수 없어요');
  end if;
  update templates set skips = case when p_skip then array(select distinct unnest(skips || p_date))
    else array_remove(skips, p_date) end
  where id = p_template;
  perform create_due_meetings();
end $$;

-- 모임 중단: 정기 모임과 아직 모임 시각이 지나지 않은 모임이 모두 지워진다
create function public.stop_template(p_template uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  select club_id into c from templates where id = p_template;
  if c is null or not is_admin(c) then perform fail('운영진만 할 수 있어요'); end if;
  delete from meetings where template_id = p_template and at > now();
  delete from templates where id = p_template;
end $$;

-- 투표 시작 시각이 된 회차의 모임을 만든다. 마감 전인 회차만, 한 회차에 하나만 만든다
create function public.create_due_meetings() returns int
language plpgsql security definer set search_path = public as $$
declare
  t templates; k int; d date; at_ timestamptz; made int := 0;
  today date := (now() at time zone 'Asia/Seoul')::date;
  first_date date;
begin
  for t in select * from templates loop
    first_date := (t.first_at at time zone 'Asia/Seoul')::date;
    for k in 0..1200 loop
      d := occurrence_at(first_date, t.repeat, k);
      exit when d > today + 15 or (t.end_date is not null and d > t.end_date);
      continue when d < today - 1 or d = any (t.skips);
      at_ := (d + (t.first_at at time zone 'Asia/Seoul')::time) at time zone 'Asia/Seoul';
      continue when now() < at_ - t.open_offset or now() >= at_ - t.close_offset;
      insert into meetings (club_id, title, at, place, capacity, min_people, open_rule, opens_at, close_rule, closes_at,
        guest_allowed, guest_in_capacity, template_id, occurrence)
      values (t.club_id, t.title, at_, t.place, t.capacity, t.min_people, t.open_rule, at_ - t.open_offset, t.close_rule,
        at_ - t.close_offset, t.guest_allowed, t.guest_in_capacity, t.id, d)
      on conflict (template_id, occurrence) do nothing;
      if found then made := made + 1; end if;
    end loop;
  end loop;
  return made;
end $$;

-- 1분마다: 정기 모임 회차 만들기, 막 마감된 모임의 마감 처리
create function public.run_scheduled_jobs() returns void
language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  perform create_due_meetings();
  for m in select distinct g.meeting_id from guests g join meetings mt on mt.id = g.meeting_id
           where not g.admitted and mt.guest_in_capacity and mt.capacity is not null
             and mt.closes_at <= now() and mt.closes_at > now() - interval '30 days' loop
    perform process_close(m);
  end loop;
end $$;

select cron.schedule('moyeo-scheduled-jobs', '* * * * *', 'select public.run_scheduled_jobs()');

-- ── 함수 실행 권한: 로그인한 사람만, 내부용 함수는 아무도 직접 부를 수 없게 ──

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.fail(text), public.new_code(), public.process_close(uuid), public.create_due_meetings(),
  public.run_scheduled_jobs(), public.check_meeting_input(jsonb), public.open_meeting_for_me(uuid), public.handle_new_user()
  from authenticated;
