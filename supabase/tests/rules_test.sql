-- 서버 규칙 시험. 가짜 사용자 넷으로 실제 함수를 불러 보고, 끝에 일부러 오류를 내어 모두 되돌린다.
-- 결과는 오류 메시지의 "RESULT"에 담겨 나온다.
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  club uuid; code text; mt uuid; mt2 uuid; tpl uuid; n int; t text; log text := '';
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'a@test.local'), (b, 'authenticated', 'authenticated', 'b@test.local'),
    (c, 'authenticated', 'authenticated', 'c@test.local'), (d, 'authenticated', 'authenticated', 'd@test.local');
  execute 'set local role authenticated';

  -- 사용자 바꾸기
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform create_club('클럽', ''); log := log || 'FAIL name-required; '; exception when others then log := log || 'ok name-required; '; end;
  perform set_my_name('이수아');
  perform set_my_name('바꾼이름');
  select name into t from profiles where id = a; log := log || case when t = '이수아' then 'ok name-once; ' else 'FAIL name-once '||t||'; ' end;
  club := create_club('주말 복식 모임', '수아');
  select clubs.code into code from clubs where id = club;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_my_name('정하늘');
  select count(*) into n from find_club(lower(code)); log := log || case when n = 1 then 'ok find-lowercase; ' else 'FAIL find; ' end;
  perform join_club(code, '하늘');
  select count(*) into n from clubs; log := log || case when n = 1 then 'ok pending-sees-club; ' else 'FAIL pending-club '||n||'; ' end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform set_my_name('강지호'); perform join_club(code, '');
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  perform set_my_name('윤채원'); perform join_club(code, '');

  -- 승인 전에는 승인할 수 없다
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform approve_member(club, c); log := log || 'FAIL member-approve; '; exception when others then log := log || 'ok member-cannot-approve; '; end;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from memberships where club_id = club and status = 'pending'; log := log || case when n = 3 then 'ok admin-sees-applicants; ' else 'FAIL applicants '||n||'; ' end;
  perform approve_member(club, b); perform approve_member(club, c); perform approve_member(club, d);
  mt := save_meeting(club, null, jsonb_build_object('title', '정원 2 모임', 'at', now() + interval '2 days', 'opens_at', now() - interval '1 hour',
    'closes_at', now() + interval '1 day', 'capacity', 2, 'open_rule', 'custom', 'close_rule', 'custom', 'guest_allowed', true, 'guest_in_capacity', true));
  mt2 := save_meeting(club, null, jsonb_build_object('title', '시작 전 모임', 'at', now() + interval '10 days', 'opens_at', now() + interval '3 days',
    'closes_at', now() + interval '9 days', 'open_rule', 'custom', 'close_rule', 'custom'));
  begin perform save_meeting(club, null, jsonb_build_object('title', 'x', 'at', now() + interval '30 days', 'opens_at', now(), 'closes_at', now() + interval '29 days', 'open_rule','custom','close_rule','custom'));
    log := log || 'FAIL open-28d; '; exception when others then log := log || 'ok open-28d; '; end;
  begin perform save_meeting(club, null, jsonb_build_object('title', 'x', 'capacity', 4, 'min_people', 6, 'at', now() + interval '2 days', 'opens_at', now(), 'closes_at', now() + interval '1 day', 'open_rule','custom','close_rule','custom'));
    log := log || 'FAIL min>cap; '; exception when others then log := log || 'ok min>cap; '; end;

  -- 회원 B: 시작 전 모임은 보이지 않는다, 직접 쓰기는 막힌다
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from meetings; log := log || case when n = 1 then 'ok ready-hidden; ' else 'FAIL ready-hidden '||n||'; ' end;
  begin insert into votes (meeting_id, user_id, choice, name) values (mt, b, 'attend', 'x'); log := log || 'FAIL direct-insert; ';
  exception when others then log := log || 'ok direct-insert-blocked; '; end;
  begin perform close_now(mt); log := log || 'FAIL member-close; '; exception when others then log := log || 'ok member-cannot-close; '; end;

  -- 공유 미리보기: 로그인하지 않아도 열린 모임만 읽히고, 테이블은 여전히 읽을 수 없다
  execute 'set local role anon';
  select count(*) into n from share_preview(mt); log := log || case when n = 1 then 'ok share-open; ' else 'FAIL share-open '||n||'; ' end;
  select count(*) into n from share_preview(mt2); log := log || case when n = 0 then 'ok share-ready-hidden; ' else 'FAIL share-ready '||n||'; ' end;
  begin select count(*) into n from meetings; exception when others then n := 0; end;
  log := log || case when n = 0 then 'ok anon-sees-nothing; ' else 'FAIL anon '||n||'; ' end;
  execute 'set local role authenticated';
  begin perform add_guest(mt, '민준'); log := log || 'FAIL guest-without-vote; '; exception when others then log := log || 'ok guest-needs-vote; '; end;
  perform vote_attend(mt);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform vote_attend(mt);
  perform add_guest(mt, '김민준');
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  perform vote_late(mt, '07:30');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform vote_attend(mt);
  -- 순서: 정시(b, c, a) 다음 늦참(d). 정원 2 → b, c 참석 / a, d 대기
  select string_agg(name, ',' order by (choice = 'late'), seq) into t from votes where meeting_id = mt and choice <> 'no';
  log := log || case when t = '정하늘,강지호,이수아,윤채원' then 'ok order; ' else 'FAIL order '||t||'; ' end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform vote_attend(mt); -- 다시 누르면 취소
  select count(*) into n from votes where meeting_id = mt and user_id = b; log := log || case when n = 0 then 'ok re-press-cancels; ' else 'FAIL re-press; ' end;
  perform vote_no(mt); perform vote_no(mt);
  select count(*) into n from votes where meeting_id = mt and user_id = b; log := log || case when n = 0 then 'ok no-twice; ' else 'FAIL no-twice; ' end;
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  perform vote_cancel_late(mt);
  select string_agg(name, ',' order by (choice = 'late'), seq) into t from votes where meeting_id = mt and choice <> 'no';
  log := log || case when t = '강지호,이수아,윤채원' then 'ok cancel-late-goes-last; ' else 'FAIL cancel-late '||t||'; ' end;

  -- 운영진: 정원은 참석 확정 인원(2명)보다 줄일 수 없다
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform save_meeting(club, mt, jsonb_build_object('title', '정원 2 모임', 'at', now() + interval '2 days', 'opens_at', now() - interval '1 hour',
    'closes_at', now() + interval '1 day', 'capacity', 1, 'open_rule', 'custom', 'close_rule', 'custom', 'guest_in_capacity', false));
    log := log || 'FAIL cap-below-seated; '; exception when others then log := log || 'ok cap-below-seated; '; end;
  perform save_meeting(club, mt, jsonb_build_object('title', '정원 2 모임', 'at', now() + interval '2 days', 'opens_at', now() - interval '1 hour',
    'closes_at', now() + interval '1 day', 'capacity', 2, 'open_rule', 'custom', 'close_rule', 'custom', 'guest_in_capacity', false));
  select guest_in_capacity::text into t from meetings where id = mt; log := log || case when t = 'true' then 'ok guest-cap-locked; ' else 'FAIL guest-cap-lock; ' end;

  -- 지금 마감 → 회원 3명이 정원 2를 넘으니 게스트는 대기
  perform close_now(mt);
  select count(*) into n from guests where meeting_id = mt and admitted; log := log || case when n = 0 then 'ok close-no-seat; ' else 'FAIL close '||n||'; ' end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin perform vote_no(mt); log := log || 'FAIL vote-after-close; '; exception when others then log := log || 'ok closed-locked; '; end;
  -- 마감 뒤 취소 처리: 윤채원, 이수아 → 회원 1명, 빈자리 1 → 게스트 참석
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform admin_cancel(mt, d, false);
  perform admin_cancel(mt, a, false);
  select count(*) into n from cancellations where meeting_id = mt; log := log || case when n = 2 then 'ok cancel-records; ' else 'FAIL records '||n||'; ' end;
  select count(*) into n from guests where meeting_id = mt and admitted; log := log || case when n = 1 then 'ok guest-admitted; ' else 'FAIL admitted '||n||'; ' end;

  -- 역할과 탈퇴
  begin perform set_member_role(club, a, 'member'); log := log || 'FAIL self-demote; '; exception when others then log := log || 'ok self-demote-blocked; '; end;
  begin perform leave_club(club); log := log || 'FAIL sole-admin-leave; '; exception when others then log := log || 'ok sole-admin-stays; '; end;
  perform remove_member(club, b);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from meetings; log := log || case when n = 0 then 'ok removed-sees-nothing; ' else 'FAIL removed '||n||'; ' end;
  perform join_club(code, '하늘');
  select status || '/' || rejoin into t from memberships where club_id = club and user_id = b; log := log || case when t = 'pending/true' then 'ok rejoin; ' else 'FAIL rejoin '||t||'; ' end;

  -- 정기 모임: 3일 뒤 첫 모임, 7일 전에 열림 → 바로 만들어진다
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  tpl := save_template(club, null, jsonb_build_object('title', '토요일 정기', 'first_at', now() + interval '3 days', 'repeat', 'weekly',
    'open_rule', '7', 'open_offset_ms', 7 * 86400000, 'close_rule', '1', 'close_offset_ms', 86400000, 'capacity', 8));
  select count(*) into n from meetings where template_id = tpl; log := log || case when n = 1 then 'ok template-created; ' else 'FAIL template '||n||'; ' end;
  perform set_template_skip(tpl, current_date + 400, true);
  select count(*) into n from meetings where template_id = tpl; log := log || case when n = 1 then 'ok template-once; ' else 'FAIL template-once '||n||'; ' end;
  begin perform set_template_skip(tpl, (select occurrence from meetings where template_id = tpl), true); log := log || 'FAIL skip-made; ';
  exception when others then log := log || 'ok skip-made-blocked; '; end;
  perform stop_template(tpl);
  select count(*) into n from meetings where template_id = tpl; log := log || case when n = 0 then 'ok stop; ' else 'FAIL stop '||n||'; ' end;

  -- 여러 요일: 내일과 모레 요일을 고르고 28일 전에 열면 28일 안의 회차가 모두 만들어진다
  tpl := save_template(club, null, jsonb_build_object('title', '두 요일', 'first_at', now() + interval '1 day', 'repeat', 'weekly', 'repeat_every', 2,
    'weekdays', jsonb_build_array(0, 1, 2, 3, 4, 5, 6), 'nths', '[]'::jsonb,
    'open_rule', 'custom', 'open_offset_ms', 28 * 86400000::bigint, 'close_rule', 'custom', 'close_offset_ms', 3600000));
  select count(*) into n from meetings where template_id = tpl; log := log || case when n between 13 and 15 then 'ok template-weekdays; ' else 'FAIL template-weekdays '||n||'; ' end;
  begin perform save_template(club, null, jsonb_build_object('title', '안 맞음', 'first_at', now() + interval '1 day', 'repeat', 'weekly',
    'weekdays', '[]'::jsonb, 'open_rule', '7', 'open_offset_ms', 7 * 86400000, 'close_rule', '1', 'close_offset_ms', 86400000)); log := log || 'FAIL template-first; ';
  exception when others then log := log || 'ok template-first-must-match; '; end;
  -- 겹치는 날을 건너뛰고 등록하면 그 회차는 만들어지지 않고, 고칠 때도 남는다
  tpl := save_template(club, null, jsonb_build_object('title', '건너뛰고 등록', 'first_at', now() + interval '3 days', 'repeat', 'weekly',
    'skips', jsonb_build_array(((now() + interval '3 days') at time zone 'Asia/Seoul')::date),
    'open_rule', '7', 'open_offset_ms', 7 * 86400000, 'close_rule', 'custom', 'close_offset_ms', 1800000));
  perform save_template(club, tpl, jsonb_build_object('title', '건너뛰고 등록', 'first_at', now() + interval '3 days', 'repeat', 'weekly',
    'open_rule', '7', 'open_offset_ms', 7 * 86400000, 'close_rule', 'custom', 'close_offset_ms', 1800000));
  select count(*) into n from meetings where template_id = tpl; log := log || case when n = 0 then 'ok template-skips; ' else 'FAIL template-skips '||n||'; ' end;
  -- 예전에 만든 정기 모임은 새 칸이 비어 있어도 그대로 반복한다
  log := log || case when occurs_on('2026-12-05', '2026-11-21', 'biweekly', 1, null, null) and not occurs_on('2026-11-28', '2026-11-21', 'biweekly', 1, null, null)
    and occurs_on('2027-02-28', '2027-01-31', 'monthlyDate', 1, null, null) and occurs_on('2026-12-26', '2026-11-28', 'monthlyNth', 1, null, null)
    then 'ok template-legacy; ' else 'FAIL template-legacy; ' end;

  raise exception 'RESULT: %', log;
end $test$;
