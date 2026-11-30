-- 알림 모으기 시험. 가짜 회원 셋과 모임을 만들어 queue_notifications()가 언제 누구에게 알림을 쌓는지 본다.
-- 끝에 일부러 오류를 내어 모두 되돌린다. 결과는 오류 메시지의 "RESULT"에 담겨 나온다.
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  club uuid; mt uuid; n int; t text; log text := '';
  procedure_as text;
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'pa@test.local'), (b, 'authenticated', 'authenticated', 'pb@test.local'),
    (c, 'authenticated', 'authenticated', 'pc@test.local');
  update profiles set name = '가' where id = a; update profiles set name = '나' where id = b; update profiles set name = '다' where id = c;
  insert into clubs (id, name, code, created_by) values (gen_random_uuid(), '알림 시험', 'PUSH01', a) returning id into club;
  insert into memberships (club_id, user_id, role, status) values (club, a, 'admin', 'approved'), (club, b, 'member', 'approved'), (club, c, 'member', 'pending');

  -- 1. 투표 시작: 방금 만들어진 모임(이틀 전부터 열려 있던 것으로 만듦) → 승인된 회원 둘(가, 나)에게. 승인 대기(다)는 받지 않는다
  insert into meetings (club_id, title, at, capacity, min_people, open_rule, opens_at, close_rule, closes_at)
  values (club, '시험 모임', now() + interval '20 hours', 1, 3, 'custom', now() - interval '2 days', 'custom', now() + interval '2 hours')
  returning id into mt;
  insert into notify_settings (user_id, start) values (b, false);  -- 나는 투표 시작 알림을 껐다
  perform queue_notifications();
  select string_agg(p.name, ',' order by p.name) into t from notifications x join profiles p on p.id = x.user_id where x.meeting_id = mt and x.kind = 'start';
  log := log || case when t = '가' then 'ok start-only-wanting-approved; ' else 'FAIL start '||coalesce(t,'-')||'; ' end;
  perform queue_notifications();
  select count(*) into n from notifications where meeting_id = mt and kind = 'start'; log := log || case when n = 1 then 'ok start-once; ' else 'FAIL start-once '||n||'; ' end;

  -- 2. 마감 임박: 마감 2시간 전, 아직 투표하지 않은 회원(가, 나)
  select count(*) into n from notifications where meeting_id = mt and kind = 'soon'; log := log || case when n = 2 then 'ok soon-non-voters; ' else 'FAIL soon '||n||'; ' end;

  -- 3. 대기자 승급: 정원 1. 가가 먼저 참석, 나는 대기 → 가가 취소하면 나에게 승급 알림
  insert into votes (meeting_id, user_id, choice, name) values (mt, a, 'attend', '가');
  insert into votes (meeting_id, user_id, choice, name) values (mt, b, 'attend', '나');
  perform queue_notifications();
  select count(*) into n from notifications where meeting_id = mt and kind = 'promote'; log := log || case when n = 0 then 'ok no-promote-yet; ' else 'FAIL early-promote '||n||'; ' end;
  delete from votes where meeting_id = mt and user_id = a;
  perform queue_notifications();
  select string_agg(p.name, ',') into t from notifications x join profiles p on p.id = x.user_id where x.meeting_id = mt and x.kind = 'promote';
  log := log || case when t = '나' then 'ok promote; ' else 'FAIL promote '||coalesce(t,'-')||'; ' end;

  -- 4. 모임 전날: 모임 24시간 안에 들어온 뒤로 참석이 확정된 적이 있는 사람에게 한 번씩.
  --    가는 참석일 때 받았고, 나는 승급한 뒤에 받는다. 대기였을 때는 받지 않는다
  select string_agg(p.name, ',' order by p.name) into t from notifications x join profiles p on p.id = x.user_id where x.meeting_id = mt and x.kind = 'eve';
  log := log || case when t = '가,나' then 'ok eve-seated; ' else 'FAIL eve '||coalesce(t,'-')||'; ' end;

  -- 5. 모임 취소: 마감 뒤 참석 1명 < 최소 3명 → 참석이거나 대기였던 회원에게
  update meetings set closes_at = now() - interval '1 minute', opens_at = now() - interval '2 days' where id = mt;
  perform queue_notifications();
  select count(*) into n from notifications where meeting_id = mt and kind = 'cancel'; log := log || case when n = 1 then 'ok cancel; ' else 'FAIL cancel '||n||'; ' end;

  -- 6. 시작하자마자 3시간 안에 마감되는 모임은 마감 임박을 보내지 않는다
  insert into meetings (club_id, title, at, open_rule, opens_at, close_rule, closes_at)
  values (club, '짧은 모임', now() + interval '3 days', 'custom', now() - interval '10 minutes', 'custom', now() + interval '1 hour')
  returning id into mt;
  perform queue_notifications();
  select count(*) into n from notifications where meeting_id = mt and kind = 'soon'; log := log || case when n = 0 then 'ok no-soon-short-window; ' else 'FAIL short soon '||n||'; ' end;

  -- 7. 발송 함수는 비밀 값이 맞아야 꺼낼 수 있다
  begin perform claim_notifications('wrong'); log := log || 'FAIL claim-without-secret; ';
  exception when others then log := log || 'ok claim-needs-secret; '; end;

  raise exception 'RESULT: %', log;
end $test$;
