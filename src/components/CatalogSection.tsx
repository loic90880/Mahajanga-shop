import React, { useEffect, useMemo, useState } from 'react';
import {
  SlidersHorizontal,
  Store,
  BadgeCheck,
  MapPin,
  ArrowLeft,
  ShoppingCart,
  Heart,
  Scale,
  Star,
  Tag,
  Sparkles,
  Loader2,
  X,
  ChevronRight,
  Flame,
  Smartphone,
  Laptop,
  Shirt,
  Tv,
  Building2,
  Wrench,
  Grid,
  Megaphone,
} from 'lucide-react';
import { supabase } from '../services/supabase';
import { ProductCard, ProductCardData, formatAriary } from './ProductCard';

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
}

export interface ShopItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  quartier: string | null;
  city: string | null;
  phone: string | null;
  is_verified: boolean;
  rating_avg: number;
  logo_url: string | null;
}

interface ProductVariantRow {
  id: string;
  product_id: string;
  color_name: string | null;
  size_label: string | null;
  price_mga: number | null;
  stock_quantity: number;
  is_active: boolean;
}

interface ProductDetailRow extends ProductCardData {
  description: string;
  category_id: string | null;
  shop_id: string;
  condition: string;
  variants: ProductVariantRow[];
  gallery: string[];
}

export interface CatalogSectionProps {
  mode: 'accueil' | 'boutiques' | 'categories' | 'promotions';
  searchQuery: string;
  onSearchChange: (q: string) => void;
  favoriteProductIds: Set<string>;
  compareProductIds: Set<string>;
  onAddToCart: (productId: string, variantId?: string | null, quantity?: number) => Promise<void>;
  onToggleFavorite: (productId: string) => Promise<void>;
  onToggleCompare: (productId: string) => void;
  onSuggestionsReady?: (suggestions: string[]) => void;
  onNavigateSection?: (section: string) => void;
}

const BANNERS = [
  {
    kicker: 'À LA UNE • MAHAJANGA MARKET',
    title: 'Achetez et vendez facilement à Mahajanga avec Orange Money, MVola et Airtel Money.',
    cta: 'Publier',
    target: 'espace-vendeur',
  },
  {
    kicker: 'ACOMPTE 10 % • PAIEMENT SÉCURISÉ',
    title: 'Commandez vos produits locaux et réglez le solde à la livraison dans tous les quartiers.',
    cta: 'Promotions',
    target: 'promotions',
  },
  {
    kicker: 'BOUTIQUES & SERVICES LOCAUX',
    title: 'Téléphones, mode, électroménager, immobilier et artisans vérifiés à Mahajanga.',
    cta: 'Boutiques',
    target: 'boutiques',
  },
];

function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isFuzzyMatch(haystack: string, query: string): boolean {
  const h = normalizeText(haystack);
  const q = normalizeText(query);
  if (!q) return true;
  if (h.includes(q)) return true;

  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every((token) => {
    if (h.includes(token)) return true;
    if (token.length >= 4) {
      const words = h.split(/[^a-z0-9]+/);
      return words.some((w) => {
        if (Math.abs(w.length - token.length) > 1) return false;
        let diffs = 0;
        const maxLen = Math.max(w.length, token.length);
        for (let i = 0; i < maxLen; i++) {
          if (w[i] !== token[i]) diffs++;
          if (diffs > 1) return false;
        }
        return true;
      });
    }
    return false;
  });
}

function pickCategoryIcon(name: string): React.ComponentType<{ className?: string }> {
  const n = normalizeText(name);
  if (n.includes('tele') || n.includes('phone') || n.includes('mobile')) return Smartphone;
  if (n.includes('info') || n.includes('ordi') || n.includes('pc')) return Laptop;
  if (n.includes('mode') || n.includes('vet') || n.includes('chauss')) return Shirt;
  if (n.includes('electro') || n.includes('maison') || n.includes('tv')) return Tv;
  if (n.includes('immo') || n.includes('terrain') || n.includes('maison')) return Building2;
  if (n.includes('serv') || n.includes('repar')) return Wrench;
  if (n.includes('annon')) return Megaphone;
  return Grid;
}

export const CatalogSection: React.FC<CatalogSectionProps> = ({
  mode,
  searchQuery,
  onSearchChange,
  favoriteProductIds,
  compareProductIds,
  onAddToCart,
  onToggleFavorite,
  onToggleCompare,
  onSuggestionsReady,
  onNavigateSection,
}) => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [shops, setShops] = useState<ShopItem[]>([]);
  const [products, setProducts] = useState<ProductDetailRow[]>([]);

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedShop, setSelectedShop] = useState<string>('ALL');
  const [selectedCondition, setSelectedCondition] = useState<string>('ALL');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('mm_recent_searches');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, 6);
      }
    } catch {}
    return [];
  });
  const [sortBy, setSortBy] = useState<'pertinence' | 'price_asc' | 'price_desc' | 'rating'>(
    'pertinence'
  );
  const [showFilters, setShowFilters] = useState(false);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [homeSectionOrder, setHomeSectionOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('mm_home_sections_order');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return ['annonces', 'promotions', 'populaires', 'nouveautes', 'boutiques'];
  });
  const [showSectionSorter, setShowSectionSorter] = useState(false);

  const moveHomeSection = (key: string, dir: -1 | 1) => {
    setHomeSectionOrder((prev) => {
      const idx = prev.indexOf(key);
      if (idx === -1) return prev;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      try { localStorage.setItem('mm_home_sections_order', JSON.stringify(copy)); } catch {}
      return copy;
    });
  };

  const [activeProductId, setActiveProductId] = useState<string | null>(null);
  const [productReviews, setProductReviews] = useState<Array<{ id: string; rating: number; comment: string | null; created_at: string }>>([]);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [detailQty, setDetailQty] = useState(1);
  const [addingDetailCart, setAddingDetailCart] = useState(false);

  useEffect(() => {
    let mounted = true;

    const loadCatalog = async () => {
      setLoading(true);
      setErrorMsg(null);

      try {
        const [catRes, shopRes, prodRes, imgRes, varRes] = await Promise.all([
          supabase.from('categories').select('id, name, slug, parent_id'),
          supabase
            .from('shops')
            .select('id, name, slug, description, quartier, city, is_verified, rating_avg, logo_url')
            .eq('is_active', true)
            .order('name'),
          supabase
            .from('products')
            .select(
              'id, shop_id, category_id, name, description, condition, price_mga, promo_price_mga, stock_quantity, is_sponsored, rating_avg, reviews_count, status'
            )
            .in('status', ['PUBLIE', 'RUPTURE_STOCK'])
            .order('is_sponsored', { ascending: false })
            .order('created_at', { ascending: false }),
          supabase
            .from('product_images')
            .select('product_id, image_url, is_primary, sort_order')
            .order('sort_order', { ascending: true }),
          supabase
            .from('product_variants')
            .select('id, product_id, color_name, size_label, price_mga, stock_quantity, is_active')
            .eq('is_active', true),
        ]);

        if (shopRes.error) throw shopRes.error;
        if (prodRes.error) throw prodRes.error;

        if (!mounted) return;

        const catList = (catRes.data || []) as CategoryItem[];
        const shopList = (shopRes.data || []) as ShopItem[];
        const shopMap = new Map(shopList.map((s) => [s.id, s]));

        const galleryMap = new Map<string, string[]>();
        for (const img of imgRes.data || []) {
          const list = galleryMap.get(img.product_id) || [];
          if (img.image_url) {
            if (img.is_primary) list.unshift(img.image_url);
            else list.push(img.image_url);
          }
          galleryMap.set(img.product_id, list);
        }

        const variantMap = new Map<string, ProductVariantRow[]>();
        for (const v of (varRes.data || []) as ProductVariantRow[]) {
          const list = variantMap.get(v.product_id) || [];
          list.push(v);
          variantMap.set(v.product_id, list);
        }

        const formattedProducts: ProductDetailRow[] = (prodRes.data || []).map((p) => {
          const sh = shopMap.get(p.shop_id);
          const gal = galleryMap.get(p.id) || [];
          return {
            id: p.id,
            shop_id: p.shop_id,
            category_id: p.category_id,
            name: p.name,
            description: p.description || '',
            condition: p.condition || 'NEUF',
            price_mga: Number(p.price_mga || 0),
            promo_price_mga: p.promo_price_mga !== null ? Number(p.promo_price_mga) : null,
            stock_quantity: Number(p.stock_quantity || 0),
            image_url: gal[0] || null,
            gallery: gal,
            shop_name: sh?.name || 'Boutique Mahajanga',
            shop_is_verified: Boolean(sh?.is_verified),
            rating_avg: Number(p.rating_avg || 0),
            reviews_count: Number(p.reviews_count || 0),
            is_sponsored: Boolean(p.is_sponsored),
            variants: variantMap.get(p.id) || [],
          };
        });

        setCategories(catList);
        setShops(shopList);
        setProducts(formattedProducts);

        const suggestions = Array.from(
          new Set([
            ...formattedProducts.map((item) => item.name),
            ...shopList.map((s) => s.name),
            ...catList.map((c) => c.name),
          ])
        );
        onSuggestionsReady?.(suggestions);
      } catch (err: unknown) {
        if (!mounted) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : typeof err === 'object' && err !== null && 'message' in err
            ? String((err as { message?: unknown }).message)
            : 'Impossible de charger le catalogue.'
        );
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void loadCatalog();
    return () => {
      mounted = false;
    };
  }, [onSuggestionsReady]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setRecentSearches((prev) => {
      const next = [q, ...prev.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 6);
      try { localStorage.setItem('mm_recent_searches', JSON.stringify(next)); } catch {}
      return next;
    });
  }, [searchQuery]);


  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parent_id),
    [categories]
  );

  const activeParentId = useMemo(() => {
    if (selectedCategory === 'ALL') return null;
    const found = categories.find((c) => c.id === selectedCategory);
    if (!found) return null;
    return found.parent_id || found.id;
  }, [categories, selectedCategory]);

  const subCategoriesForSelected = useMemo(() => {
    if (!activeParentId) return [];
    return categories.filter((c) => c.parent_id === activeParentId);
  }, [categories, activeParentId]);

  const filteredProducts = useMemo(() => {
    const parsedMaxPrice = maxPrice.trim() ? Number(maxPrice) : null;

    const list = products.filter((item) => {
      if (mode === 'promotions') {
        const hasPromo =
          typeof item.promo_price_mga === 'number' &&
          item.promo_price_mga > 0 &&
          item.promo_price_mga < item.price_mga;
        if (!hasPromo) return false;
      }

      if (selectedCategory !== 'ALL') {
        const childIds = categories
          .filter((c) => c.parent_id === selectedCategory)
          .map((c) => c.id);
        const allowedIds = new Set([selectedCategory, ...childIds]);
        if (!item.category_id || !allowedIds.has(item.category_id)) {
          return false;
        }
      }

      if (selectedShop !== 'ALL' && item.shop_id !== selectedShop) {
        return false;
      }

      if (selectedCondition !== 'ALL' && item.condition !== selectedCondition) {
        return false;
      }

      const effectivePrice =
        typeof item.promo_price_mga === 'number' &&
        item.promo_price_mga > 0 &&
        item.promo_price_mga < item.price_mga
          ? item.promo_price_mga
          : item.price_mga;

      if (parsedMaxPrice !== null && !Number.isNaN(parsedMaxPrice) && effectivePrice > parsedMaxPrice) {
        return false;
      }

      if (searchQuery.trim()) {
        const catName = categories.find((c) => c.id === item.category_id)?.name || '';
        const shopObj = shops.find((s) => s.id === item.shop_id);
        const shopLoc = [shopObj?.quartier, shopObj?.city].filter(Boolean).join(' ');
        const match =
          isFuzzyMatch(item.name, searchQuery) ||
          isFuzzyMatch(item.description, searchQuery) ||
          isFuzzyMatch(item.shop_name, searchQuery) ||
          isFuzzyMatch(catName, searchQuery) ||
          isFuzzyMatch(shopLoc, searchQuery);
        if (!match) return false;
      }

      return true;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => {
        const pa = a.promo_price_mga ?? a.price_mga;
        const pb = b.promo_price_mga ?? b.price_mga;
        return pa - pb;
      });
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => {
        const pa = a.promo_price_mga ?? a.price_mga;
        const pb = b.promo_price_mga ?? b.price_mga;
        return pb - pa;
      });
    }
    if (sortBy === 'rating') {
      return [...list].sort((a, b) => (b.rating_avg || 0) - (a.rating_avg || 0));
    }
    return list;
  }, [
    products,
    mode,
    selectedCategory,
    selectedShop,
    selectedCondition,
    maxPrice,
    searchQuery,
    sortBy,
  ]);

  const activeProduct = useMemo(
    () => products.find((p) => p.id === activeProductId) || null,
    [products, activeProductId]
  );

  const openProductDetail = (id: string) => {
    const found = products.find((p) => p.id === id);
    setActiveProductId(id);
    setSelectedVariantId(found?.variants[0]?.id || null);
    setActiveImageIndex(0);
    setDetailQty(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14 flex flex-col items-center justify-center gap-2 text-xs text-[#77777F] dark:text-zinc-400">
        <Loader2 className="w-6 h-6 animate-spin text-[#E51E3C]" />
        <span>Chargement de MAHAJANGA MARKET...</span>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="max-w-xl mx-auto px-3 py-6">
        <div className="mm-card p-4 border-[#E51E3C] text-[#E51E3C] text-xs font-semibold">
          {errorMsg}
        </div>
      </div>
    );
  }

  // Fiche produit détaillée mobile
  if (activeProduct) {
    const chosenVariant =
      activeProduct.variants.find((v) => v.id === selectedVariantId) || null;
    const basePrice =
      chosenVariant && typeof chosenVariant.price_mga === 'number'
        ? chosenVariant.price_mga
        : activeProduct.promo_price_mga ?? activeProduct.price_mga;
    const availableStock = chosenVariant
      ? chosenVariant.stock_quantity
      : activeProduct.stock_quantity;
    const gallery = activeProduct.gallery.length > 0 ? activeProduct.gallery : [];
    const currentImage = gallery[activeImageIndex] || activeProduct.image_url || null;

    const handleDetailAdd = async () => {
      if (addingDetailCart || availableStock <= 0) return;
      setAddingDetailCart(true);
      try {
        await onAddToCart(activeProduct.id, chosenVariant?.id || null, detailQty);
      } finally {
        setAddingDetailCart(false);
      }
    };

    return (
      <section className="max-w-xl mx-auto px-3 py-4 space-y-4">
        <button
          type="button"
          onClick={() => setActiveProductId(null)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#222222] border border-[#E8E8EC] dark:border-[#383838] text-xs font-bold text-[#171717] dark:text-white active:scale-95 transition"
        >
          <ArrowLeft className="w-4 h-4 text-[#E51E3C]" />
          <span>Retour</span>
        </button>

        <div className="mm-card p-3.5 space-y-4">
          <div className="aspect-square rounded-2xl bg-[#F4F4F6] dark:bg-[#151515] overflow-hidden flex items-center justify-center">
            {currentImage ? (
              <img
                src={currentImage}
                alt={activeProduct.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xs text-[#77777F]">Photo non disponible</span>
            )}
          </div>

          {gallery.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {gallery.map((imgUrl, idx) => (
                <button
                  key={`${imgUrl}-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIndex(idx)}
                  className={`w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 ${
                    activeImageIndex === idx
                      ? 'border-[#E51E3C]'
                      : 'border-transparent opacity-70'
                  }`}
                >
                  <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="px-2.5 py-1 rounded-full bg-[#FFF0F2] dark:bg-[#E51E3C]/15 text-[#E51E3C] font-bold inline-flex items-center gap-1">
                <Store className="w-3 h-3" />
                {activeProduct.shop_name}
                {activeProduct.shop_is_verified && <BadgeCheck className="w-3.5 h-3.5" />}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#F4F4F6] dark:bg-[#151515] text-[#171717] dark:text-zinc-200 font-semibold">
                {activeProduct.condition}
              </span>
              {typeof activeProduct.rating_avg === 'number' && activeProduct.rating_avg > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-[#FFF0F2] dark:bg-[#E51E3C]/15 text-[#171717] dark:text-white font-bold inline-flex items-center gap-1">
                  <Star className="w-3 h-3 text-[#FF8A24] fill-current" />
                  {activeProduct.rating_avg.toFixed(1)} ({activeProduct.reviews_count || 0})
                </span>
              )}
            </div>

            <h1 className="text-lg font-extrabold text-[#171717] dark:text-white leading-snug">
              {activeProduct.name}
            </h1>

            <div className="flex items-baseline gap-2.5">
              <span className="text-xl font-extrabold text-[#E51E3C]">
                {formatAriary(basePrice)}
              </span>
              {activeProduct.promo_price_mga &&
                activeProduct.promo_price_mga < activeProduct.price_mga && (
                  <span className="text-xs text-[#77777F] line-through">
                    {formatAriary(activeProduct.price_mga)}
                  </span>
                )}
            </div>

            <p className="text-xs font-bold">
              {availableStock > 0 ? (
                <span className="text-[#171717] dark:text-zinc-200">
                  En stock ({availableStock} disponibles)
                </span>
              ) : (
                <span className="text-[#E51E3C]">Rupture de stock</span>
              )}
            </p>

            {activeProduct.variants.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="block text-xs font-bold text-[#171717] dark:text-white">
                  Variantes :
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeProduct.variants.map((v) => {
                    const label =
                      [v.color_name, v.size_label].filter(Boolean).join(' • ') || 'Standard';
                    const active = v.id === selectedVariantId;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVariantId(v.id)}
                        className={`px-3 py-1.5 rounded-full border text-xs font-bold transition ${
                          active
                            ? 'border-[#E51E3C] bg-[#E51E3C] text-white'
                            : 'border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-zinc-200'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 gap-2">
              <div className="inline-flex items-center rounded-full border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515]">
                <button
                  type="button"
                  onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 font-bold text-sm text-[#171717] dark:text-white"
                >
                  -
                </button>
                <span className="px-3 text-xs font-extrabold">{detailQty}</span>
                <button
                  type="button"
                  onClick={() =>
                    setDetailQty((q) => Math.min(Math.max(1, availableStock), q + 1))
                  }
                  className="w-9 h-9 font-bold text-sm text-[#171717] dark:text-white"
                >
                  +
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void onToggleFavorite(activeProduct.id)}
                  aria-label="Favoris"
                  className={`w-10 h-10 rounded-full border flex items-center justify-center transition ${
                    favoriteProductIds.has(activeProduct.id)
                      ? 'bg-[#E51E3C] border-[#E51E3C] text-white'
                      : 'bg-white dark:bg-[#222222] border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-white'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${
                      favoriteProductIds.has(activeProduct.id) ? 'fill-current' : ''
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => onToggleCompare(activeProduct.id)}
                  aria-label="Comparer"
                  className={`w-10 h-10 rounded-full border flex items-center justify-center transition ${
                    compareProductIds.has(activeProduct.id)
                      ? 'bg-[#171717] border-[#171717] text-white'
                      : 'bg-white dark:bg-[#222222] border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-white'
                  }`}
                >
                  <Scale className="w-4 h-4" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleDetailAdd()}
              disabled={addingDetailCart || availableStock <= 0}
              className="w-full py-3 rounded-full bg-[#E51E3C] hover:bg-[#C91532] disabled:bg-zinc-300 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition active:scale-98"
            >
              {addingDetailCart ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShoppingCart className="w-4 h-4" />
              )}
              <span>
                {availableStock > 0 ? 'Ajouter au panier' : 'Produit indisponible'}
              </span>
            </button>

            {activeProduct.description && (
              <div className="pt-3 border-t border-[#E8E8EC] dark:border-[#383838] space-y-1">
                <h2 className="text-xs font-extrabold text-[#171717] dark:text-white">
                  Description
                </h2>
                <p className="text-xs text-[#77777F] dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                  {activeProduct.description}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  const currentBanner = BANNERS[bannerIndex] || BANNERS[0];

  return (
    <section className="max-w-xl mx-auto px-3 py-3 space-y-5">
      {/* Bannière principale mobile */}
      {mode === 'accueil' && (
        <div className="mm-card p-4 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFF0F2] dark:bg-[#E51E3C]/15 text-[#E51E3C] text-[10px] font-extrabold tracking-wide">
            <Flame className="w-3 h-3" />
            <span>{currentBanner.kicker}</span>
          </div>

          <h1 className="text-base font-extrabold text-[#171717] dark:text-white leading-snug">
            {currentBanner.title}
          </h1>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => onNavigateSection?.(currentBanner.target)}
              className="mm-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{currentBanner.cta}</span>
            </button>

            <div className="flex items-center gap-1.5">
              {BANNERS.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setBannerIndex(idx)}
                  aria-label={`Bannière ${idx + 1}`}
                  className={`h-2 rounded-full transition-all ${
                    bannerIndex === idx
                      ? 'w-5 bg-[#E51E3C]'
                      : 'w-2 bg-[#E8E8EC] dark:bg-[#383838]'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Catégories populaires */}
      {(mode === 'accueil' || mode === 'categories') && categories.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-extrabold text-[#171717] dark:text-white">
              Catégories
            </h2>

          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`shrink-0 px-3 py-2 rounded-full text-xs font-bold border transition ${
                selectedCategory === 'ALL'
                  ? 'bg-[#E51E3C] border-[#E51E3C] text-white'
                  : 'bg-white dark:bg-[#222222] border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-zinc-200'
              }`}
            >
              Toutes
            </button>

            {categories.map((cat) => {
              const IconComp = pickCategoryIcon(cat.name);
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(active ? 'ALL' : cat.id)}
                  className={`shrink-0 px-3 py-2 rounded-full text-xs font-bold border inline-flex items-center gap-1.5 transition ${
                    active
                      ? 'bg-[#E51E3C] border-[#E51E3C] text-white'
                      : 'bg-white dark:bg-[#222222] border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-zinc-200'
                  }`}
                >
                  <IconComp className="w-3.5 h-3.5" />
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Boutiques recommandées */}
      {mode === 'boutiques' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
              Boutiques de Mahajanga
            </h2>
            {selectedShop !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedShop('ALL')}
                className="text-xs font-bold text-[#E51E3C]"
              >
                Toutes les boutiques
              </button>
            )}
          </div>

          {shops.length === 0 ? (
            <div className="mm-card p-5 text-center text-xs text-[#77777F]">
              Aucune boutique active pour le moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5">
              {shops.map((sh) => {
                const isSelected = selectedShop === sh.id;
                return (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => setSelectedShop(isSelected ? 'ALL' : sh.id)}
                    className={`mm-card p-3.5 text-left flex items-center justify-between gap-3 border transition ${
                      isSelected ? 'border-[#E51E3C] bg-[#FFF0F2]/50 dark:bg-[#E51E3C]/10' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-extrabold text-[#171717] dark:text-white truncate">
                          {sh.name}
                        </span>
                        {sh.is_verified && (
                          <BadgeCheck className="w-4 h-4 text-[#E51E3C] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-[#77777F] dark:text-zinc-400 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-[#E51E3C] shrink-0" />
                        <span>{sh.quartier || sh.city || 'Mahajanga'}</span>
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#E51E3C] shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* En-tête catalogue + filtres */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {mode === 'promotions' && <Tag className="w-4 h-4 text-[#E51E3C]" />}
            <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
              {mode === 'promotions' ? 'Promotions en cours' : 'Dernières annonces'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFilters((f) => !f)}
              className="px-3 py-1.5 rounded-full bg-white dark:bg-[#222222] border border-[#E8E8EC] dark:border-[#383838] text-xs font-bold text-[#171717] dark:text-white inline-flex items-center gap-1"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#E51E3C]" />
              <span>Filtres</span>
            </button>

            {mode === 'accueil' && (
              <button
                type="button"
                onClick={() => onNavigateSection?.('categories')}
                className="text-xs font-extrabold text-[#E51E3C] inline-flex items-center gap-0.5"
              >
                <span>Voir plus</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {showFilters && (
          <div className="mm-card p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-[#171717] dark:text-white">
                Filtrer & trier
              </span>
              <button
                type="button"
                onClick={() => setShowFilters(false)}
                aria-label="Fermer les filtres"
                className="p-1 text-[#77777F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={selectedCondition}
                onChange={(e) => setSelectedCondition(e.target.value)}
                className="px-2.5 py-2 rounded-xl bg-[#F4F4F6] dark:bg-[#151515] border border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-white"
              >
                <option value="ALL">Tous états</option>
                <option value="NEUF">Neuf</option>
                <option value="OCCASION">Occasion</option>
                <option value="RECONDITIONNE">Reconditionné</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'pertinence' | 'price_asc' | 'price_desc' | 'rating')
                }
                className="px-2.5 py-2 rounded-xl bg-[#F4F4F6] dark:bg-[#151515] border border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-white"
              >
                <option value="pertinence">Pertinence</option>
                <option value="price_asc">Prix croissant</option>
                <option value="price_desc">Prix décroissant</option>
                <option value="rating">Meilleures notes</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="number"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Budget max en Ar"
                className="flex-1 px-3 py-2 rounded-xl bg-[#F4F4F6] dark:bg-[#151515] border border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-white"
              />
              {(selectedCategory !== 'ALL' ||
                selectedShop !== 'ALL' ||
                selectedCondition !== 'ALL' ||
                maxPrice.trim() ||
                searchQuery.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('ALL');
                    setSelectedShop('ALL');
                    setSelectedCondition('ALL');
                    setMaxPrice('');
                    onSearchChange('');
                  }}
                  className="px-3 py-2 rounded-xl bg-[#FFF0F2] text-[#E51E3C] font-bold"
                >
                  Réinitialiser
                </button>
              )}
            </div>
          </div>
        )}

        {filteredProducts.length === 0 ? (
          <div className="mm-card p-6 text-center space-y-2">
            <p className="text-xs font-bold text-[#171717] dark:text-white">
              Aucun produit trouvé
            </p>
            <p className="text-[11px] text-[#77777F] dark:text-zinc-400">
              Modifiez vos filtres ou revenez aux annonces disponibles à Mahajanga.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {filteredProducts.map((prod) => (
              <ProductCard
                key={prod.id}
                product={prod}
                isFavorite={favoriteProductIds.has(prod.id)}
                isCompared={compareProductIds.has(prod.id)}
                onSelectProduct={openProductDetail}
                onAddToCart={(pid) => onAddToCart(pid, null, 1)}
                onToggleFavorite={onToggleFavorite}
                onToggleCompare={onToggleCompare}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
