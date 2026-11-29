-- 모여라켓 데이터베이스
-- 화면에서 숨기는 것과 별개로, 읽기는 행 단위 보안(RLS)으로, 쓰기는 아래 함수로만 허용한다.
-- 시각은 모두 timestamptz로 저장하고, 날짜 계산은 한국 시간(Asia/Seoul)으로 한다.

create extension if not exists pgcrypto;

-- ── 테이블 ──────────────────────────────────────────────────────────────

-- 로그인한 사람. 실명은 첫 로그인 때 한 번 정하고 모든 클럽에서 같이 쓴다
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text check (name is null or char_length(name) between 1 and 10),
  created_at timestamptz not null default now()
);

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 20),
  -- 초대 코드: 헷갈리는 글자(0, O, 1, I, L)를 뺀 영문 대문자와 숫자 여섯 자리
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 클럽 가입. 역할과 승인은 클럽마다 따로다
create table public.memberships (
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  -- removed: 운영진이 탈퇴 처리함. 본인이 다시 가입 신청하면 pending으로 돌아간다
  status text not null default 'pending' check (status in ('pending', 'approved', 'removed')),
  nick text not null default '' check (char_length(nick) <= 6),
  rejoin boolean not null default false,
  requested_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

-- 정기 모임 설정. 회차마다 투표 시작 시각이 되면 이 설정으로 모임이 만들어진다
create table public.templates (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 50),
  first_at timestamptz not null,
  repeat text not null check (repeat in ('weekly', 'biweekly', 'monthlyDate', 'monthlyNth')),
  end_date date,
  place text not null default '' check (char_length(place) <= 100),
  capacity int check (capacity between 1 and 999),
  min_people int check (min_people between 1 and 999),
  open_rule text not null,
  open_offset interval not null,
  close_rule text not null,
  close_offset interval not null,
  guest_allowed boolean not null default true,
  guest_in_capacity boolean not null default false,
  skips date[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 50),
  at timestamptz not null,
  place text not null default '' check (char_length(place) <= 100),
  capacity int check (capacity between 1 and 999),
  min_people int check (min_people between 1 and 999),
  open_rule text not null,
  opens_at timestamptz not null,
  close_rule text not null,
  closes_at timestamptz not null,
  guest_allowed boolean not null default true,
  guest_in_capacity boolean not null default false,
  template_id uuid references public.templates (id) on delete set null,
  occurrence date,
  created_at timestamptz not null default now(),
  check (opens_at < closes_at and closes_at <= at),
  -- 한 정기 모임에서 같은 회차의 모임은 하나뿐이다
  unique (template_id, occurrence)
);
create index on public.meetings (club_id, at);

create sequence public.vote_seq;

-- 투표. 순번(seq)이 작을수록 먼저다. 참석과 대기는 화면에서 순번과 정원으로 계산한다
create table public.votes (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  choice text not null check (choice in ('attend', 'late', 'no')),
  seq bigint not null default nextval('public.vote_seq'),
  late_time text check (late_time is null or late_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  -- 투표할 때의 이름. 클럽에서 빠진 사람도 명단에 남기려고 적어 둔다
  name text not null,
  nick text not null default '',
  primary key (meeting_id, user_id)
);

create table public.guests (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  host_id uuid not null references auth.users (id) on delete cascade,
  host_name text not null,
  name text not null check (char_length(name) between 1 and 20),
  seq bigint not null default nextval('public.vote_seq'),
  -- 마감 처리에서 자리를 받았는지. 한 번 받으면 투표를 다시 열어도 그대로다
  admitted boolean not null default false,
  primary key (meeting_id, host_id)
);

-- 마감 뒤에 운영진이 취소 처리한 기록
create table public.cancellations (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  user_id uuid not null,
  is_guest boolean not null,
  name text not null,
  nick text not null default '',
  guest_of text,
  at timestamptz not null default now()
);

-- 받을 알림 종류. 회원 단위라 그 회원의 모든 기기에 같이 적용된다
create table public.notify_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  start boolean not null default true,
  soon boolean not null default true,
  promote boolean not null default true,
  eve boolean not null default true,
  cancel boolean not null default true
);

-- ── 가입하면 profiles 줄을 만든다 ──────────────────────────────────────

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ── 권한 확인 도우미 ────────────────────────────────────────────────────

create function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where club_id = c and user_id = auth.uid() and status = 'approved')
$$;

create function public.is_admin(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where club_id = c and user_id = auth.uid() and status = 'approved' and role = 'admin')
$$;

-- 두 사람이 같은 클럽에 있는지 (명단에 이름을 보여줄 수 있는지)
create function public.shares_club(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships mine join memberships theirs on theirs.club_id = mine.club_id
    where mine.user_id = auth.uid() and mine.status = 'approved' and theirs.user_id = other
      and (theirs.status = 'approved' or mine.role = 'admin')
  ) or exists (
    -- 투표나 게스트로 명단에 남은 사람(탈퇴 처리된 사람 포함)
    select 1 from votes v join meetings m on m.id = v.meeting_id
    where v.user_id = other and public.is_member(m.club_id)
  )
$$;

-- ── 읽기 권한 (RLS). 쓰기 정책은 두지 않아 아래 함수로만 바꿀 수 있다 ──

alter table public.profiles enable row level security;
alter table public.clubs enable row level security;
alter table public.memberships enable row level security;
alter table public.templates enable row level security;
alter table public.meetings enable row level security;
alter table public.votes enable row level security;
alter table public.guests enable row level security;
alter table public.cancellations enable row level security;
alter table public.notify_settings enable row level security;

create policy "본인과 같은 클럽 사람" on public.profiles for select
  using (id = auth.uid() or public.shares_club(id));

create policy "가입했거나 신청한 클럽" on public.clubs for select
  using (exists (select 1 from public.memberships where club_id = clubs.id and user_id = auth.uid()));

create policy "내 가입, 같은 클럽의 회원, 운영진은 신청자까지" on public.memberships for select
  using (
    user_id = auth.uid()
    or (status = 'approved' and public.is_member(club_id))
    or public.is_admin(club_id)
  );

create policy "운영진만" on public.templates for select using (public.is_admin(club_id));

-- 시작 전 모임은 회원에게 보이지 않는다
create policy "승인된 회원, 시작 전은 운영진만" on public.meetings for select
  using (public.is_member(club_id) and (opens_at <= now() or public.is_admin(club_id)));

create policy "모임을 볼 수 있는 사람" on public.votes for select
  using (exists (select 1 from public.meetings m where m.id = meeting_id and public.is_member(m.club_id)));
create policy "모임을 볼 수 있는 사람" on public.guests for select
  using (exists (select 1 from public.meetings m where m.id = meeting_id and public.is_member(m.club_id)));
create policy "모임을 볼 수 있는 사람" on public.cancellations for select
  using (exists (select 1 from public.meetings m where m.id = meeting_id and public.is_member(m.club_id)));

create policy "본인 것 읽기" on public.notify_settings for select using (user_id = auth.uid());
create policy "본인 것 만들기" on public.notify_settings for insert with check (user_id = auth.uid());
create policy "본인 것 고치기" on public.notify_settings for update using (user_id = auth.uid());
