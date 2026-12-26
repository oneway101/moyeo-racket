-- 모임 링크를 카톡방에 공유했을 때의 미리보기와, 로그인 전 화면에 보여줄 정보.
-- 링크(짐작할 수 없는 모임 id)를 아는 사람은 로그인하지 않아도 읽을 수 있으므로 여기서 돌려주는 것이 공개 범위의 전부다.
-- 참석자 이름과 인원, 정원은 돌려주지 않는다. 시작 전 모임은 회원에게도 보이지 않으니 여기서도 없는 것으로 친다.
create function public.share_preview(p_meeting uuid)
returns table (title text, at timestamptz, place text, closes_at timestamptz, club_name text)
language sql stable security definer set search_path = public as $$
  select m.title, m.at, m.place, m.closes_at, c.name
  from meetings m join clubs c on c.id = m.club_id
  where m.id = p_meeting and m.opens_at <= now()
$$;

revoke execute on function public.share_preview(uuid) from public;
grant execute on function public.share_preview(uuid) to anon, authenticated;
