-- 게임 대진표와 점수 시험. 끝에 일부러 오류를 내어 모두 되돌린다. 결과는 오류 메시지의 "RESULT"에 담겨 나온다.
do $test$
declare
  games_was jsonb; pick jsonb; seen jsonb;
  u uuid[] := array(select gen_random_uuid() from generate_series(1, 14)); x uuid := gen_random_uuid();
  club uuid; mt uuid; few uuid; soon uuid; tpl uuid; big uuid; g games; n int; k int; c int; t text; before_ text; s text; log text := '';
  plain jsonb; bad text := '';
begin
  insert into auth.users (id, aud, role, email) select i, 'authenticated', 'authenticated', i || '@test.local' from unnest(u || x) i;
  update profiles set name = '사람' || array_position(u, id) where id = any (u);
  update profiles set name = '밖' where id = x;
  insert into clubs (id, name, code, created_by) values (gen_random_uuid(), '게임 시험', 'GAME01', u[1]) returning id into club;
  insert into memberships (club_id, user_id, role, status) select club, i, case when i = u[1] then 'admin' else 'member' end, 'approved' from unnest(u) i;

  -- 어떤 인원과 코트 수에서도 표가 맞는지. 4명은 세 게임, 5명부터 네 게임씩이고 한 라운드에 두 번 나오지 않는다
  insert into meetings (club_id, title, at, open_rule, opens_at, close_rule, closes_at, courts)
  values (club, '표', now() + interval '1 day', 'custom', now() - interval '5 days', 'custom', now() - interval '1 hour', 1) returning id into big;
  for n in 4..36 loop
    insert into game_players (meeting_id, person, name, seed, late_time)
      select big, i::text, i::text, case when i <= (case when n < 6 then 0 when n > 16 then 4 else 2 end) then i end, case when i = n then '10:00' end from generate_series(1, n) i;
    for c in 1..8 loop
      continue when n > 16 and c not in (3, 4, 6);
      update meetings set courts = c where id = big;
      perform build_draw(big);
      select count(*) into k from games where meeting_id = big;
      if k <> (case when n = 4 then 3 else n end) then bad := bad || format('games %s/%s ', n, c); end if;
      if exists (select 1 from (select p, count(*) q, count(distinct round) d from games g2, unnest(array[a1, a2, b1, b2]) p where g2.meeting_id = big group by p) z
                 where q <> (case when n = 4 then 3 else 4 end) or d <> q)
        or (select count(distinct p) from games g2, unnest(array[a1, a2, b1, b2]) p where g2.meeting_id = big) <> n then bad := bad || format('people %s/%s ', n, c); end if;
      if exists (select 1 from games where meeting_id = big group by round, court having count(*) > 1)
        or (select max(court) from games where meeting_id = big) > c then bad := bad || format('court %s/%s ', n, c); end if;
      if n <= 16 and (select max(round) from games where meeting_id = big) <> ceil(k::numeric / least(c, n / 4)) then bad := bad || format('round %s/%s ', n, c); end if;
      if exists (select 1 from games g2 join game_players p on p.meeting_id = big and p.person = g2.a1 join game_players q on q.meeting_id = big and q.person = g2.a2
                 where g2.meeting_id = big and p.seed > 0 and q.seed > 0)
        or exists (select 1 from games g2 join game_players p on p.meeting_id = big and p.person = g2.b1 join game_players q on q.meeting_id = big and q.person = g2.b2
                 where g2.meeting_id = big and p.seed > 0 and q.seed > 0) then bad := bad || format('seed %s/%s ', n, c); end if;
      -- 1라운드에 쉬는 자리가 있으면 늦게 오는 사람이 받는다
      if n - 4 * least(c, n / 4) > 6 and exists (select 1 from games where meeting_id = big and round = 1 and n::text in (a1, a2, b1, b2)) then bad := bad || format('late %s/%s ', n, c); end if;
    end loop;
    delete from games where meeting_id = big; delete from game_players where meeting_id = big;
  end loop;
  log := log || case when bad = '' then 'ok every-size-and-court; ' else 'FAIL tables ' || bad || '; ' end;
  delete from meetings where id = big;

  -- 투표를 받는 모임 하나: 회원 9명과 게스트 1명
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  plain := jsonb_build_object('title', '월례회', 'at', now() + interval '30 minutes', 'place', '', 'open_rule', 'custom', 'opens_at', now() - interval '1 day',
    'close_rule', 'custom', 'closes_at', now() + interval '10 minutes', 'guest_allowed', true, 'guest_in_capacity', false);
  mt := save_meeting(club, null, plain);
  select count(*) into n from meetings where id = mt and not games_on; log := log || case when n = 1 then 'ok off-by-default; ' else 'FAIL default; ' end;
  perform set_draw(mt, '{"games_on": true, "courts": 2, "court_names": ["5", ""]}');
  perform save_meeting(club, mt, plain || '{"title": "월례회2"}');
  select count(*) into n from meetings where id = mt and games_on and courts = 2 and court_names = '{5,""}'; log := log || case when n = 1 then 'ok old-screen-keeps-settings; ' else 'FAIL old-screen; ' end;
  begin perform set_draw(mt, '{"games_on": true, "courts": 2, "court_names": ["5", "5"]}'); log := log || 'FAIL same-name; '; exception when others then log := log || 'ok same-court-name; '; end;
  begin perform set_draw(mt, '{"games_on": true, "courts": 9}'); log := log || 'FAIL nine; '; exception when others then log := log || 'ok courts-to-eight; '; end;
  for k in 1..9 loop
    perform set_config('request.jwt.claims', json_build_object('sub', u[k], 'role', 'authenticated')::text, true);
    perform vote_attend(mt);
  end loop;
  perform add_guest(mt, '손님');
  begin perform set_draw(mt, '{"games_on": false, "courts": 2}'); log := log || 'FAIL member-setting; '; exception when others then log := log || 'ok member-cannot-set; '; end;
  begin perform ensure_draw(mt); log := log || 'FAIL inner; '; exception when insufficient_privilege then log := log || 'ok inner-closed; '; end;
  begin insert into games (meeting_id, grp, no, a1, a2, b1, b2) values (mt, 1, 99, 'a', 'b', 'c', 'd'); log := log || 'FAIL direct; '; exception when others then log := log || 'ok no-direct-write; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  select count(*) into n from games where meeting_id = mt; log := log || case when n = 0 then 'ok none-before-close; ' else 'FAIL early; ' end;
  perform close_now(mt);
  select count(*), max(round) into n, k from games where meeting_id = mt; log := log || case when n = 10 and k = 5 then 'ok made-at-close; ' else format('FAIL made %s %s; ', n, k) end;

  -- 점수 전에 참석자가 바뀌면 다시 만든다. 그대로면 바꾸지 않는다
  select string_agg(a1 || a2 || b1 || b2, ',' order by no) into before_ from games where meeting_id = mt;
  perform run_close_process(mt);
  select string_agg(a1 || a2 || b1 || b2, ',' order by no) into t from games where meeting_id = mt; log := log || case when t = before_ then 'ok same-people-same-draw; ' else 'FAIL reshuffled; ' end;
  perform admin_cancel(mt, u[9], true);
  select count(*) into n from games where meeting_id = mt; log := log || case when n = 9 then 'ok follows-cancel; ' else 'FAIL follow ' || n || '; ' end;

  -- 점수
  select * into g from games where meeting_id = mt and no = 1;
  begin perform set_score(g.id, 6, 6); log := log || 'FAIL six-six; '; exception when others then log := log || 'ok six-six-refused; '; end;
  begin perform set_score(g.id, null, 6); log := log || 'FAIL null-score; '; exception when others then log := log || 'ok empty-refused; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true);
  begin perform set_score(g.id, 6, 3); log := log || 'FAIL outsider; '; exception when others then log := log || 'ok outsider-refused; '; end;
  select count(*) into n from games where meeting_id = mt; log := log || case when n = 0 then 'ok outsider-sees-nothing; ' else 'FAIL outsider-sees; ' end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[12], 'role', 'authenticated')::text, true);
  begin perform set_score(g.id, 6, 3); log := log || 'FAIL absent; '; exception when others then log := log || 'ok absent-refused; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[2], 'role', 'authenticated')::text, true);
  perform set_score(g.id, 6, 3); perform set_score(g.id, 5, 6);
  select sa || ':' || sb || scored_name into t from games where id = g.id; log := log || case when t = '5:6사람2' then 'ok score-fixed; ' else 'FAIL score ' || coalesce(t, '-') || '; ' end;

  -- 점수가 있으면 참석자가 바뀌어도 그대로다. 코트 수를 바꾸면 남은 라운드만 다시 놓는다
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  perform admin_cancel(mt, u[8], false);
  select count(*) into n from games where meeting_id = mt; log := log || case when n = 9 then 'ok locked-by-score; ' else 'FAIL lock; ' end;
  perform set_draw(mt, '{"games_on": true, "courts": 1, "court_names": null}');
  select count(*), max(court), max(round) into n, k, c from games where meeting_id = mt; log := log || case when n = 9 and k = 1 and c = 9 then 'ok fewer-courts; ' else format('FAIL fewer %s %s %s; ', n, k, c) end;
  select count(*) into n from games where id = g.id and sa = 5 and round = 1; log := log || case when n = 1 then 'ok keeps-score; ' else 'FAIL keep; ' end;
  perform set_draw(mt, '{"games_on": false, "courts": 1}');
  begin perform set_score(g.id, 6, 0); log := log || 'FAIL off-score; '; exception when others then log := log || 'ok off-no-score; '; end;
  perform set_draw(mt, '{"games_on": true, "courts": 2}');
  select count(*) into n from games where id = g.id and sa = 5; log := log || case when n = 1 then 'ok back-on-keeps; ' else 'FAIL back-on; ' end;

  -- 손보기: 한 사람 빼고 한 사람 더하고 시드 둘
  begin perform remake_draw(mt, jsonb_build_array(jsonb_build_object('name', '열한글자가넘는긴이름입니다'))); log := log || 'FAIL long-name; '; exception when others then log := log || 'ok long-name; '; end;
  begin perform remake_draw(mt, (select jsonb_agg(jsonb_build_object('person', person, 'seed', 1)) from game_players where meeting_id = mt)); log := log || 'FAIL many-seeds; '; exception when others then log := log || 'ok seed-limit; '; end;
  begin perform remake_draw(mt, (select jsonb_agg(jsonb_build_object('person', person, 'out', true)) from game_players where meeting_id = mt)); log := log || 'FAIL nobody; '; exception when others then log := log || 'ok four-needed; '; end;
  select count(*) into n from games where id = g.id and sa = 5; log := log || case when n = 1 then 'ok refused-keeps-all; ' else 'FAIL refused; ' end;
  perform remake_draw(mt, jsonb_build_array(jsonb_build_object('person', u[7], 'out', true), jsonb_build_object('person', u[2], 'seed', 2), jsonb_build_object('person', u[3], 'seed', 1), jsonb_build_object('name', '갑자기')));
  select count(*), count(sa) into n, k from games where meeting_id = mt; log := log || case when n = 9 and k = 0 then 'ok remade; ' else format('FAIL remade %s %s; ', n, k) end;
  select string_agg(array_position(u, user_id) || '-' || slot, ',' order by seed) into t from game_players where meeting_id = mt and seed is not null; log := log || case when t = '3-1,2-4' then 'ok seed-slots-in-order; ' else 'FAIL seed-slots ' || coalesce(t, '-') || '; ' end;
  begin perform set_score(g.id, 6, 0); log := log || 'FAIL stale; '; exception when others then log := log || 'ok old-game-refused; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[2], 'role', 'authenticated')::text, true);
  begin perform remake_draw(mt, '[]'); log := log || 'FAIL member-remake; '; exception when others then log := log || 'ok member-cannot-remake; '; end;
  -- 취소한 u[8]은 빠지고, 뺀 사람과 더한 사람은 남는다
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  perform run_close_process(mt);
  select count(*) filter (where not out) || '/' || count(*) filter (where out) || '/' || count(*) filter (where person like 'add:%') into t from game_players where meeting_id = mt;
  log := log || case when t = '8/1/1' then 'ok keeps-edits; ' else 'FAIL edits ' || t || '; ' end;

  -- 취소한 모임은 만들지 않고, 되돌리면 만든다
  perform set_meeting_canceled(mt, true); perform admin_cancel(mt, u[6], false);
  select count(*) into n from games where meeting_id = mt; log := log || case when n = 8 then 'ok canceled-untouched; ' else 'FAIL canceled ' || n || '; ' end;
  perform set_meeting_canceled(mt, false);
  select count(*) into n from games where meeting_id = mt; log := log || case when n = 7 then 'ok restored-follows; ' else 'FAIL restored ' || n || '; ' end;

  -- 예약 작업: 마감되면 만든다. 4명이 안 되면 사람만 적어 두고, 최소 인원 미달이면 만들지 않는다. 한 시간 전부터 점수를 적는다
  execute 'reset role';
  insert into meetings (club_id, title, at, open_rule, opens_at, close_rule, closes_at, games_on, courts)
  values (club, '내일', now() + interval '1 day', 'custom', now() - interval '5 days', 'custom', now() - interval '1 minute', true, 3) returning id into soon;
  insert into meetings (club_id, title, at, min_people, open_rule, opens_at, close_rule, closes_at, games_on, courts)
  values (club, '미달', now() + interval '1 day', 9, 'custom', now() - interval '5 days', 'custom', now() - interval '1 minute', true, 3) returning id into few;
  insert into votes (meeting_id, user_id, choice, name) select soon, u[i], 'attend', '사람' from generate_series(1, 3) i;
  insert into votes (meeting_id, user_id, choice, name) select few, u[i], 'attend', '사람' from generate_series(1, 5) i;
  perform run_scheduled_jobs();
  select (select count(*) from game_players where meeting_id = soon) || '/' || (select count(*) from games where meeting_id = soon) || '/' || (select count(*) from game_players where meeting_id = few) into t;
  log := log || case when t = '3/0/0' then 'ok too-few; ' else 'FAIL too-few ' || t || '; ' end;
  insert into votes (meeting_id, user_id, choice, name, late_time) values (soon, u[4], 'late', '사람', '10:00');
  perform run_scheduled_jobs();
  select count(*) into n from games where meeting_id = soon; log := log || case when n = 3 then 'ok four-people-three-games; ' else 'FAIL four ' || n || '; ' end;
  execute 'set local role authenticated';
  begin perform set_score((select id from games where meeting_id = soon and no = 1), 6, 0); log := log || 'FAIL too-early; '; exception when others then log := log || 'ok one-hour-before; '; end;
  -- 모임 시각이 지나면 참석자가 바뀌어도 그대로다
  execute 'reset role';
  update meetings set at = now(), closes_at = now() - interval '1 minute' where id = soon;
  delete from votes where meeting_id = soon and user_id = u[4];
  perform ensure_draw(soon);
  select count(*) into n from games where meeting_id = soon; log := log || case when n = 3 then 'ok locked-by-time; ' else 'FAIL time ' || n || '; ' end;

  -- 지난 기록으로 시드를 고른다. u1은 4승, u2는 3승 1패, u3은 2승 2패, u4는 4패, u5는 3승뿐이라 게임 수가 모자란다
  insert into meetings (club_id, title, at, open_rule, opens_at, close_rule, closes_at, games_on, courts)
  values (club, '지난 기록', now() - interval '7 days', 'custom', now() - interval '12 days', 'custom', now() - interval '8 days', true, 1) returning id into big;
  insert into games (meeting_id, grp, no, a1, a2, b1, b2, sa, sb) values
    (big, 1, 1, u[1], u[2], u[4], 'z', 6, 1), (big, 1, 2, u[1], u[2], u[4], 'z', 6, 1), (big, 1, 3, u[1], u[2], u[4], u[3], 6, 1),
    (big, 1, 4, u[1], u[3], u[4], u[2], 6, 1), (big, 1, 5, u[5], u[3], 'y', 'z', 6, 0), (big, 1, 6, u[5], 'x', u[3], 'z', 6, 0), (big, 1, 7, u[5], 'x', 'y', 'z', 6, 0);
  insert into meetings (club_id, title, at, open_rule, opens_at, close_rule, closes_at, games_on, courts)
  values (club, '시드', now() + interval '30 minutes', 'custom', now() - interval '5 days', 'custom', now() - interval '1 minute', true, 2) returning id into soon;
  insert into votes (meeting_id, user_id, choice, name) select soon, u[i], 'attend', '사람' from generate_series(1, 11) i;
  -- 앞의 시험에서 적힌 점수가 섞이지 않게 다른 모임은 끈다
  update meetings set games_on = false where club_id = club and id not in (big, soon);
  perform ensure_draw(soon);
  select string_agg(array_position(u, user_id)::text, ',' order by seed) into t from game_players where meeting_id = soon and seed is not null;
  log := log || case when t = '1,2,3' then 'ok seeds-from-record; ' else 'FAIL seeds ' || coalesce(t, '-') || '; ' end;
  select string_agg(slot::text, ',' order by seed) into t from game_players where meeting_id = soon and seed is not null; log := log || case when t = '1,5,8' then 'ok seeds-get-seed-slots; ' else 'FAIL seed slots; ' end;
  delete from votes where meeting_id = soon and user_id in (u[9], u[10], u[11]); perform ensure_draw(soon);
  select string_agg(array_position(u, user_id)::text, ',' order by seed) into t from game_players where meeting_id = soon and seed is not null;
  log := log || case when t = '1,2' then 'ok best-first-when-fewer; ' else 'FAIL fewer-seeds ' || coalesce(t, '-') || '; ' end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  perform remake_draw(soon, jsonb_build_array(jsonb_build_object('person', u[1], 'seed', null), jsonb_build_object('person', u[4], 'seed', 1), jsonb_build_object('person', u[2], 'seed', 2)));
  -- 순번: 승률과 득실차 순이고 기록이 없는 사람은 뒤, 더한 사람은 맨 뒤다
  select string_agg(coalesce(array_position(u, (r->>'person')::uuid)::text, '?'), ',' order by (r->>'no')::int) into t from jsonb_array_elements(draw_records(soon)) r;
  log := log || case when t ~ '^5,1,2,3,4,[678],[678],[678]$' then 'ok order-from-record; ' else 'FAIL order ' || coalesce(t, '-') || '; ' end;
  -- 미리 보기는 아무것도 바꾸지 않고, 정하면 미리 본 그대로 만들어진다
  select jsonb_agg(to_jsonb(gg) order by gg.no) into games_was from games gg where meeting_id = soon;
  pick := jsonb_build_array(jsonb_build_object('person', u[4], 'seed', 1), jsonb_build_object('person', u[2], 'seed', 2), jsonb_build_object('person', u[6], 'out', true), jsonb_build_object('name', '나중'), jsonb_build_object('name', '가장'));
  seen := preview_draw(soon, pick);
  select count(*) into n from game_players where meeting_id = soon and person like 'add:%';
  log := log || case when n = 0 and games_was = (select jsonb_agg(to_jsonb(gg) order by gg.no) from games gg where meeting_id = soon) then 'ok preview-changes-nothing; ' else 'FAIL preview-changed; ' end;
  log := log || case when jsonb_array_length(seen) = 9 and seen = preview_draw(soon, pick) then 'ok preview-same-each-time; ' else 'FAIL preview-differs; ' end;
  begin perform remake_draw(soon, pick, '[]'); log := log || 'FAIL unseen; '; exception when others then log := log || 'ok changed-since-preview; '; end;
  perform remake_draw(soon, pick, seen);
  -- 9명 표의 시드 번호는 1, 4, 8이라 나머지는 순번대로 2, 3, 5, 6, 7, 8, 9번을 받는다
  select string_agg(coalesce(array_position(u, p.user_id)::text, p.name) || '-' || p.slot, ',' order by p.slot) into t from game_players p where meeting_id = soon and not out;
  log := log || case when t ~ '^4-1,5-2,1-3,2-4,3-5,[78]-6,[78]-7,가장-8,나중-9$' then 'ok rest-in-order; ' else 'FAIL rest ' || coalesce(t, '-') || '; ' end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[2], 'role', 'authenticated')::text, true);
  begin perform preview_draw(soon, '[]'); log := log || 'FAIL member-preview; '; exception when others then log := log || 'ok member-cannot-preview; '; end;
  begin perform draw_records(soon); log := log || 'FAIL member-records; '; exception when others then log := log || 'ok member-cannot-see-records; '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  delete from game_players where meeting_id = soon and person like 'add:%'; update game_players set out = false where meeting_id = soon;
  delete from votes where meeting_id = soon and user_id = u[8]; perform ensure_draw(soon);
  select string_agg(array_position(u, user_id)::text, ',' order by seed) into t from game_players where meeting_id = soon and seed is not null;
  log := log || case when t = '4,2' then 'ok hand-picked-stay; ' else 'FAIL hand ' || coalesce(t, '-') || '; ' end;
  update meetings set canceled_at = now() where id = big; update meetings set seeds_by_hand = false where id = soon;
  delete from votes where meeting_id = soon and user_id = u[7]; perform ensure_draw(soon);
  select count(*) into n from game_players where meeting_id = soon and seed is not null; log := log || case when n = 0 then 'ok canceled-not-counted; ' else 'FAIL canceled-counted; ' end;

  -- 정기 모임의 설정이 회차에 복사된다
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u[1], 'role', 'authenticated')::text, true);
  tpl := save_template(club, null, jsonb_build_object('title', '정기', 'first_at', now() + interval '2 days', 'repeat', 'weekly', 'place', '', 'open_rule', '7',
    'open_offset_ms', 7 * 86400000, 'close_rule', '1', 'close_offset_ms', 86400000, 'games_on', true, 'courts', 4, 'court_names', '["A", "B", "", ""]'::jsonb));
  select count(*) into n from meetings where template_id = tpl and games_on and courts = 4 and court_names[2] = 'B'; log := log || case when n >= 1 then 'ok copied-to-meeting; ' else 'FAIL copied; ' end;
  perform save_template(club, tpl, jsonb_build_object('title', '정기2', 'first_at', now() + interval '2 days', 'repeat', 'weekly', 'place', '', 'open_rule', '7',
    'open_offset_ms', 7 * 86400000, 'close_rule', '1', 'close_offset_ms', 86400000));
  select count(*) into n from templates where id = tpl and games_on and courts = 4; log := log || case when n = 1 then 'ok old-regular-screen-keeps; ' else 'FAIL regular; ' end;

  raise exception 'RESULT: %', log;
end $test$;
