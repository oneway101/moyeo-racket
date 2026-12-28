-- 운영진의 모임 취소와 "그래도 테니스 치셨나요?" 시험. 끝에 일부러 오류를 내어 모두 되돌린다. 결과는 오류 메시지의 "RESULT"에 담겨 나온다.
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  club uuid; past uuid; few uuid; soon uuid; ready uuid; ok_mt uuid; n int; t text; log text := '';
begin
  insert into auth.users (id, aud, role, email) values
    (a, 'authenticated', 'authenticated', 'xa@test.local'), (b, 'authenticated', 'authenticated', 'xb@test.local'),
    (c, 'authenticated', 'authenticated', 'xc@test.local'), (d, 'authenticated', 'authenticated', 'xd@test.local');
  update profiles set name = '이름' where id in (a, b, c, d);
  insert into clubs (id, name, code, created_by) values (gen_random_uuid(), '취소 시험', 'CANC01', a) returning id into club;
  insert into memberships (club_id, user_id, role, status) values
    (club, a, 'admin', 'approved'), (club, b, 'member', 'approved'), (club, c, 'member', 'approved');
  insert into meetings (club_id, title, at, open_rule, opens_at, close_rule, closes_at)
  values (club, '지난 모임', now() - interval '1 day', 'custom', now() - interval '5 days', 'custom', now() - interval '2 days') returning id into past;
  insert into meetings (club_id, title, at, min_people, open_rule, opens_at, close_rule, closes_at)
  values (club, '미달 모임', now() - interval '1 day', 3, 'custom', now() - interval '5 days', 'custom', now() - interval '2 days') returning id into few;
  insert into meetings (club_id, title, at, min_people, open_rule, opens_at, close_rule, closes_at)
  values (club, '열린 모임', now() - interval '1 day', 1, 'custom', now() - interval '5 days', 'custom', now() - interval '2 days') returning id into ok_mt;
  insert into meetings (club_id, title, at, open_rule, opens_at, close_rule, closes_at)
  values (club, '다가오는 모임', now() + interval '20 hours', 'custom', now() - interval '2 days', 'custom', now() + interval '2 hours') returning id into soon;
  insert into meetings (club_id, title, at, open_rule, opens_at, close_rule, closes_at)
  values (club, '시작 전 모임', now() + interval '9 days', 'custom', now() + interval '2 days', 'custom', now() + interval '8 days') returning id into ready;
  insert into votes (meeting_id, user_id, choice, name)
    select m, u, case when u = c then 'no' else 'attend' end, '이름' from unnest(array[past, few, ok_mt, soon]) m, unnest(array[b, c]) u;

  execute 'set local role authenticated';
  -- 회원 B
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform set_meeting_canceled(past, true); log := log || 'FAIL member-cancel; '; exception when others then log := log || 'ok member-cannot-cancel; '; end;
  begin perform set_played(past, true); log := log || 'FAIL played-not-canceled; '; exception when others then log := log || 'ok not-canceled-not-asked; '; end;
  begin perform set_played(ok_mt, true); log := log || 'FAIL played-enough; '; exception when others then log := log || 'ok enough-people-not-asked; '; end;
  perform set_played(few, true);
  select count(*) into n from votes where meeting_id = few and user_id = b and played; log := log || case when n = 1 then 'ok few-played; ' else 'FAIL few-played; ' end;

  -- 운영진 A가 취소
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform set_meeting_canceled(ready, true); log := log || 'FAIL cancel-ready; '; exception when others then log := log || 'ok cannot-cancel-ready; '; end;
  perform set_meeting_canceled(past, true); perform set_meeting_canceled(soon, true);
  begin perform set_played(past, true); log := log || 'FAIL nonvoter-played; '; exception when others then log := log || 'ok non-voter-cannot-answer; '; end;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_played(past, true); perform set_played(past, false);
  select count(*) into n from votes where meeting_id = past and user_id = b and played = false; log := log || case when n = 1 then 'ok answer-changes; ' else 'FAIL answer-changes; ' end;
  begin perform set_played(soon, true); log := log || 'FAIL played-early; '; exception when others then log := log || 'ok not-before-meeting; '; end;
  begin perform vote_no(soon); log := log || 'FAIL vote-canceled; '; exception when others then log := log || 'ok canceled-closes-vote; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin perform set_played(past, true); log := log || 'FAIL no-voter-played; '; exception when others then log := log || 'ok decliner-cannot-answer; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  begin perform set_played(past, true); log := log || 'FAIL outsider-played; '; exception when others then log := log || 'ok outsider-cannot-answer; '; end;

  -- 알림: 취소한 다가오는 모임은 참석한 B에게 취소만 알린다
  execute 'reset role';
  perform queue_notifications();
  select string_agg(kind || (user_id = b), ',') into t from notifications where meeting_id = soon;
  log := log || case when t = 'canceltrue' then 'ok cancel-push-only; ' else 'FAIL cancel-push ' || coalesce(t, '-') || '; ' end;
  select count(*) into n from notifications where meeting_id = past; log := log || case when n = 0 then 'ok past-no-push; ' else 'FAIL past-push; ' end;

  -- 되돌리면 다시 투표할 수 있고 답이 지워진다
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_meeting_canceled(past, false); perform set_meeting_canceled(soon, false);
  select count(*) into n from votes where meeting_id = past and played is not null; log := log || case when n = 0 then 'ok undo-clears-answers; ' else 'FAIL undo-clears; ' end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform vote_no(soon);
  select choice into t from votes where meeting_id = soon and user_id = b; log := log || case when t = 'no' then 'ok undo-reopens; ' else 'FAIL undo-reopens; ' end;

  raise exception 'RESULT: %', log;
end $test$;
