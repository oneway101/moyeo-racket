-- 모임 공지와 안내, 댓글.
-- 공지는 그때그때 알리는 소식, 안내는 준비물이나 주차처럼 늘 필요한 정보다. 둘 다 운영진만 쓴다.

alter table public.meetings
  add column notice text not null default '' check (char_length(notice) <= 300),
  add column notice_at timestamptz,
  add column notice_by uuid references auth.users (id) on delete set null,
  add column guide text not null default '' check (char_length(guide) <= 500);

-- 넘긴 것만 바꾼다. null이면 그대로 두고, 빈 글자면 지운다
create function public.set_meeting_notes(p_meeting uuid, p_notice text, p_guide text) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; n text; g text;
begin
  select * into m from meetings where id = p_meeting;
  if m.id is null or not is_admin(m.club_id) then perform fail('운영진만 할 수 있어요'); end if;
  n := btrim(coalesce(p_notice, m.notice), E' \n\r\t');
  g := btrim(coalesce(p_guide, m.guide), E' \n\r\t');
  if char_length(n) > 300 then perform fail('공지는 300자까지 적을 수 있어요'); end if;
  if char_length(g) > 500 then perform fail('안내는 500자까지 적을 수 있어요'); end if;
  -- 누가 언제 썼는지는 공지 내용이 바뀔 때만 새로 적는다
  update meetings set guide = g, notice = n,
    notice_at = case when n = '' then null when n = m.notice then m.notice_at else now() end,
    notice_by = case when n = '' then null when n = m.notice then m.notice_by else auth.uid() end
  where id = p_meeting;
end $$;

-- 정기 모임의 새 회차는 바로 앞 회차의 안내를 이어받는다. 공지는 이어받지 않는다
create function public.copy_guide() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.template_id is not null and new.guide = '' then
    new.guide := coalesce((select guide from meetings where template_id = new.template_id and occurrence < new.occurrence
      order by occurrence desc limit 1), '');
  end if;
  return new;
end $$;

create trigger meetings_copy_guide before insert on public.meetings
for each row execute function public.copy_guide();

-- ── 댓글 ────────────────────────────────────────────────────────────────

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- 쓸 때의 이름. 클럽에서 빠진 사람의 댓글에도 이름을 남긴다
  name text not null,
  nick text not null default '',
  body text not null check (char_length(body) between 1 and 300),
  created_at timestamptz not null default now()
);
create index on public.comments (meeting_id, created_at);
alter table public.comments enable row level security;
-- 모임을 볼 수 없는 사람(시작 전 모임의 회원 포함)에게는 댓글도 보이지 않는다
create policy "모임을 볼 수 있는 사람" on public.comments for select
  using (exists (select 1 from public.meetings m where m.id = meeting_id and public.is_member(m.club_id)));

-- 마감된 모임에도 쓸 수 있다
create function public.add_comment(p_meeting uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings; b text := btrim(p_body, E' \n\r\t'); nk text;
begin
  select * into m from meetings where id = p_meeting;
  if m.id is null or not is_member(m.club_id) or (m.opens_at > now() and not is_admin(m.club_id)) then
    perform fail('모임을 찾지 못했어요');
  end if;
  if coalesce(char_length(b), 0) not between 1 and 300 then perform fail('댓글은 1자 이상 300자 이하로 적어 주세요'); end if;
  select nick into nk from memberships where club_id = m.club_id and user_id = auth.uid();
  insert into comments (meeting_id, user_id, name, nick, body) values (p_meeting, auth.uid(), my_name(), coalesce(nk, ''), b);
end $$;

-- 쓴 사람과 운영진이 지울 수 있다
create function public.delete_comment(p_comment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare k comments; c uuid;
begin
  select * into k from comments where id = p_comment;
  if k.id is null then return; end if;
  select club_id into c from meetings where id = k.meeting_id;
  if not is_admin(c) and not (k.user_id = auth.uid() and is_member(c)) then perform fail('내가 쓴 댓글만 지울 수 있어요'); end if;
  delete from comments where id = p_comment;
end $$;

revoke execute on function public.set_meeting_notes(uuid, text, text), public.add_comment(uuid, text), public.delete_comment(uuid),
  public.copy_guide() from public, anon, authenticated;
grant execute on function public.set_meeting_notes(uuid, text, text), public.add_comment(uuid, text), public.delete_comment(uuid) to authenticated;
