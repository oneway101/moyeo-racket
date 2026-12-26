-- 공지, 안내, 댓글 시험. 끝에 일부러 오류를 내어 모두 되돌린다. 결과는 오류 메시지의 "RESULT"에 담겨 나온다.
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  club uuid; code text; mt uuid; mt2 uuid; tpl uuid; k uuid; kb uuid; n int; t text; log text := '';
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'a@test.local'), (b, 'authenticated', 'authenticated', 'b@test.local'),
    (c, 'authenticated', 'authenticated', 'c@test.local'), (d, 'authenticated', 'authenticated', 'd@test.local');
  execute 'set local role authenticated';

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_my_name('이수아');
  club := create_club('주말 복식 모임', '수아');
  select clubs.code into code from clubs where id = club;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_my_name('정하늘'); perform join_club(code, '하늘');
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform set_my_name('강지호'); perform join_club(code, '');
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  perform set_my_name('윤채원');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform approve_member(club, b); perform approve_member(club, c);
  mt := save_meeting(club, null, jsonb_build_object('title', '열린 모임', 'at', now() + interval '2 days', 'opens_at', now() - interval '1 hour',
    'closes_at', now() + interval '1 day', 'open_rule', 'custom', 'close_rule', 'custom'));
  mt2 := save_meeting(club, null, jsonb_build_object('title', '시작 전 모임', 'at', now() + interval '10 days', 'opens_at', now() + interval '3 days',
    'closes_at', now() + interval '9 days', 'open_rule', 'custom', 'close_rule', 'custom'));

  -- 공지와 안내
  perform set_meeting_notes(mt, E'  코트가 바뀌었어요\n', '준비물: 물');
  select notice || '/' || guide || '/' || (notice_by = a) || '/' || (notice_at is not null) into t from meetings where id = mt;
  log := log || case when t = '코트가 바뀌었어요/준비물: 물/true/true' then 'ok notes-saved; ' else 'FAIL notes '||coalesce(t, 'null')||'; ' end;
  perform set_meeting_notes(mt, null, '');
  select notice || '/' || guide into t from meetings where id = mt;
  log := log || case when t = '코트가 바뀌었어요/' then 'ok null-keeps; ' else 'FAIL null-keeps '||t||'; ' end;
  perform set_meeting_notes(mt, '', null);
  select count(*) into n from meetings where id = mt and notice = '' and notice_at is null and notice_by is null;
  log := log || case when n = 1 then 'ok notice-cleared; ' else 'FAIL notice-cleared; ' end;
  begin perform set_meeting_notes(mt, repeat('가', 301), null); log := log || 'FAIL notice-300; '; exception when others then log := log || 'ok notice-300; '; end;
  perform add_comment(mt, '운영진 댓글');
  perform add_comment(mt2, '시작 전 댓글');

  -- 회원 B
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform set_meeting_notes(mt, 'x', null); log := log || 'FAIL member-notes; '; exception when others then log := log || 'ok member-cannot-write-notes; '; end;
  select count(*) into n from comments; log := log || case when n = 1 then 'ok ready-comments-hidden; ' else 'FAIL ready-comments '||n||'; ' end;
  begin perform add_comment(mt2, 'x'); log := log || 'FAIL comment-ready; '; exception when others then log := log || 'ok no-comment-before-open; '; end;
  begin perform add_comment(mt, E' \n '); log := log || 'FAIL comment-empty; '; exception when others then log := log || 'ok comment-empty; '; end;
  begin perform add_comment(mt, null); log := log || 'FAIL comment-null; '; exception when others then log := log || 'ok comment-null; '; end;
  begin insert into comments (meeting_id, user_id, name, body) values (mt, a, '이수아', 'x'); log := log || 'FAIL direct-comment; ';
  exception when others then log := log || 'ok direct-comment-blocked; '; end;
  perform add_comment(mt, '저도 가요');
  select id, name || '/' || nick into kb, t from comments where user_id = b;
  log := log || case when t = '정하늘/하늘' then 'ok comment-name; ' else 'FAIL comment-name '||t||'; ' end;
  select id into k from comments where user_id = a;
  begin perform delete_comment(k); log := log || 'FAIL delete-others; '; exception when others then log := log || 'ok cannot-delete-others; '; end;
  perform delete_comment(kb);
  select count(*) into n from comments where id = kb; log := log || case when n = 0 then 'ok delete-mine; ' else 'FAIL delete-mine; ' end;

  -- 운영진은 다른 사람의 댓글도 지운다
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform add_comment(mt, '지울 댓글');
  select id into k from comments where user_id = c;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform delete_comment(k);
  select count(*) into n from comments where id = k; log := log || case when n = 0 then 'ok admin-deletes; ' else 'FAIL admin-deletes; ' end;

  -- 클럽 밖 사람
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  select count(*) into n from comments; log := log || case when n = 0 then 'ok outsider-sees-nothing; ' else 'FAIL outsider '||n||'; ' end;
  begin perform add_comment(mt, 'x'); log := log || 'FAIL outsider-comment; '; exception when others then log := log || 'ok outsider-cannot-comment; '; end;

  -- 정기 모임의 새 회차는 앞 회차의 안내만 이어받는다
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  tpl := save_template(club, null, jsonb_build_object('title', '매주 정기', 'first_at', now() + interval '3 days', 'repeat', 'weekly',
    'open_rule', '7', 'open_offset_ms', 7 * 86400000, 'close_rule', '1', 'close_offset_ms', 86400000));
  select id into mt from meetings where template_id = tpl;
  perform set_meeting_notes(mt, '이번만 공지', '주차: 남문');
  execute 'reset role';
  insert into meetings (club_id, title, at, open_rule, opens_at, close_rule, closes_at, template_id, occurrence)
    select club_id, title, at + interval '7 days', open_rule, opens_at + interval '7 days', close_rule, closes_at + interval '7 days', template_id, occurrence + 7
    from meetings where id = mt;
  select notice || '/' || guide into t from meetings where template_id = tpl order by occurrence desc limit 1;
  log := log || case when t = '/주차: 남문' then 'ok guide-carries; ' else 'FAIL guide-carries '||t||'; ' end;

  raise exception 'RESULT: %', log;
end $test$;
