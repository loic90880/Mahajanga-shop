create or replace function public.review_seller_application(
  p_application_id uuid,
  p_decision text,
  p_rejection_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_app public.seller_applications%rowtype;
  v_base_slug text;
  v_slug text;
  v_shop_id uuid;
  v_suffix text;
begin
  if v_caller is null or not public.is_admin(v_caller) then
    raise exception 'Accès refusé : droits administrateur requis.';
  end if;

  if p_decision not in ('APPROUVEE', 'REFUSEE', 'COMPLEMENT_REQUIS') then
    raise exception 'Décision invalide : %', p_decision;
  end if;

  select *
  into v_app
  from public.seller_applications
  where id = p_application_id
  for update;

  if not found then
    raise exception 'Candidature vendeur introuvable (%).', p_application_id;
  end if;

  update public.seller_applications
  set
    status = p_decision,
    rejection_reason = case when p_decision = 'APPROUVEE' then null else nullif(trim(coalesce(p_rejection_reason, '')), '') end,
    reviewed_by = v_caller,
    reviewed_at = now()
  where id = p_application_id;

  if p_decision = 'APPROUVEE' then
    update public.profiles
    set role = 'VENDEUR'
    where id = v_app.user_id;

    select id into v_shop_id
    from public.shops
    where owner_id = v_app.user_id
    limit 1;

    if v_shop_id is null then
      v_base_slug := regexp_replace(
        lower(translate(coalesce(v_app.shop_name, 'boutique'), 'àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaeeeeiioouuucaaaeeeeiioouuuc')),
        '[^a-z0-9]+',
        '-',
        'g'
      );
      v_base_slug := trim(both '-' from v_base_slug);
      if v_base_slug = '' then
        v_base_slug := 'boutique';
      end if;

      v_suffix := substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
      v_slug := v_base_slug || '-' || v_suffix;

      while exists (select 1 from public.shops where slug = v_slug) loop
        v_suffix := substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
        v_slug := v_base_slug || '-' || v_suffix;
      end loop;

      insert into public.shops (
        owner_id,
        name,
        slug,
        description,
        quartier,
        address,
        city,
        phone,
        is_verified,
        is_active
      )
      values (
        v_app.user_id,
        v_app.shop_name,
        v_slug,
        v_app.description,
        v_app.quartier,
        v_app.address,
        'Mahajanga',
        v_app.business_phone,
        true,
        true
      )
      returning id into v_shop_id;
    end if;
  end if;

  return jsonb_build_object(
    'application_id', p_application_id,
    'status', p_decision,
    'shop_id', v_shop_id
  );
end;
$$;

revoke all on function public.review_seller_application(uuid, text, text) from public;
grant execute on function public.review_seller_application(uuid, text, text) to authenticated;
