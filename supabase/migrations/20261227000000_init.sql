-- splicd v1 schema.
--
-- Access model:
-- - RLS is enabled on every table with NO policies, and anon/authenticated have no table
--   privileges. Browsers never read or write tables directly. Next.js server code uses the
--   service role (which bypasses RLS) after validating input and checking tokens.
-- - Pages are rendered server-side by slug, so knowing the link is what grants access, and
--   nobody can list other people's bills through the public API.
-- - Live updates use Realtime Broadcast from triggers on the public channel "bill:<bill_id>".
--   The bill id is a random UUID that only people who opened the link have seen.
-- - Secrets (token hashes) live in separate tables that are never broadcast or returned.

create type public.adjustment_kind as enum ('fixed', 'percent');

-- Bills -------------------------------------------------------------------------------------

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[0-9A-Za-z]{8,24}$'),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  payer_name text not null check (char_length(btrim(payer_name)) between 1 and 40),

  -- 'fixed' values are cents. 'percent' values are basis points (1000 = 10%) of the items subtotal.
  surcharge_kind public.adjustment_kind not null default 'fixed',
  surcharge_value integer not null default 0,
  tax_kind public.adjustment_kind not null default 'fixed',
  tax_value integer not null default 0,
  discount_kind public.adjustment_kind not null default 'fixed',
  discount_value integer not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint surcharge_value_range check (
    surcharge_value >= 0 and surcharge_value <= case surcharge_kind when 'percent' then 10000 else 10000000 end
  ),
  constraint tax_value_range check (
    tax_value >= 0 and tax_value <= case tax_kind when 'percent' then 10000 else 10000000 end
  ),
  constraint discount_value_range check (
    discount_value >= 0 and discount_value <= case discount_kind when 'percent' then 10000 else 10000000 end
  )
);

create table public.bill_secrets (
  bill_id uuid primary key references public.bills (id) on delete cascade,
  host_token_hash text not null check (host_token_hash ~ '^[0-9a-f]{64}$')
);

-- Participants ------------------------------------------------------------------------------

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  is_paid boolean not null default false,
  created_at timestamptz not null default now(),
  -- Lets item_claims enforce that a claim's participant belongs to the same bill.
  unique (id, bill_id)
);

create unique index participants_bill_name_key
  on public.participants (bill_id, lower(btrim(display_name)));

create table public.participant_secrets (
  participant_id uuid primary key references public.participants (id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$')
);

-- Items -------------------------------------------------------------------------------------

create table public.items (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  price_cents integer not null check (price_cents between 0 and 10000000),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, bill_id)
);

create index items_bill_position_idx on public.items (bill_id, position, created_at);

-- Claims ------------------------------------------------------------------------------------

create table public.item_claims (
  item_id uuid not null,
  participant_id uuid not null,
  -- Denormalised so broadcasts can be routed to the bill's channel without a lookup.
  bill_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (item_id, participant_id),
  foreign key (item_id, bill_id) references public.items (id, bill_id) on delete cascade,
  foreign key (participant_id, bill_id) references public.participants (id, bill_id) on delete cascade
);

create index item_claims_bill_idx on public.item_claims (bill_id);
create index item_claims_participant_idx on public.item_claims (participant_id);

-- updated_at --------------------------------------------------------------------------------

create function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger bills_set_updated_at
  before update on public.bills
  for each row execute function public.set_updated_at();

-- Realtime broadcast ------------------------------------------------------------------------

-- Sends {table, op, record} to "bill:<bill_id>". For deletes, record is the old row.
create function public.broadcast_bill_change() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  bill uuid := case when tg_table_name = 'bills' then (rec ->> 'id')::uuid else (rec ->> 'bill_id')::uuid end;
begin
  perform realtime.send(
    payload => jsonb_build_object('table', tg_table_name, 'op', tg_op, 'record', rec),
    event => 'change',
    topic => 'bill:' || bill,
    private => false
  );
  return null;
end;
$$;

create trigger bills_broadcast
  after update or delete on public.bills
  for each row execute function public.broadcast_bill_change();

create trigger participants_broadcast
  after insert or update or delete on public.participants
  for each row execute function public.broadcast_bill_change();

create trigger items_broadcast
  after insert or update or delete on public.items
  for each row execute function public.broadcast_bill_change();

create trigger item_claims_broadcast
  after insert or update or delete on public.item_claims
  for each row execute function public.broadcast_bill_change();

-- Atomic bill creation ----------------------------------------------------------------------

-- Inserts the bill, its host secret and its items in one transaction.
-- p_items is a JSON array of {"name": text, "price_cents": integer}.
create function public.create_bill(
  p_slug text,
  p_title text,
  p_payer_name text,
  p_host_token_hash text,
  p_items jsonb,
  p_surcharge_kind public.adjustment_kind default 'fixed',
  p_surcharge_value integer default 0,
  p_tax_kind public.adjustment_kind default 'fixed',
  p_tax_value integer default 0,
  p_discount_kind public.adjustment_kind default 'fixed',
  p_discount_value integer default 0
) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_bill_id uuid;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'a bill needs at least one item' using errcode = '22023';
  end if;

  insert into public.bills (
    slug, title, payer_name,
    surcharge_kind, surcharge_value, tax_kind, tax_value, discount_kind, discount_value
  ) values (
    p_slug, btrim(p_title), btrim(p_payer_name),
    p_surcharge_kind, p_surcharge_value, p_tax_kind, p_tax_value, p_discount_kind, p_discount_value
  )
  returning id into new_bill_id;

  insert into public.bill_secrets (bill_id, host_token_hash)
  values (new_bill_id, p_host_token_hash);

  insert into public.items (bill_id, name, price_cents, position)
  select new_bill_id, btrim(item ->> 'name'), (item ->> 'price_cents')::integer, (ord - 1)::integer
  from jsonb_array_elements(p_items) with ordinality as t (item, ord);

  return new_bill_id;
end;
$$;

-- Lock down ---------------------------------------------------------------------------------

alter table public.bills enable row level security;
alter table public.bill_secrets enable row level security;
alter table public.participants enable row level security;
alter table public.participant_secrets enable row level security;
alter table public.items enable row level security;
alter table public.item_claims enable row level security;

-- Supabase grants anon/authenticated access to new tables by default. Remove it so RLS is
-- not the only thing standing between the public API and the data.
revoke all on
  public.bills, public.bill_secrets, public.participants,
  public.participant_secrets, public.items, public.item_claims
from anon, authenticated;

revoke execute on function public.create_bill from public, anon, authenticated;
revoke execute on function public.broadcast_bill_change from public, anon, authenticated;
revoke execute on function public.set_updated_at from public, anon, authenticated;
grant execute on function public.create_bill to service_role;
