-- 정기 모임의 반복 조건 늘리기: 3·4주마다, 여러 요일, 매월 여러 주. 투표 시작은 모임 28일 전까지.
-- 반복 규칙은 화면의 src/data/recurrence.ts와 같다.

-- 이미 있는 정기 모임은 새 칸이 비어 있고, 첫 모임 날짜의 요일과 주를 그대로 쓴다. biweekly도 계속 읽는다
alter table public.templates
  add column repeat_every int not null default 1 check (repeat_every between 1 and 4),
  -- 월요일이 0
  add column weekdays int[] check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]),
  -- 1~4는 몇째 주, 5는 마지막 주
  add column nths int[] check (nths <@ array[1, 2, 3, 4, 5]);

-- 그 날짜에 모임이 있는지 (한국 시간 기준). 첫 모임보다 앞선 날에는 없다
create function public.occurs_on(p_day date, p_first date, p_repeat text, p_every int, p_weekdays int[], p_nths int[]) returns boolean
language plpgsql immutable as $$
declare
  day_ int := extract(day from p_day)::int;
  last_day int := extract(day from (date_trunc('month', p_day) + interval '1 month - 1 day'))::int;
  first_day int := extract(day from p_first)::int;
  first_last_day int := extract(day from (date_trunc('month', p_first) + interval '1 month - 1 day'))::int;
  every_ int := case when p_repeat = 'biweekly' then 2 else p_every end;
begin
  if p_day < p_first then return false; end if;
  -- 그 날짜가 없는 달은 말일에 연다
  if p_repeat = 'monthlyDate' then return day_ = least(first_day, last_day); end if;
  if not (extract(isodow from p_day)::int - 1 = any (coalesce(p_weekdays, array[extract(isodow from p_first)::int - 1]))) then
    return false;
  end if;
  if p_repeat = 'monthlyNth' then
    p_nths := coalesce(p_nths, array[case when first_day + 7 > first_last_day then 5 else ceil(first_day / 7.0)::int end]);
    return ceil(day_ / 7.0)::int = any (p_nths) or (day_ + 7 > last_day and 5 = any (p_nths));
  end if;
  return ((date_trunc('week', p_day)::date - date_trunc('week', p_first)::date) / 7) % every_ = 0;
end $$;

create or replace function public.check_meeting_input(p jsonb) returns void language plpgsql as $$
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
  if open_ < at_ - interval '28 days' then perform fail('투표 시작은 모임 28일 전부터 고를 수 있어요'); end if;
  if close_ <= open_ then perform fail('마감은 시작보다 뒤여야 해요'); end if;
  if close_ > at_ then perform fail('마감은 모임 시각보다 늦을 수 없어요'); end if;
end $$;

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
  -- 등록할 때 이미 투표가 열렸어야 하는 회차가 있으면 바로 만든다
  perform create_due_meetings();
  return new_id;
end $$;

-- 투표 시작 시각이 된 회차의 모임을 만든다. 마감 전인 회차만, 한 회차에 하나만 만든다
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
        guest_allowed, guest_in_capacity, template_id, occurrence)
      values (t.club_id, t.title, at_, t.place, t.capacity, t.min_people, t.open_rule, at_ - t.open_offset, t.close_rule,
        at_ - t.close_offset, t.guest_allowed, t.guest_in_capacity, t.id, d)
      on conflict (template_id, occurrence) do nothing;
      if found then made := made + 1; end if;
    end loop;
  end loop;
  return made;
end $$;

drop function public.occurrence_at(date, text, int);

revoke execute on function public.occurs_on(date, date, text, int, int[], int[]) from public, anon;
grant execute on function public.occurs_on(date, date, text, int, int[], int[]) to authenticated;
