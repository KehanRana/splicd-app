-- How friends pay the host: an optional PayID and/or bank account on each bill.
-- Values are stored normalised by the server (see src/lib/payment.ts): PayID emails in lower
-- case and mobiles/ABNs as digits only; BSB and account number as digits only. Everyone with
-- the bill link can see them, which the create form says, so they are broadcast like the rest
-- of the bill.

alter table public.bills
  add column payid text check (payid is null or char_length(payid) between 3 and 100),
  add column bank_bsb text check (bank_bsb is null or bank_bsb ~ '^[0-9]{6}$'),
  add column bank_account_number text check (bank_account_number is null or bank_account_number ~ '^[0-9]{4,10}$'),
  add column bank_account_name text check (bank_account_name is null or char_length(btrim(bank_account_name)) between 1 and 60),
  -- A bank account needs all three parts, or none.
  add constraint bank_details_complete check (
    (bank_bsb is null) = (bank_account_number is null) and (bank_bsb is null) = (bank_account_name is null)
  );

-- create_bill gains the payment fields. A changed parameter list would add an overload, so
-- replace the function outright.
drop function public.create_bill(
  text, text, text, text, jsonb,
  public.adjustment_kind, integer, public.adjustment_kind, integer, public.adjustment_kind, integer
);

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
  p_discount_value integer default 0,
  p_payid text default null,
  p_bank_bsb text default null,
  p_bank_account_number text default null,
  p_bank_account_name text default null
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
    surcharge_kind, surcharge_value, tax_kind, tax_value, discount_kind, discount_value,
    payid, bank_bsb, bank_account_number, bank_account_name
  ) values (
    p_slug, btrim(p_title), btrim(p_payer_name),
    p_surcharge_kind, p_surcharge_value, p_tax_kind, p_tax_value, p_discount_kind, p_discount_value,
    p_payid, p_bank_bsb, p_bank_account_number, btrim(p_bank_account_name)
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

revoke execute on function public.create_bill from public, anon, authenticated;
grant execute on function public.create_bill to service_role;
