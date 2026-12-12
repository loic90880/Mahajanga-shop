import React, { useCallback, useEffect, useState } from 'react';
import { Store, ShieldCheck } from 'lucide-react';
import { supabase } from './services/supabase';
import { Navbar, NavSection } from './components/Navbar';
import { CatalogSection } from './components/CatalogSection';
import { CartCheckoutSection, CartEntry } from './components/CartCheckoutSection';
import { OrdersAndActivitySection } from './components/OrdersAndActivitySection';
import { AuthAccountSection } from './components/AuthAccountSection';
import {
  MarketplaceExtrasSection,
  ComparableProduct,
} from './components/MarketplaceExtrasSection';
import { SellerDashboardSection } from './components/SellerDashboardSection';
import { AdminDashboardSection } from './components/AdminDashboardSection';

type ExtendedSection = NavSection;

export const App: React.FC = () => {
  const [activeSection, setActiveSection] = useState<ExtendedSection>('accueil');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSuggestions, setSearchSuggestions] = useState<string[]>([]);

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mm_dark_mode') === 'true';
    } catch {
      return false;
    }
  });

  const [userId, setUserId] = useState<string | null>(null);
  const [userLabel, setUserLabel] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string>('CLIENT');

  const [cartItems, setCartItems] = useState<CartEntry[]>([]);
  const [loadingCart, setLoadingCart] = useState(false);

  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [compareIds, setCompareIds] = useState<Set<string>>(new Set());
  const [catalogSnapshot, setCatalogSnapshot] = useState<ComparableProduct[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('mm_dark_mode', String(isDarkMode));
    } catch {
      // Ignorer les restrictions de stockage local
    }
  }, [isDarkMode]);

  const refreshCart = useCallback(
    async (uid?: string | null) => {
      const targetUid = uid ?? userId;
      if (!targetUid) {
        setCartItems([]);
        return;
      }

      setLoadingCart(true);
      try {
        const { data: cartRow } = await supabase
          .from('carts')
          .select('id')
          .eq('user_id', targetUid)
          .maybeSingle();

        if (!cartRow?.id) {
          setCartItems([]);
          return;
        }

        const { data: rawItems } = await supabase
          .from('cart_items')
          .select('id, product_id, variant_id, quantity')
          .eq('cart_id', cartRow.id);

        const list = rawItems || [];
        if (list.length === 0) {
          setCartItems([]);
          return;
        }

        const productIds = Array.from(new Set(list.map((i) => i.product_id)));
        const { data: prods } = await supabase
          .from('products')
          .select('id, shop_id, name, price_mga, promo_price_mga, stock_quantity')
          .in('id', productIds);

        const prodMap = new Map((prods || []).map((p) => [p.id, p]));
        const shopIds = Array.from(new Set((prods || []).map((p) => p.shop_id)));

        const [{ data: shops }, { data: imgs }, { data: vars }] = await Promise.all([
          shopIds.length > 0
            ? supabase.from('shops').select('id, name').in('id', shopIds)
            : Promise.resolve({ data: [] }),
          supabase
            .from('product_images')
            .select('product_id, image_url, is_primary')
            .in('product_id', productIds),
          supabase
            .from('product_variants')
            .select('id, color_name, size_label, price_mga, stock_quantity')
            .in('product_id', productIds),
        ]);

        const shopMap = new Map((shops || []).map((s) => [s.id, s.name]));
        const imgMap = new Map<string, string>();
        for (const im of imgs || []) {
          if (!imgMap.has(im.product_id) || im.is_primary) {
            imgMap.set(im.product_id, im.image_url);
          }
        }
        const varMap = new Map((vars || []).map((v) => [v.id, v]));

        const hydrated: CartEntry[] = list
          .map((row) => {
            const p = prodMap.get(row.product_id);
            if (!p) return null;
            const v = row.variant_id ? varMap.get(row.variant_id) : undefined;
            const unitPrice =
              v && typeof v.price_mga === 'number'
                ? Number(v.price_mga)
                : Number(p.promo_price_mga ?? p.price_mga ?? 0);
            const stock = v ? Number(v.stock_quantity || 0) : Number(p.stock_quantity || 0);
            const variantLabel = v
              ? [v.color_name, v.size_label].filter(Boolean).join(' / ') || null
              : null;

            return {
              id: row.id,
              product_id: row.product_id,
              variant_id: row.variant_id || null,
              quantity: Number(row.quantity || 1),
              product_name: p.name,
              shop_id: p.shop_id,
              shop_name: shopMap.get(p.shop_id) || 'Boutique Mahajanga',
              unit_price_mga: unitPrice,
              stock_quantity: stock,
              image_url: imgMap.get(row.product_id) || null,
              variant_label: variantLabel,
            };
          })
          .filter(Boolean) as CartEntry[];

        setCartItems(hydrated);
      } finally {
        setLoadingCart(false);
      }
    },
    [userId]
  );

  const refreshUserMeta = useCallback(async (uid: string | null) => {
    if (!uid) {
      setFavoriteIds(new Set());
      setUnreadNotifications(0);
      setUserLabel(null);
      setUserRole('CLIENT');
      return;
    }

    const [profRes, favRes, notifRes] = await Promise.all([
      supabase.from('profiles').select('full_name, role').eq('id', uid).maybeSingle(),
      supabase
        .from('favorites')
        .select('product_id')
        .eq('user_id', uid)
        .not('product_id', 'is', null),
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', uid)
        .eq('is_read', false),
    ]);

    setUserLabel(profRes.data?.full_name || 'Mon compte');
    setUserRole(profRes.data?.role || 'CLIENT');
    setFavoriteIds(new Set((favRes.data || []).map((f) => f.product_id).filter(Boolean)));
    setUnreadNotifications(Number(notifRes.count || 0));
  }, []);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const uid = data.session?.user?.id || null;
      setUserId(uid);
      void refreshUserMeta(uid);
      void refreshCart(uid);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user?.id || null;
      setUserId(uid);
      void refreshUserMeta(uid);
      void refreshCart(uid);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshCart, refreshUserMeta]);

  useEffect(() => {
    let mounted = true;
    const loadSnapshot = async () => {
      const [{ data: prods }, { data: shops }, { data: imgs }] = await Promise.all([
        supabase
          .from('products')
          .select('id, shop_id, name, price_mga, promo_price_mga, stock_quantity, rating_avg, condition')
          .in('status', ['PUBLIE', 'RUPTURE_STOCK']),
        supabase.from('shops').select('id, name'),
        supabase.from('product_images').select('product_id, image_url, is_primary'),
      ]);
      if (!mounted) return;
      const shopMap = new Map((shops || []).map((s) => [s.id, s.name]));
      const imgMap = new Map<string, string>();
      for (const im of imgs || []) {
        if (!imgMap.has(im.product_id) || im.is_primary) {
          imgMap.set(im.product_id, im.image_url);
        }
      }
      setCatalogSnapshot(
        (prods || []).map((p) => ({
          id: p.id,
          name: p.name,
          price_mga: Number(p.price_mga || 0),
          promo_price_mga: p.promo_price_mga !== null ? Number(p.promo_price_mga) : null,
          stock_quantity: Number(p.stock_quantity || 0),
          image_url: imgMap.get(p.id) || null,
          shop_name: shopMap.get(p.shop_id) || 'Boutique Mahajanga',
          rating_avg: Number(p.rating_avg || 0),
          condition: p.condition || 'NEUF',
        }))
      );
    };
    void loadSnapshot();
    return () => {
      mounted = false;
    };
  }, []);

  const handleAddToCart = async (
    productId: string,
    variantId: string | null = null,
    quantity = 1
  ) => {
    if (!userId) {
      setActiveSection('mon-compte');
      showToast('error', 'Connectez-vous à votre compte pour ajouter des articles au panier.');
      return;
    }

    let { data: cartRow } = await supabase
      .from('carts')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (!cartRow?.id) {
      const { data: createdCart, error: cartErr } = await supabase
        .from('carts')
        .insert({ user_id: userId })
        .select('id')
        .single();
      if (cartErr) {
        showToast('error', cartErr.message);
        return;
      }
      cartRow = createdCart;
    }

    const existing = cartItems.find(
      (item) => item.product_id === productId && item.variant_id === variantId
    );

    if (existing) {
      const nextQty = existing.quantity + quantity;
      const { error } = await supabase
        .from('cart_items')
        .update({ quantity: nextQty, updated_at: new Date().toISOString() })
        .eq('id', existing.id);
      if (error) {
        showToast('error', error.message);
        return;
      }
    } else {
      const { error } = await supabase.from('cart_items').insert({
        cart_id: cartRow.id,
        product_id: productId,
        variant_id: variantId,
        quantity,
      });
      if (error) {
        showToast('error', error.message);
        return;
      }
    }

    await refreshCart(userId);
    showToast('success', 'Article ajouté au panier.');
  };

  const handleUpdateCartQuantity = async (itemId: string, newQty: number) => {
    if (newQty <= 0) {
      await handleRemoveCartItem(itemId);
      return;
    }
    const { error } = await supabase
      .from('cart_items')
      .update({ quantity: newQty, updated_at: new Date().toISOString() })
      .eq('id', itemId);
    if (error) {
      showToast('error', error.message);
      return;
    }
    await refreshCart(userId);
  };

  const handleRemoveCartItem = async (itemId: string) => {
    const { error } = await supabase.from('cart_items').delete().eq('id', itemId);
    if (error) {
      showToast('error', error.message);
      return;
    }
    await refreshCart(userId);
  };

  const handleToggleFavorite = async (productId: string) => {
    if (!userId) {
      setActiveSection('mon-compte');
      showToast('error', 'Connectez-vous pour enregistrer vos favoris.');
      return;
    }

    if (favoriteIds.has(productId)) {
      const { error } = await supabase
        .from('favorites')
        .delete()
        .eq('user_id', userId)
        .eq('product_id', productId);
      if (!error) {
        setFavoriteIds((prev) => {
          const copy = new Set(prev);
          copy.delete(productId);
          return copy;
        });
        showToast('success', 'Retiré des favoris.');
      }
    } else {
      const { error } = await supabase.from('favorites').insert({
        user_id: userId,
        product_id: productId,
      });
      if (!error) {
        setFavoriteIds((prev) => new Set(prev).add(productId));
        showToast('success', 'Ajouté aux favoris.');
      }
    }
  };

  const handleToggleCompare = (productId: string) => {
    setCompareIds((prev) => {
      const copy = new Set(prev);
      if (copy.has(productId)) {
        copy.delete(productId);
      } else {
        if (copy.size >= 4) {
          showToast('error', 'Vous pouvez comparer jusqu’à 4 produits à la fois.');
          return copy;
        }
        copy.add(productId);
      }
      return copy;
    });
  };

  const totalCartUnits = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const canAccessSeller =
    userRole === 'VENDEUR' ||
    userRole === 'ADMINISTRATEUR' ||
    userRole === 'SUPER_ADMINISTRATEUR';

  const [navHistory, setNavHistory] = useState<string[]>(['accueil']);
  const handleGoBack = () => {
    setNavHistory((prev: string[]) => {
      const next = prev.length > 1 ? prev.slice(0, -1) : ['accueil'];
      return next;
    });
    if (typeof setActiveSection === 'function') {
      setActiveSection('accueil');
    }
  };

  const canAccessAdmin =
    userRole === 'ADMINISTRATEUR' || userRole === 'SUPER_ADMINISTRATEUR';

  const catalogMode: 'accueil' | 'boutiques' | 'categories' | 'promotions' =
    activeSection === 'boutiques' ||
    activeSection === 'categories' ||
    activeSection === 'promotions'
      ? activeSection
      : 'accueil';

  return (
    <div className="min-h-screen w-full flex flex-col bg-[#F4F4F6] dark:bg-[#151515] text-[#171717] dark:text-white mm-safe-bottom-pad">
      <Navbar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchSuggestions={searchSuggestions}
        cartCount={totalCartUnits}
        unreadNotificationsCount={unreadNotifications}
        favoritesCount={favoriteIds.size}
        compareCount={compareIds.size}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode((prev) => !prev)}
        currentUserLabel={userLabel}
        canAccessSeller={canAccessSeller}
        canAccessAdmin={canAccessAdmin}
      />

      {toast && (
        <div className="fixed top-16 inset-x-0 z-50 px-3 pointer-events-none flex justify-center">
          <div
            className={`max-w-md w-full px-4 py-2.5 rounded-2xl shadow-lg text-xs font-bold text-white ${
              toast.type === 'success' ? 'bg-[#171717] border border-[#E51E3C]' : 'bg-[#E51E3C]'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      <main className="flex-1 w-full">
        {(activeSection === 'accueil' ||
          activeSection === 'boutiques' ||
          activeSection === 'categories' ||
          activeSection === 'promotions') && (
          <CatalogSection
            mode={catalogMode}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            favoriteProductIds={favoriteIds}
            compareProductIds={compareIds}
            onAddToCart={handleAddToCart}
            onToggleFavorite={handleToggleFavorite}
            onToggleCompare={handleToggleCompare}
            onSuggestionsReady={setSearchSuggestions}
            onNavigateSection={(sec) => setActiveSection(sec as ExtendedSection)}
          />
        )}

        {activeSection === 'panier' && (
          <CartCheckoutSection
            items={cartItems}
            loadingCart={loadingCart}
            onUpdateQuantity={handleUpdateCartQuantity}
            onRemoveItem={handleRemoveCartItem}
            onOrderCreatedRefresh={async () => {
              await refreshCart(userId);
              await refreshUserMeta(userId);
            }}
          />
        )}

        {(activeSection === 'mes-commandes' || activeSection === 'notifications') && (
          <OrdersAndActivitySection
            mode={activeSection}
            onNotificationsChanged={() => refreshUserMeta(userId)}
          />
        )}

        {activeSection === 'mon-compte' && <AuthAccountSection />}

        {activeSection === 'espace-vendeur' && <SellerDashboardSection />}

        {activeSection === 'administration' && <AdminDashboardSection />}

        {(activeSection === 'petites-annonces' ||
          activeSection === 'services' ||
          activeSection === 'comparateur' ||
          activeSection === 'favoris') && (
          <MarketplaceExtrasSection
            mode={activeSection}
            allProducts={catalogSnapshot}
            favoriteIds={favoriteIds}
            compareIds={compareIds}
            onAddToCart={(pid) => handleAddToCart(pid, null, 1)}
            onToggleFavorite={handleToggleFavorite}
            onToggleCompare={handleToggleCompare}
            onClearCompare={() => setCompareIds(new Set())}
          />
        )}
      </main>

      <footer className="bg-white dark:bg-[#222222] border-t border-[#E8E8EC] dark:border-[#383838] py-4 px-3 text-center text-[11px] text-[#77777F] dark:text-zinc-400">
        <p className="font-extrabold text-[#E51E3C]">
          MAHAJANGA MARKET — Mahajanga, Madagascar
        </p>
        <p className="mt-0.5">
          Ariary (Ar) • Acompte 10 % • Solde à la livraison
        </p>
      </footer>
    </div>
  );
};

export default App;
