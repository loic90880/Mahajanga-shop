-- ============================================================================
-- MAHAJANGA MARKET — Schéma PostgreSQL, RLS, Stockage & Fonction Commande
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Profils utilisateurs (lié à auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  address text,
  quartier text,
  city text not null default 'Mahajanga',
  role text not null default 'CLIENT' check (role in ('CLIENT', 'VENDEUR', 'ADMINISTRATEUR', 'SUPER_ADMINISTRATEUR')),
  is_suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    'CLIENT'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Fonction utilitaire rôle admin
create or replace function public.is_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = uid
      and role in ('ADMINISTRATEUR', 'SUPER_ADMINISTRATEUR')
      and coalesce(is_suspended, false) = false
  );
$$;

-- 2. Candidatures vendeurs
create table if not exists public.seller_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  shop_name text not null,
  main_category text,
  description text,
  business_phone text,
  quartier text,
  address text,
  cin_number text,
  nif_number text,
  stat_number text,
  trade_register text,
  status text not null default 'EN_ATTENTE' check (status in ('EN_ATTENTE', 'APPROUVEE', 'REFUSEE', 'COMPLEMENT_REQUIS')),
  rejection_reason text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3. Boutiques de Mahajanga
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  slug text not null unique,
  description text,
  quartier text,
  address text,
  city text not null default 'Mahajanga',
  phone text,
  logo_url text,
  rating_avg numeric(3,2) not null default 0,
  is_verified boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Catégories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  parent_id uuid references public.categories(id) on delete set null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Zones de livraison à Mahajanga
create table if not exists public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null default 'Mahajanga',
  delivery_fee_mga bigint not null default 0 check (delivery_fee_mga >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 6. Paramètres plateforme (Orange Money, USSD #144#, acompte 10%)
create table if not exists public.platform_settings (
  id int primary key default 1 check (id = 1),
  orange_money_recipient text not null default '032 00 000 00',
  ussd_admin_1 text not null default '',
  ussd_admin_2 text not null default '',
  ussd_template text not null default '#144#',
  deposit_rate_percent numeric(5,2) not null default 10,
  payment_instructions text not null default 'Envoyez l’acompte (10 % du total produits) via Orange Money puis saisissez la référence et la capture d’écran.',
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (id) values (1) on conflict (id) do nothing;

-- 7. Produits, images & variantes
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  description text not null default '',
  condition text not null default 'NEUF' check (condition in ('NEUF', 'OCCASION', 'RECONDITIONNE')),
  price_mga bigint not null check (price_mga >= 0),
  promo_price_mga bigint check (promo_price_mga is null or promo_price_mga >= 0),
  stock_quantity int not null default 0 check (stock_quantity >= 0),
  is_sponsored boolean not null default false,
  rating_avg numeric(3,2) not null default 0,
  reviews_count int not null default 0,
  status text not null default 'PUBLIE' check (status in ('BROUILLON', 'PUBLIE', 'RUPTURE_STOCK', 'ARCHIVE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  image_url text not null,
  is_primary boolean not null default false,
  sort_order int not null default 0
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  color_name text,
  size_label text,
  price_mga bigint,
  stock_quantity int not null default 0 check (stock_quantity >= 0),
  is_active boolean not null default true
);

-- 8. Panier
create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  quantity int not null default 1 check (quantity > 0),
  updated_at timestamptz not null default now()
);

-- 9. Commandes & lignes de commande
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  client_id uuid not null references public.profiles(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  delivery_zone_id uuid references public.delivery_zones(id) on delete set null,
  delivery_quartier text not null,
  delivery_address text not null,
  client_phone text not null,
  products_total_mga bigint not null default 0,
  delivery_fee_mga bigint not null default 0,
  grand_total_mga bigint not null default 0,
  deposit_required_mga bigint not null default 0,
  deposit_paid_mga bigint not null default 0,
  remaining_balance_mga bigint not null default 0,
  status text not null default 'EN_ATTENTE_ACOMPTE' check (
    status in (
      'EN_ATTENTE_ACOMPTE',
      'PREUVE_ENVOYEE',
      'ACOMPTE_VALIDE',
      'REJET_PAIEMENT',
      'EN_PREPARATION',
      'EXPEDIEE',
      'LIVREE',
      'TERMINEE',
      'ANNULEE'
    )
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  variant_id uuid references public.product_variants(id),
  product_name text not null,
  unit_price_mga bigint not null,
  quantity int not null check (quantity > 0),
  line_total_mga bigint not null
);

-- 10. Paiements Orange Money & preuves (référence unique)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null default 'ORANGE_MONEY_MG',
  ussd_code_used text,
  sender_phone text not null,
  amount_sent_mga bigint not null check (amount_sent_mga > 0),
  transaction_ref text not null unique,
  sent_at timestamptz not null default now(),
  status text not null default 'EN_ATTENTE_DE_VERIFICATION' check (
    status in ('EN_ATTENTE_DE_VERIFICATION', 'VALIDE', 'REJETE')
  ),
  rejection_reason text,
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_proofs (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  mime_type text not null,
  file_size_bytes bigint not null,
  created_at timestamptz not null default now()
);

-- 11. Messagerie privée commande (Client <-> Admin uniquement)
create table if not exists public.order_messages (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

-- 12. Avis, favoris, petites annonces, services & notifications
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

create table if not exists public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(user_id, product_id)
);

create table if not exists public.classified_ads (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  price_mga bigint,
  quartier text,
  contact_phone text,
  created_at timestamptz not null default now()
);

create table if not exists public.service_offers (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  starting_price_mga bigint,
  quartier text,
  contact_phone text,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- 13. Fonction atomique create_order_from_cart (acompte 10 % produits + livraison)
create or replace function public.create_order_from_cart(
  p_shop_id uuid,
  p_delivery_zone_id uuid,
  p_delivery_address text,
  p_delivery_quartier text,
  p_client_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cart_id uuid;
  v_shop_owner uuid;
  v_products_total bigint := 0;
  v_delivery_fee bigint := 0;
  v_deposit_rate numeric := 10;
  v_deposit_required bigint := 0;
  v_grand_total bigint := 0;
  v_remaining bigint := 0;
  v_order_id uuid;
  v_order_code text;
  v_item record;
  v_unit_price bigint;
  v_line_total bigint;
begin
  if v_uid is null then
    raise exception 'Authentification requise';
  end if;

  select id into v_cart_id from public.carts where user_id = v_uid;
  if v_cart_id is null then
    raise exception 'Panier introuvable';
  end if;

  select owner_id into v_shop_owner from public.shops where id = p_shop_id and is_active = true;
  if v_shop_owner is null then
    raise exception 'Boutique indisponible';
  end if;

  if p_delivery_zone_id is not null then
    select coalesce(delivery_fee_mga, 0) into v_delivery_fee
    from public.delivery_zones where id = p_delivery_zone_id and is_active = true;
  end if;

  select coalesce(deposit_rate_percent, 10) into v_deposit_rate
  from public.platform_settings where id = 1;

  for v_item in
    select ci.id as cart_item_id, ci.product_id, ci.variant_id, ci.quantity,
           p.name, p.price_mga, p.promo_price_mga, p.stock_quantity, p.shop_id
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    where ci.cart_id = v_cart_id and p.shop_id = p_shop_id
  loop
    if v_item.stock_quantity < v_item.quantity then
      raise exception 'Stock insuffisant pour %', v_item.name;
    end if;

    v_unit_price := coalesce(
      case when v_item.promo_price_mga is not null and v_item.promo_price_mga > 0 and v_item.promo_price_mga < v_item.price_mga
        then v_item.promo_price_mga else v_item.price_mga end,
      0
    );
    v_line_total := v_unit_price * v_item.quantity;
    v_products_total := v_products_total + v_line_total;
  end loop;

  if v_products_total <= 0 then
    raise exception 'Aucun article valide pour cette boutique dans le panier';
  end if;

  v_grand_total := v_products_total + v_delivery_fee;
  v_deposit_required := floor((v_products_total * v_deposit_rate) / 100.0);
  v_remaining := greatest(v_grand_total - v_deposit_required, 0);
  v_order_code := 'MM-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 6));

  insert into public.orders (
    order_code, client_id, shop_id, seller_id, delivery_zone_id,
    delivery_quartier, delivery_address, client_phone,
    products_total_mga, delivery_fee_mga, grand_total_mga,
    deposit_required_mga, deposit_paid_mga, remaining_balance_mga, status
  )
  values (
    v_order_code, v_uid, p_shop_id, v_shop_owner, p_delivery_zone_id,
    p_delivery_quartier, p_delivery_address, p_client_phone,
    v_products_total, v_delivery_fee, v_grand_total,
    v_deposit_required, 0, v_remaining, 'EN_ATTENTE_ACOMPTE'
  )
  returning id into v_order_id;

  for v_item in
    select ci.id as cart_item_id, ci.product_id, ci.variant_id, ci.quantity,
           p.name, p.price_mga, p.promo_price_mga, p.shop_id
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    where ci.cart_id = v_cart_id and p.shop_id = p_shop_id
  loop
    v_unit_price := coalesce(
      case when v_item.promo_price_mga is not null and v_item.promo_price_mga > 0 and v_item.promo_price_mga < v_item.price_mga
        then v_item.promo_price_mga else v_item.price_mga end,
      0
    );
    v_line_total := v_unit_price * v_item.quantity;

    insert into public.order_items (
      order_id, product_id, variant_id, product_name, unit_price_mga, quantity, line_total_mga
    )
    values (
      v_order_id, v_item.product_id, v_item.variant_id, v_item.name, v_unit_price, v_item.quantity, v_line_total
    );

    update public.products
    set stock_quantity = greatest(stock_quantity - v_item.quantity, 0),
        status = case when stock_quantity - v_item.quantity <= 0 then 'RUPTURE_STOCK' else status end
    where id = v_item.product_id;

    delete from public.cart_items where id = v_item.cart_item_id;
  end loop;

  return jsonb_build_object(
    'id', v_order_id,
    'order_code', v_order_code,
    'shop_id', p_shop_id,
    'products_total_mga', v_products_total,
    'delivery_fee_mga', v_delivery_fee,
    'grand_total_mga', v_grand_total,
    'deposit_required_mga', v_deposit_required,
    'remaining_balance_mga', v_remaining,
    'status', 'EN_ATTENTE_ACOMPTE'
  );
end;
$$;

-- 14. Activation RLS sur toutes les tables
alter table public.profiles enable row level security;
alter table public.seller_applications enable row level security;
alter table public.shops enable row level security;
alter table public.categories enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.platform_settings enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.payment_proofs enable row level security;
alter table public.order_messages enable row level security;
alter table public.reviews enable row level security;
alter table public.favorites enable row level security;
alter table public.classified_ads enable row level security;
alter table public.service_offers enable row level security;
alter table public.notifications enable row level security;

-- Politiques RLS principales
create policy "profiles_select" on public.profiles for select using (auth.uid() = id or public.is_admin(auth.uid()));
create policy "profiles_update" on public.profiles for update using (auth.uid() = id or public.is_admin(auth.uid()));

create policy "seller_apps_select" on public.seller_applications for select using (auth.uid() = user_id or public.is_admin(auth.uid()));
create policy "seller_apps_insert" on public.seller_applications for insert with check (auth.uid() = user_id);
create policy "seller_apps_update" on public.seller_applications for update using (public.is_admin(auth.uid()));

create policy "shops_public_read" on public.shops for select using (is_active = true or owner_id = auth.uid() or public.is_admin(auth.uid()));
create policy "shops_manage" on public.shops for all using (owner_id = auth.uid() or public.is_admin(auth.uid())) with check (owner_id = auth.uid() or public.is_admin(auth.uid()));

create policy "categories_read" on public.categories for select using (true);
create policy "categories_admin" on public.categories for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "zones_read" on public.delivery_zones for select using (true);
create policy "zones_admin" on public.delivery_zones for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "settings_read" on public.platform_settings for select using (true);
create policy "settings_admin" on public.platform_settings for all using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));

create policy "products_read" on public.products for select using (status in ('PUBLIE', 'RUPTURE_STOCK') or seller_id = auth.uid() or public.is_admin(auth.uid()));
create policy "products_seller_write" on public.products for all using (seller_id = auth.uid() or public.is_admin(auth.uid())) with check (seller_id = auth.uid() or public.is_admin(auth.uid()));

create policy "product_images_read" on public.product_images for select using (true);
create policy "product_images_write" on public.product_images for all using (public.is_admin(auth.uid()) or exists (select 1 from public.products p where p.id = product_id and p.seller_id = auth.uid()));

create policy "product_variants_read" on public.product_variants for select using (true);
create policy "product_variants_write" on public.product_variants for all using (public.is_admin(auth.uid()) or exists (select 1 from public.products p where p.id = product_id and p.seller_id = auth.uid()));

create policy "carts_own" on public.carts for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "cart_items_own" on public.cart_items for all using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid())) with check (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()));

create policy "orders_select" on public.orders for select using (auth.uid() = client_id or auth.uid() = seller_id or public.is_admin(auth.uid()));
create policy "orders_update" on public.orders for update using (auth.uid() = client_id or auth.uid() = seller_id or public.is_admin(auth.uid()));

create policy "order_items_select" on public.order_items for select using (exists (select 1 from public.orders o where o.id = order_id and (o.client_id = auth.uid() or o.seller_id = auth.uid() or public.is_admin(auth.uid()))));

create policy "payments_select" on public.payments for select using (auth.uid() = client_id or public.is_admin(auth.uid()));
create policy "payments_insert" on public.payments for insert with check (auth.uid() = client_id);
create policy "payments_update" on public.payments for update using (public.is_admin(auth.uid()));

create policy "payment_proofs_select" on public.payment_proofs for select using (auth.uid() = uploaded_by or public.is_admin(auth.uid()));
create policy "payment_proofs_insert" on public.payment_proofs for insert with check (auth.uid() = uploaded_by);

-- Messagerie privée commande : strictement Client & Admin (jamais le vendeur)
create policy "order_messages_select" on public.order_messages for select using (
  public.is_admin(auth.uid()) or exists (select 1 from public.orders o where o.id = order_id and o.client_id = auth.uid())
);
create policy "order_messages_insert" on public.order_messages for insert with check (
  auth.uid() = sender_id and (
    public.is_admin(auth.uid()) or exists (select 1 from public.orders o where o.id = order_id and o.client_id = auth.uid())
  )
);

create policy "reviews_read" on public.reviews for select using (true);
create policy "reviews_insert" on public.reviews for insert with check (auth.uid() = client_id);

create policy "favorites_own" on public.favorites for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "ads_read" on public.classified_ads for select using (true);
create policy "ads_insert" on public.classified_ads for insert with check (auth.uid() = author_id);

create policy "services_read" on public.service_offers for select using (true);
create policy "services_insert" on public.service_offers for insert with check (auth.uid() = provider_id);

create policy "notifications_own" on public.notifications for all using (auth.uid() = user_id or public.is_admin(auth.uid())) with check (auth.uid() = user_id or public.is_admin(auth.uid()));

-- 15. Bucket privé payment-proofs
insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

create policy "proofs_storage_upload" on storage.objects for insert
with check (bucket_id = 'payment-proofs' and auth.uid()::text = (storage.foldername(name))[1]);

create policy "proofs_storage_read" on storage.objects for select
using (bucket_id = 'payment-proofs' and (auth.uid()::text = (storage.foldername(name))[1] or public.is_admin(auth.uid())));
