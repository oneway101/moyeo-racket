-- 모임 일시 변경 시험. 일시를 바꾸면 투표가 남는지, 누구에게 알림이 쌓이는지 본다. 실제 발송은 하지 않는다.
-- 끝에 일부러 오류를 내어 모두 되돌린다. 결과는 오류 메시지의 "RESULT"에 담겨 나온다.
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  club uuid; mt uuid; n int; t text; log text := '';
  base jsonb;
  at0 timestamptz := date_trunc('minute', now()) + interval '3 days';
  open0 timestamptz := date_trunc('minute', now()) - interval '2 days';
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'ma@test.local'), (b, 'authenticated', 'authenticated', 'mb@test.local'),
    (c, 'authenticated', 'authenticated', 'mc@test.local'), (d, 'authenticated', 'authenticated', 'md@test.local');
  update profiles set name = '가' where id = a; update profiles set name = '나' where id = b;
  update profiles set name = '다' where id = c; update profiles set name = '라' where id = d;
  insert into clubs (id, name, code, created_by) values (gen_random_uuid(), '변경 시험', 'MOVE01', a) returning id into club;
  insert into memberships (club_id, user_id, role, status) values (club, a, 'admin', 'approved'), (club, b, 'member', 'approved'),
    (club, c, 'member', 'approved'), (club, d, 'member', 'pending');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  base := jsonb_build_object('title', '시험 모임', 'open_rule', 'custom', 'close_rule', 'custom', 'opens_at', open0, 'closes_at', at0 - interval '1 day');
  mt := save_meeting(club, null, base || jsonb_build_object('at', at0));
  insert into votes (meeting_id, user_id, choice, name) values (mt, b, 'attend', '나'), (mt, c, 'no', '다');

  -- 1. 일시가 그대로면 알리지 않는다
  perform save_meeting(club, mt, base || jsonb_build_object('at', at0, 'place', '다른 코트'));
  perform queue_moved_meetings();
  select count(*) into n from notifications where meeting_id = mt and kind = 'change'; log := log || case when n = 0 then 'ok same-time-silent; ' else 'FAIL same-time '||n||'; ' end;

  -- 2. 두 번 고치면 마지막 일시로 한 번, 승인된 회원 모두에게. 투표는 그대로 남는다
  perform save_meeting(club, mt, base || jsonb_build_object('at', at0 + interval '1 day'));
  perform save_meeting(club, mt, base || jsonb_build_object('at', at0 + interval '2 days'));
  perform queue_moved_meetings(); perform queue_moved_meetings();
  select string_agg(p.name, ',' order by p.name) into t from notifications x join profiles p on p.id = x.user_id where x.meeting_id = mt and x.kind = 'change';
  log := log || case when t = '가,나,다' then 'ok open-tells-all-once; ' else 'FAIL open '||coalesce(t,'-')||'; ' end;
  select distinct body into t from notifications where meeting_id = mt and kind = 'change';
  log := log || case when t = '시험 모임 · ' || kst_label(at0) || ' → ' || kst_label(at0 + interval '2 days') then 'ok body-old-to-new; ' else 'FAIL body '||coalesce(t,'-')||'; ' end;
  select count(*) into n from votes where meeting_id = mt; log := log || case when n = 2 then 'ok votes-kept; ' else 'FAIL votes '||n||'; ' end;
  delete from notifications where meeting_id = mt;

  -- 3. 바꿨다가 알리기 전에 되돌리면 알리지 않는다
  perform save_meeting(club, mt, base || jsonb_build_object('at', at0 + interval '1 day'));
  perform save_meeting(club, mt, base || jsonb_build_object('at', at0 + interval '2 days'));
  perform queue_moved_meetings();
  select count(*) into n from notifications where meeting_id = mt and kind = 'change'; log := log || case when n = 0 then 'ok reverted-silent; ' else 'FAIL reverted '||n||'; ' end;

  -- 4. 이미 열린 투표는 14일보다 뒤로 미뤄도 열린 채로 둘 수 있다. 시작 시각을 새로 고르면 14일 제한이 그대로다
  begin perform save_meeting(club, mt, base || jsonb_build_object('at', at0 + interval '30 days')); log := log || 'ok far-move; ';
  exception when others then log := log || 'FAIL far-move '||sqlerrm||'; '; end;
  begin perform save_meeting(club, mt, base || jsonb_build_object('at', at0 + interval '30 days', 'opens_at', open0 + interval '1 hour')); log := log || 'FAIL far-new-open; ';
  exception when others then log := log || 'ok far-new-open-blocked; '; end;
  begin perform save_meeting(club, mt, base || jsonb_build_object('at', at0 - interval '2 days')); log := log || 'FAIL close-after-at; ';
  exception when others then log := log || 'ok close-after-at-blocked; '; end;
  perform queue_moved_meetings(); delete from notifications where meeting_id = mt;

  -- 5. 알림 종류를 끈 회원은 받지 않는다. 마감된 투표면 참석한 회원만 받는다
  perform save_meeting(club, mt, base || jsonb_build_object('at', at0, 'closes_at', now() - interval '1 hour'));
  perform queue_moved_meetings();
  select string_agg(p.name, ',' order by p.name) into t from notifications x join profiles p on p.id = x.user_id where x.meeting_id = mt and x.kind = 'change';
  log := log || case when t = '나' then 'ok closed-tells-attending; ' else 'FAIL closed '||coalesce(t,'-')||'; ' end;
  delete from notifications where meeting_id = mt;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_notify('change', false);
  begin perform save_meeting(club, mt, base || jsonb_build_object('at', at0)); log := log || 'FAIL member-move; ';
  exception when others then log := log || 'ok member-cannot-move; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform save_meeting(club, mt, base || jsonb_build_object('at', at0 + interval '1 day'));
  perform queue_moved_meetings();
  select string_agg(p.name, ',' order by p.name) into t from notifications x join profiles p on p.id = x.user_id where x.meeting_id = mt and x.kind = 'change';
  log := log || case when t = '가,다' then 'ok respects-setting; ' else 'FAIL setting '||coalesce(t,'-')||'; ' end;

  -- 6. 시작 전 모임과, 지난 일시로 고친 모임은 알리지 않는다
  mt := save_meeting(club, null, base || jsonb_build_object('at', at0 + interval '7 days', 'opens_at', at0, 'closes_at', at0 + interval '6 days'));
  perform save_meeting(club, mt, base || jsonb_build_object('at', at0 + interval '8 days', 'opens_at', at0, 'closes_at', at0 + interval '6 days'));
  perform queue_moved_meetings();
  select count(*) into n from notifications where meeting_id = mt; log := log || case when n = 0 then 'ok ready-silent; ' else 'FAIL ready '||n||'; ' end;
  mt := save_meeting(club, null, base || jsonb_build_object('at', at0));
  perform save_meeting(club, mt, base || jsonb_build_object('at', now() - interval '1 hour', 'closes_at', now() - interval '2 hours'));
  perform queue_moved_meetings();
  select count(*) into n from notifications where meeting_id = mt; log := log || case when n = 0 then 'ok past-silent; ' else 'FAIL past '||n||'; ' end;

  raise exception 'RESULT: %', log;
end $test$;
