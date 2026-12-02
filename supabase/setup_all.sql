-- ============================================================================
-- SETUP LENGKAP SUPABASE: JURAGAN TOKEN (MASTER MIGRATION & ATOMIC SCHEMA)
-- Platform: Universal AI Gateway & B2B Token Marketplace (PT Rejeki Digital Cemerlang)
-- Aman dijalankan berulang (idempoten) baik di database baru maupun v1 yang sudah ada.
-- Salin dan jalankan seluruh isi skrip ini di SQL Editor Supabase Anda.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. TABEL PROFILES (Sinkron otomatis dengan auth.users untuk akun Gmail & Role RBAC)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text unique not null,
    full_name text not null default '',
    avatar_url text,
    role text not null default 'user' check (role in ('user', 'admin')),
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_profiles_email on public.profiles (lower(email));
create index if not exists idx_profiles_role on public.profiles (role);

-- Trigger otomatis saat user mendaftar via Google OAuth / Email di Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url, role)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(coalesce(new.email, ''), '@', 1)),
    new.raw_user_meta_data->>'avatar_url',
    case when coalesce(new.raw_app_meta_data->>'role', '') = 'admin' then 'admin' else 'user' end
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = case when public.profiles.full_name = '' then excluded.full_name else public.profiles.full_name end,
    avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
    updated_at = timezone('utc'::text, now());
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Backfill profil untuk akun yang sudah ada di auth.users sebelum tabel profiles dibuat
insert into public.profiles (id, email, full_name, avatar_url, role)
select
  u.id,
  lower(coalesce(u.email, '')),
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(coalesce(u.email, ''), '@', 1)),
  u.raw_user_meta_data->>'avatar_url',
  case
    when lower(coalesce(u.email, '')) = 'admin@juragantoken.id' or coalesce(u.raw_app_meta_data->>'role', '') = 'admin'
      then 'admin'
    else 'user'
  end
from auth.users u
where coalesce(u.email, '') <> ''
on conflict (id) do nothing;

update public.profiles
set role = 'admin', updated_at = timezone('utc'::text, now())
where lower(email) = 'admin@juragantoken.id' and role <> 'admin';

-- ----------------------------------------------------------------------------
-- 2. TABEL ORDERS (Riwayat Transaksi, Checkout Retail & B2B Enterprise)
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
    id text primary key,
    token_hash text not null,
    customer_name text not null,
    customer_email text not null,
    customer_phone text,
    package_id text not null,
    package_name text not null,
    est_package text,
    base_idr integer not null,
    fee_idr integer not null default 0,
    total_idr integer not null,
    method_id text not null,
    method_name text not null,
    status text not null default 'pending',
    created_at timestamp with time zone default timezone('utc'::text, now()) not null,
    paid_at timestamp with time zone,
    key_hash text,
    pending_reveal text,
    email_status text default 'none',
    email_message text
);

-- Pastikan seluruh kolom pasca-v1 ditambahkan secara idempoten sebelum index dibuat
alter table public.orders
  add column if not exists is_top_up boolean not null default false,
  add column if not exists target_key_hash text,
  add column if not exists gateway_provider text,
  add column if not exists gateway_reference text,
  add column if not exists payment_url text,
  add column if not exists qr_url text,
  add column if not exists pay_code text,
  add column if not exists user_id uuid references public.profiles(id) on delete set null,
  add column if not exists admin_notes text,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamp with time zone,
  add column if not exists account_tier text not null default 'standard' check (account_tier in ('standard', 'enterprise')),
  add column if not exists company_name text,
  add column if not exists department text,
  add column if not exists requires_tax_invoice boolean not null default false,
  add column if not exists npwp text,
  add column if not exists payment_proof_url text,
  add column if not exists payment_proof_name text,
  add column if not exists payment_proof_uploaded_at timestamptz,
  add column if not exists payment_proof_uploaded_by text,
  add column if not exists payment_reference text;

create index if not exists idx_orders_created_at on public.orders (created_at desc);
create index if not exists idx_orders_customer_email on public.orders (lower(customer_email));
create index if not exists idx_orders_token_hash on public.orders (token_hash);
create index if not exists idx_orders_user_id on public.orders (user_id);
create index if not exists idx_orders_account_tier on public.orders (account_tier);
create index if not exists idx_orders_status on public.orders (status);

-- ----------------------------------------------------------------------------
-- 3. TABEL KEYS (Virtual API Key, Saldo IDR, Label & IP Whitelist)
-- ----------------------------------------------------------------------------
create table if not exists public.keys (
    hash text primary key,
    last4 text not null,
    order_id text references public.orders(id) on delete set null,
    plan_name text not null,
    est_package text,
    balance_idr integer not null default 0,
    status text not null default 'active',
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Pastikan seluruh kolom pasca-v1 ditambahkan secara idempoten sebelum index dibuat
alter table public.keys
  add column if not exists user_id uuid references public.profiles(id) on delete set null,
  add column if not exists user_email text,
  add column if not exists label text,
  add column if not exists updated_at timestamp with time zone default timezone('utc'::text, now()),
  add column if not exists account_tier text not null default 'standard' check (account_tier in ('standard', 'enterprise')),
  add column if not exists company_name text,
  add column if not exists department text,
  add column if not exists allowed_ips text[] not null default '{}';

create index if not exists idx_keys_order_id on public.keys (order_id);
create index if not exists idx_keys_user_id on public.keys (user_id);
create index if not exists idx_keys_user_email on public.keys (lower(user_email));
create index if not exists idx_keys_status on public.keys (status);
create index if not exists idx_keys_account_tier on public.keys (account_tier);

-- ----------------------------------------------------------------------------
-- 4. TABEL USAGE_LOGS (Audit Log Pemakaian API Inferensi & Biaya Potong Saldo)
-- ----------------------------------------------------------------------------
create table if not exists public.usage_logs (
    id bigserial primary key,
    key_hash text not null references public.keys(hash) on delete cascade,
    key_last4 text,
    model text not null,
    provider text not null default 'gemini',
    prompt_tokens integer not null default 0,
    completion_tokens integer not null default 0,
    total_tokens integer not null default 0,
    cost_idr integer not null default 0,
    remaining_balance_idr integer not null default 0,
    ip_address text,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_usage_logs_key_hash on public.usage_logs (key_hash);
create index if not exists idx_usage_logs_created_at on public.usage_logs (created_at desc);

-- ----------------------------------------------------------------------------
-- 5. TABEL ADMIN_AUDIT_LOGS (Akuntabilitas Perubahan Pesanan, Role & API Key)
-- ----------------------------------------------------------------------------
create table if not exists public.admin_audit_logs (
    id uuid primary key default gen_random_uuid(),
    admin_id text not null,
    admin_email text not null,
    action text not null,
    target_type text not null,
    target_id text not null,
    details jsonb not null default '{}'::jsonb,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create index if not exists idx_admin_audit_created_at on public.admin_audit_logs (created_at desc);

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS) POLICIES — Zero-Trust & Defense-in-Depth
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.orders enable row level security;
alter table public.keys enable row level security;
alter table public.usage_logs enable row level security;
alter table public.admin_audit_logs enable row level security;

drop policy if exists "Allow public order insertion" on public.orders;
drop policy if exists "Allow order read" on public.orders;
drop policy if exists "Allow order update" on public.orders;
drop policy if exists "Allow keys lookup by hash" on public.keys;
drop policy if exists "Allow keys insert on payment" on public.keys;
drop policy if exists "Allow keys update on balance deduction" on public.keys;
drop policy if exists "Allow insert usage_logs" on public.usage_logs;
drop policy if exists "Allow read usage_logs" on public.usage_logs;

drop policy if exists "Service role full access profiles" on public.profiles;
create policy "Service role full access profiles" on public.profiles for all
  using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Service role full access orders" on public.orders;
create policy "Service role full access orders" on public.orders for all
  using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

drop policy if exists "Service role full access keys" on public.keys;
create policy "Service role full access keys" on public.keys for all
  using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

drop policy if exists "Service role full access usage_logs" on public.usage_logs;
create policy "Service role full access usage_logs" on public.usage_logs for all
  using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

drop policy if exists "Service role full access admin_audit_logs" on public.admin_audit_logs;
create policy "Service role full access admin_audit_logs" on public.admin_audit_logs for all
  using (auth.role() = 'service_role') with check (auth.role() = 'service_role');

revoke all on public.orders from anon, authenticated;
revoke all on public.keys from anon, authenticated;
revoke all on public.usage_logs from anon, authenticated;
revoke all on public.admin_audit_logs from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. FUNGSI RPC ATOMIK ANTI RACE CONDITION (Checkout, Reveal & Saldo)
-- ----------------------------------------------------------------------------

-- 7A. Pemotongan saldo per request inferensi Gateway
create or replace function public.deduct_token_balance(
    target_key_hash text,
    deduct_amount integer
) returns table(success boolean, new_balance integer)
language plpgsql
security definer
set search_path = public
as $$
declare
    updated_bal integer;
begin
    update public.keys
    set balance_idr = greatest(0, balance_idr - deduct_amount),
        updated_at = timezone('utc'::text, now())
    where hash = target_key_hash
      and status = 'active'
    returning balance_idr into updated_bal;

    if found then
        return query select true, updated_bal;
    else
        return query select false, 0;
    end if;
end;
$$;

-- 7B. Penyesuaian saldo atomik dari Panel Admin
create or replace function public.adjust_key_balance_atomic(
    target_key_hash text,
    delta_amount integer
) returns table(success boolean, new_balance integer)
language plpgsql
security definer
set search_path = public
as $$
declare
    updated_bal integer;
begin
    update public.keys
    set balance_idr = least(100000000, greatest(0, balance_idr + delta_amount)),
        updated_at = timezone('utc'::text, now())
    where hash = target_key_hash
    returning balance_idr into updated_bal;

    if found then
        return query select true, updated_bal;
    else
        return query select false, 0;
    end if;
end;
$$;

-- 7C. Pengambilan One-Time API Key Reveal secara atomik
create or replace function public.consume_order_reveal_atomic(
    p_order_id text
) returns table(revealed boolean, api_key text)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_key text;
begin
    update public.orders
    set pending_reveal = null
    where id = p_order_id
      and status = 'paid'
      and pending_reveal is not null
    returning pending_reveal into v_key;

    if found and v_key is not null then
        return query select true, v_key;
    else
        return query select false, null::text;
    end if;
end;
$$;

-- 7D. Konfirmasi & Approval Order Atomik dengan Row Lock (FOR UPDATE)
create or replace function public.confirm_order_atomic(
    p_order_id text,
    p_new_key_hash text default null,
    p_new_key_last4 text default null,
    p_new_key_plaintext text default null,
    p_owner_user_id text default null,
    p_reviewed_by text default null,
    p_admin_notes text default null,
    p_check_expiry boolean default true,
    p_ttl_seconds integer default 900
) returns table(
    result_code text,
    key_hash text,
    new_balance integer,
    paid_at timestamptz,
    is_top_up boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_order public.orders%rowtype;
    v_key public.keys%rowtype;
    v_now timestamptz := timezone('utc'::text, now());
    v_owner_uuid uuid := null;
    v_reviewer_uuid uuid := null;
    v_candidate_owner text;
    v_new_balance integer := 0;
    v_target_tier text;
begin
    select * into v_order
    from public.orders
    where id = p_order_id
    for update;

    if not found then
        return query select 'not_found'::text, null::text, 0, null::timestamptz, false;
        return;
    end if;

    if v_order.status = 'paid' then
        return query select 'already_paid'::text, v_order.key_hash, 0, v_order.paid_at, coalesce(v_order.is_top_up, false);
        return;
    end if;

    if v_order.status = 'expired' or (p_check_expiry and v_now > v_order.created_at + make_interval(secs => greatest(60, p_ttl_seconds))) then
        update public.orders
        set status = 'expired'
        where id = p_order_id and status = 'pending';
        return query select 'expired'::text, null::text, 0, null::timestamptz, coalesce(v_order.is_top_up, false);
        return;
    end if;

    v_candidate_owner := coalesce(nullif(trim(p_owner_user_id), ''), v_order.user_id::text);
    if v_candidate_owner ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        if exists (select 1 from public.profiles where id = v_candidate_owner::uuid) then
            v_owner_uuid := v_candidate_owner::uuid;
        end if;
    end if;

    if p_reviewed_by is not null and trim(p_reviewed_by) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        if exists (select 1 from public.profiles where id = trim(p_reviewed_by)::uuid) then
            v_reviewer_uuid := trim(p_reviewed_by)::uuid;
        end if;
    end if;

    v_target_tier := case when v_order.account_tier = 'enterprise' then 'enterprise' else 'standard' end;

    if coalesce(v_order.is_top_up, false) and v_order.target_key_hash is not null then
        select * into v_key
        from public.keys
        where hash = v_order.target_key_hash
        for update;

        if not found then
            return query select 'target_key_not_found'::text, null::text, 0, null::timestamptz, true;
            return;
        end if;

        if v_key.status <> 'active' then
            return query select 'target_key_inactive'::text, v_key.hash, v_key.balance_idr, null::timestamptz, true;
            return;
        end if;

        update public.keys
        set balance_idr = least(100000000, balance_idr + v_order.base_idr),
            plan_name = coalesce(nullif(v_order.package_name, ''), plan_name),
            est_package = coalesce(nullif(v_order.est_package, ''), est_package),
            user_id = coalesce(user_id, v_owner_uuid),
            user_email = coalesce(user_email, lower(v_order.customer_email)),
            updated_at = v_now
        where hash = v_key.hash
        returning balance_idr into v_new_balance;

        update public.orders
        set status = 'paid',
            paid_at = v_now,
            key_hash = v_key.hash,
            user_id = coalesce(user_id, v_owner_uuid),
            admin_notes = coalesce(nullif(trim(p_admin_notes), ''), admin_notes),
            reviewed_by = coalesce(v_reviewer_uuid, reviewed_by),
            reviewed_at = case when v_reviewer_uuid is not null then v_now else reviewed_at end
        where id = p_order_id;

        return query select 'claimed'::text, v_key.hash, v_new_balance, v_now, true;
        return;
    end if;

    if coalesce(trim(p_new_key_hash), '') = '' or coalesce(trim(p_new_key_last4), '') = '' then
        return query select 'missing_key_material'::text, null::text, 0, null::timestamptz, false;
        return;
    end if;

    update public.orders
    set status = 'paid',
        paid_at = v_now,
        key_hash = p_new_key_hash,
        pending_reveal = p_new_key_plaintext,
        user_id = coalesce(user_id, v_owner_uuid),
        admin_notes = coalesce(nullif(trim(p_admin_notes), ''), admin_notes),
        reviewed_by = coalesce(v_reviewer_uuid, reviewed_by),
        reviewed_at = case when v_reviewer_uuid is not null then v_now else reviewed_at end
    where id = p_order_id;

    insert into public.keys (
        hash, last4, order_id, user_id, user_email, label, plan_name, est_package,
        balance_idr, status, account_tier, company_name, department, allowed_ips, created_at, updated_at
    ) values (
        p_new_key_hash,
        p_new_key_last4,
        v_order.id,
        v_owner_uuid,
        lower(v_order.customer_email),
        v_order.package_name,
        v_order.package_name,
        v_order.est_package,
        v_order.base_idr,
        'active',
        v_target_tier,
        v_order.company_name,
        v_order.department,
        '{}',
        v_now,
        v_now
    )
    on conflict (hash) do nothing;

    return query select 'claimed'::text, p_new_key_hash, v_order.base_idr, v_now, false;
end;
$$;

-- Batasi eksekusi seluruh RPC hanya untuk service_role
revoke execute on function public.deduct_token_balance(text, integer) from public, anon, authenticated;
grant execute on function public.deduct_token_balance(text, integer) to service_role;

revoke execute on function public.adjust_key_balance_atomic(text, integer) from public, anon, authenticated;
grant execute on function public.adjust_key_balance_atomic(text, integer) to service_role;

revoke execute on function public.consume_order_reveal_atomic(text) from public, anon, authenticated;
grant execute on function public.consume_order_reveal_atomic(text) to service_role;

revoke execute on function public.confirm_order_atomic(text, text, text, text, text, text, text, boolean, integer) from public, anon, authenticated;
grant execute on function public.confirm_order_atomic(text, text, text, text, text, text, text, boolean, integer) to service_role;

notify pgrst, 'reload schema';
