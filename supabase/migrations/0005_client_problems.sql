-- 휴대폰에서 일어난 문제 기록. 실제 기기에서만 생기는 문제(알림 등록 실패 등)를 찾으려고 남긴다.
-- 로그인한 사람만 쓸 수 있고, 아무도 읽을 수 없다(관리 API로만 본다). 30일 뒤 지운다.
create table public.client_problems (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  place text not null check (char_length(place) <= 60),
  message text not null check (char_length(message) <= 500),
  user_agent text check (char_length(user_agent) <= 300),
  at timestamptz not null default now()
);
alter table public.client_problems enable row level security;

create function public.report_problem(p_place text, p_message text, p_user_agent text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  -- 한 사람이 한 시간에 30건까지만
  if (select count(*) from client_problems where user_id = auth.uid() and at > now() - interval '1 hour') >= 30 then return; end if;
  insert into client_problems (user_id, place, message, user_agent)
  values (auth.uid(), left(p_place, 60), left(p_message, 500), left(p_user_agent, 300));
  delete from client_problems where at < now() - interval '30 days';
end $$;

revoke execute on function public.report_problem(text, text, text) from public, anon;
grant execute on function public.report_problem(text, text, text) to authenticated;
