-- ============================================================================
-- MIGRATION: Atomic Order Confirmation, Reveal, Balance Adjustment & Concurrency Safety
-- Date: 2026-12-02
-- ============================================================================

-- 1. Pastikan fungsi deduct_token_balance ada & terproteksi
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

-- 2. Adjust Balance Atomik untuk Admin Panel (mencegah overwrite dengan pemakaian Gateway)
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

-- 3. One-Time API Key Reveal Atomik (menjamin kunci hanya dapat dibaca sekali secara race-safe)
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

-- 4. Konfirmasi / Approval Order Atomik (mencegah double key & double top-up antar instance)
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

    -- Resolusi aman UUID untuk user_id & reviewed_by agar tidak terkena FK violation jika profiles belum ada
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

    -- Cabang 1: Top-Up ke API Key yang sudah ada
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

    -- Cabang 2: Penerbitan API Key Baru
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

-- 5. Batasi eksekusi seluruh RPC hanya untuk service_role
revoke execute on function public.deduct_token_balance(text, integer) from public, anon, authenticated;
grant execute on function public.deduct_token_balance(text, integer) to service_role;

revoke execute on function public.adjust_key_balance_atomic(text, integer) from public, anon, authenticated;
grant execute on function public.adjust_key_balance_atomic(text, integer) to service_role;

revoke execute on function public.consume_order_reveal_atomic(text) from public, anon, authenticated;
grant execute on function public.consume_order_reveal_atomic(text) to service_role;

revoke execute on function public.confirm_order_atomic(text, text, text, text, text, text, text, boolean, integer) from public, anon, authenticated;
grant execute on function public.confirm_order_atomic(text, text, text, text, text, text, text, boolean, integer) to service_role;

notify pgrst, 'reload schema';
