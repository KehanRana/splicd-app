-- Fixed-window rate limiting for public server actions (create bill, join bill).
-- Keys are built server-side and contain hashed IPs, never raw ones. Like every other table,
-- browsers have no access; only the service role (Next.js server) calls hit_rate_limit().

create table public.rate_limits (
  key text not null check (char_length(key) <= 200),
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- Counts one hit for `p_key` in the current window and returns true if it is within `p_limit`.
-- Blocked attempts still count, so hammering doesn't reset the window.
create function public.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  win timestamptz;
  current_hits integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'limit and window must be positive' using errcode = '22023';
  end if;
  win := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, win, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits into current_hits;

  -- Clean up now and then, so the table stays small without a cron job.
  -- The longest window is a day, so anything older than two days is dead.
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;

  return current_hits <= p_limit;
end;
$$;

revoke execute on function public.hit_rate_limit from public, anon, authenticated;
grant execute on function public.hit_rate_limit to service_role;
