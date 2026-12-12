import React, { useEffect, useState } from 'react';
import {
  Store,
  Plus,
  Package,
  ShoppingBag,
  Loader2,
  Save,
  BadgeCheck,
  Edit3,
} from 'lucide-react';
import { supabase } from '../services/supabase';
import { formatAriary } from './ProductCard';

interface SellerShop {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  quartier: string | null;
  address: string | null;
  phone: string | null;
  is_verified: boolean;
  is_active: boolean;
}

interface SellerProduct {
  id: string;
  shop_id: string;
  category_id: string | null;
  name: string;
  description: string;
  condition: string;
  price_mga: number;
  promo_price_mga: number | null;
  stock_quantity: number;
  status: string;
  is_sponsored: boolean;
}

interface SellerOrder {
  id: string;
  order_code: string;
  status: string;
  products_total_mga: number;
  delivery_fee_mga: number;
  grand_total_mga: number;
  deposit_paid_mga: number;
  remaining_balance_mga: number;
  delivery_quartier: string;
  created_at: string;
}

interface CategoryOption {
  id: string;
  name: string;
}

async function compressImageFile(file: File, maxDim = 1024, quality = 0.72): Promise<Blob> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire l’image sélectionnée.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Format d’image non pris en charge.'));
    image.src = dataUrl;
  });

  let targetW = img.width || maxDim;
  let targetH = img.height || maxDim;
  if (targetW > maxDim || targetH > maxDim) {
    if (targetW >= targetH) {
      targetH = Math.max(1, Math.round((targetH * maxDim) / targetW));
      targetW = maxDim;
    } else {
      targetW = Math.max(1, Math.round((targetW * maxDim) / targetH));
      targetH = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Compression d’image indisponible sur cet appareil.');
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Échec de la compression de l’image.'));
        else resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

function buildProductSlug(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || 'produit'}-${suffix}`;
}

async function cleanupZeroStockProducts(
  items: Array<{ id: string; stock_quantity: number }>
): Promise<string[]> {
  const zeroIds = items.filter((it) => Number(it.stock_quantity || 0) <= 0).map((it) => it.id);
  if (zeroIds.length === 0) return items.map((it) => it.id);

  await supabase.from('product_images').delete().in('product_id', zeroIds);
  const { error: delErr } = await supabase.from('products').delete().in('id', zeroIds);

  if (!delErr) {
    return zeroIds;
  }

  // Si une commande référence déjà le produit, on l'archive pour le retirer des ventes actives
  await supabase.from('products').update({ status: 'ARCHIVED' }).in('id', zeroIds);
  return zeroIds;
}

export const SellerDashboardSection: React.FC = () => {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [shop, setShop] = useState<SellerShop | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [products, setProducts] = useState<SellerProduct[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [sellerOrderFilter, setSellerOrderFilter] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');
  const [activeTab, setActiveTab] = useState<'produits' | 'commandes' | 'boutique'>('produits');

  // Formulaire création / édition produit
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState('');
  const [prodCondition, setProdCondition] = useState('NEUF');
  const [prodPrice, setProdPrice] = useState('');
  const [prodPromoPrice, setProdPromoPrice] = useState('');
  const [prodStock, setProdStock] = useState('1');
  const [prodStatus, setProdStatus] = useState('PUBLIE');
  const [prodDescription, setProdDescription] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);
  const [compressedBlob, setCompressedBlob] = useState<Blob | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);
  const [photoStats, setPhotoStats] = useState<{ beforeKb: number; afterKb: number } | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);

  // Édition boutique
  const [shopName, setShopName] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopQuartier, setShopQuartier] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [shopDesc, setShopDesc] = useState('');
  const [savingShop, setSavingShop] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadSellerSpace = async (uid: string) => {
    setLoading(true);
    try {
      const [{ data: catData }, { data: shopData }] = await Promise.all([
        supabase.from('categories').select('id, name').eq('is_active', true).order('name'),
        supabase.from('shops').select('*').eq('owner_id', uid).maybeSingle(),
      ]);

      setCategories((catData || []) as CategoryOption[]);

      if (!shopData) {
        setShop(null);
        setProducts([]);
        setOrders([]);
        return;
      }

      const s = shopData as SellerShop;
      setShop(s);
      setShopName(s.name || '');
      setShopPhone(s.phone || '');
      setShopQuartier(s.quartier || '');
      setShopAddress(s.address || '');
      setShopDesc(s.description || '');

      const [{ data: prodData }, { data: ordData }] = await Promise.all([
        supabase
          .from('products')
          .select(
            'id, shop_id, category_id, name, description, condition, price_mga, promo_price_mga, stock_quantity, status, is_sponsored'
          )
          .eq('shop_id', s.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('orders')
          .select(
            'id, order_code, status, products_total_mga, delivery_fee_mga, grand_total_mga, deposit_paid_mga, remaining_balance_mga, delivery_quartier, created_at'
          )
          .eq('shop_id', s.id)
          .order('created_at', { ascending: false }),
      ]);

      setProducts((prodData || []) as SellerProduct[]);
      setOrders((ordData || []) as SellerOrder[]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!mounted) return;
      const uid = data.user?.id || null;
      setUserId(uid);
      if (uid) {
        void loadSellerSpace(uid);
      } else {
        setLoading(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const resetProductForm = () => {
    setEditingProductId(null);
    setProdName('');
    setProdCategoryId(categories[0]?.id || '');
    setProdCondition('NEUF');
    setProdPrice('');
    setProdPromoPrice('');
    setProdStock('1');
    setProdStatus('PUBLIE');
    setProdDescription('');
    setCompressedBlob(null);
    setPhotoPreviewUrl(null);
    setExistingPhotoUrl(null);
    setPhotoStats(null);
  };

  const handleEditProduct = (p: SellerProduct) => {
    setEditingProductId(p.id);
    setProdName(p.name);
    setProdCategoryId(p.category_id || '');
    setProdCondition(p.condition || 'NEUF');
    setProdPrice(String(p.price_mga));
    setProdPromoPrice(p.promo_price_mga !== null ? String(p.promo_price_mga) : '');
    setProdStock(String(p.stock_quantity));
    setProdStatus(p.status);
    setProdDescription(p.description || '');
    setCompressedBlob(null);
    setPhotoStats(null);
    setPhotoPreviewUrl(null);
    setExistingPhotoUrl(null);
    void (async () => {
      try {
        const { data: imgs } = await supabase
          .from('product_images')
          .select('image_url, is_primary')
          .eq('product_id', p.id)
          .order('is_primary', { ascending: false })
          .limit(1);
        const firstUrl = imgs?.[0]?.image_url || null;
        setExistingPhotoUrl(firstUrl);
        setPhotoPreviewUrl(firstUrl);
      } catch {
        setExistingPhotoUrl(null);
        setPhotoPreviewUrl(null);
      }
    })();
    setActiveTab('produits');
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !shop || savingProduct) return;
    setSavingProduct(true);
    setFeedback(null);

    try {
      const priceNum = Number(prodPrice);
      if (Number.isNaN(priceNum) || priceNum <= 0) {
        throw new Error('Veuillez saisir un prix valide en Ariary.');
      }

      const promoNum =
        prodPromoPrice.trim() && !Number.isNaN(Number(prodPromoPrice))
          ? Number(prodPromoPrice)
          : null;

      if (promoNum !== null && (promoNum <= 0 || promoNum >= priceNum)) {
        throw new Error('Le prix promotionnel doit être inférieur au prix normal.');
      }

      const stockNum = Math.max(0, Number(prodStock) || 0);
      const effectiveStatus = stockNum <= 0 ? 'RUPTURE_STOCK' : prodStatus;

      if (!compressedBlob && !existingPhotoUrl) {
        throw new Error('Veuillez sélectionner une photo depuis la galerie avant de publier le produit.');
      }

      if (editingProductId) {
        const { error } = await supabase
          .from('products')
          .update({
            name: prodName.trim(),
            category_id: prodCategoryId || null,
            condition: prodCondition,
            price_mga: priceNum,
            promo_price_mga: promoNum,
            stock_quantity: stockNum,
            status: effectiveStatus,
            description: prodDescription.trim(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', editingProductId)
          .eq('shop_id', shop.id);

        if (error) throw error;
        setFeedback({ type: 'success', text: 'Produit mis à jour.' });
      } else {
        const { data: insertedProd, error } = await supabase
          .from('products')
          .insert({
            shop_id: shop.id,
            seller_id: userId,
            category_id: prodCategoryId || null,
            name: prodName.trim(),
            slug: buildProductSlug(prodName.trim()),
            description: prodDescription.trim(),
            condition: prodCondition,
            price_mga: priceNum,
            promo_price_mga: promoNum,
            stock_quantity: stockNum,
            status: effectiveStatus,
          })
          .select('id')
          .single();

        if (error) throw error;

        if (insertedProd?.id && compressedBlob) {
          const filePath = `${userId}/${insertedProd.id}/${Date.now()}.jpg`;
          const { error: upErr } = await supabase.storage
            .from('product-images')
            .upload(filePath, compressedBlob, { contentType: 'image/jpeg', upsert: true });
          if (upErr) throw upErr;
          const { data: pubData } = supabase.storage.from('product-images').getPublicUrl(filePath);
          const publicUrl = pubData?.publicUrl;
          if (publicUrl) {
            const { error: imgErr } = await supabase.from('product_images').insert({
              product_id: insertedProd.id,
              image_url: publicUrl,
              is_primary: true,
              sort_order: 0,
            });
            if (imgErr) throw imgErr;
          }
        }

        setFeedback({ type: 'success', text: 'Nouveau produit publié avec sa photo compressée.' });
      }

      resetProductForm();
      await loadSellerSpace(userId);
    } catch (err: unknown) {
      setFeedback({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : typeof err === 'object' && err !== null
                ? [
                    'message' in err ? String((err as { message?: unknown }).message || '') : '',
                    'details' in err ? String((err as { details?: unknown }).details || '') : '',
                    'hint' in err ? String((err as { hint?: unknown }).hint || '') : '',
                    'code' in err ? String((err as { code?: unknown }).code || '') : '',
                  ]
                    .filter(Boolean)
                    .join(' — ') || 'Erreur lors de l’enregistrement du produit.'
                : typeof err === 'string' && err.trim()
                  ? err
                  : 'Erreur lors de l’enregistrement du produit.',
        });
    } finally {
      setSavingProduct(false);
    }
  };

  const handleUpdateShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || !shop || savingShop) return;
    setSavingShop(true);
    setFeedback(null);

    try {
      const { error } = await supabase
        .from('shops')
        .update({
          name: shopName.trim(),
          phone: shopPhone.trim() || null,
          quartier: shopQuartier.trim() || null,
          address: shopAddress.trim() || null,
          description: shopDesc.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', shop.id)
        .eq('owner_id', userId);

      if (error) throw error;
      setFeedback({ type: 'success', text: 'Informations de la boutique enregistrées.' });
      await loadSellerSpace(userId);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible de mettre à jour la boutique.',
      });
    } finally {
      setSavingShop(false);
    }
  };

  const handleSellerOrderStatus = async (orderId: string, nextStatus: string) => {
    if (!userId || !shop) return;
    setFeedback(null);
    const { error } = await supabase
      .from('orders')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', orderId)
      .eq('shop_id', shop.id);

    if (error) {
      setFeedback({ type: 'error', text: error.message });
      return;
    }
    setFeedback({ type: 'success', text: `Statut mis à jour : ${nextStatus}.` });
    await loadSellerSpace(userId);
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-16 flex items-center justify-center gap-2 text-[#77777F] dark:text-zinc-300">
        <Loader2 className="w-5 h-5 animate-spin text-[#E51E3C]" />
        <span>Chargement de l’espace vendeur...</span>
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="mm-card p-6 text-center space-y-2">
          <Store className="w-8 h-8 mx-auto text-[#E51E3C]" />
          <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
            Aucune boutique active associée à ce compte
          </h2>
          <p className="text-xs text-[#77777F] dark:text-zinc-400">
            Soumettez une candidature via le bouton « DEVENIR VENDEUR » dans votre profil ou attendez la validation de votre boutique.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      <div className="mm-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold text-[#171717] dark:text-white">{shop.name}</h1>
            {shop.is_verified && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FFF0F2] text-[#E51E3C] dark:bg-[#E51E3C]/20 dark:text-white">
                <BadgeCheck className="w-3.5 h-3.5" />
                Vérifiée
              </span>
            )}
          </div>
          <p className="text-xs text-[#77777F] dark:text-zinc-400 mt-0.5">
            {shop.quartier ? `${shop.quartier}, Mahajanga` : 'Mahajanga'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('produits')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              activeTab === 'produits'
                ? 'bg-[#E51E3C] text-white'
                : 'bg-[#F4F4F6] dark:bg-[#151515] text-[#171717] dark:text-zinc-200'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Produits ({products.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('commandes')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              activeTab === 'commandes'
                ? 'bg-[#E51E3C] text-white'
                : 'bg-[#F4F4F6] dark:bg-[#151515] text-[#171717] dark:text-zinc-200'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Commandes ({orders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('boutique')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              activeTab === 'boutique'
                ? 'bg-[#E51E3C] text-white'
                : 'bg-[#F4F4F6] dark:bg-[#151515] text-[#171717] dark:text-zinc-200'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>Boutique</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-[#FFF0F2] border-[#E51E3C]/30 text-[#171717] dark:bg-[#222222] dark:border-[#E51E3C]/50 dark:text-white'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/50 dark:border-red-800 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {activeTab === 'produits' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleSaveProduct} className="mm-card p-5 space-y-3.5 h-fit">
            <h2 className="text-base font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#E51E3C]" />
              <span>{editingProductId ? 'Modifier le produit' : 'Ajouter un produit'}</span>
            </h2>

            <div>
              <label className="block text-xs font-semibold mb-1">Nom du produit *</label>
              <input
                type="text"
                required
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Catégorie</label>
              <select
                value={prodCategoryId}
                onChange={(e) => setProdCategoryId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              >
                <option value="">-- Choisir --</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Prix normal (Ar) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Prix promo (Ar)</label>
                <input
                  type="number"
                  min={1}
                  value={prodPromoPrice}
                  onChange={(e) => setProdPromoPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Stock *</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={prodStock}
                  onChange={(e) => setProdStock(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">État</label>
                <select
                  value={prodCondition}
                  onChange={(e) => setProdCondition(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
                >
                  <option value="NEUF">Neuf</option>
                  <option value="OCCASION">Occasion</option>
                  <option value="RECONDITIONNE">Reconditionné</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Statut</label>
              <select
                value={prodStatus}
                onChange={(e) => setProdStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              >
                <option value="PUBLIE">Publié</option>
                <option value="BROUILLON">Brouillon</option>
                <option value="RUPTURE_STOCK">Rupture de stock</option>
                <option value="ARCHIVE">Archivé</option>
              </select>
            </div>

                            <div className="space-y-2">
                  <label className="block text-xs font-semibold mb-1">Photo de la galerie (obligatoire) *</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setFeedback(null);
                      setCompressingPhoto(true);
                      const beforeKb = Math.max(1, Math.round(file.size / 1024));
                      void (async () => {
                        try {
                          const blob = await compressImageFile(file);
                          const afterKb = Math.max(1, Math.round(blob.size / 1024));
                          setCompressedBlob(blob);
                          setPhotoStats({ beforeKb, afterKb });
                          setPhotoPreviewUrl((prev) => {
                            if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
                            return URL.createObjectURL(blob);
                          });
                        } catch (err: unknown) {
                          setCompressedBlob(null);
                          setPhotoStats(null);
                          setFeedback({
                            type: 'error',
                            text: err instanceof Error ? err.message : 'Erreur lors de la compression de l’image.',
                          });
                        } finally {
                          setCompressingPhoto(false);
                        }
                      })();
                    }}
                    className="w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[#E51E3C] file:text-white"
                  />
                  {compressingPhoto && (
                    <p className="text-[11px] font-semibold text-[#77777F]">Compression de l’image en cours...</p>
                  )}
                  {photoStats && (
                    <p className="text-[11px] font-semibold text-[#77777F]">
                      Compressée : {photoStats.beforeKb} Ko → {photoStats.afterKb} Ko
                    </p>
                  )}
                  {photoPreviewUrl && (
                    <img
                      src={photoPreviewUrl}
                      alt="Aperçu produit"
                      className="w-28 h-28 object-cover rounded-xl border border-[#E8E8EC] dark:border-[#383838]"
                    />
                  )}
                </div>

<div>
              <label className="block text-xs font-semibold mb-1">Description *</label>
              <textarea
                rows={3}
                required
                value={prodDescription}
                onChange={(e) => setProdDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              {editingProductId && (
                <button
                  type="button"
                  onClick={resetProductForm}
                  className="px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] text-xs font-semibold"
                >
                  Annuler
                </button>
              )}
              <button
                type="submit"
                disabled={savingProduct}
                className="px-4 py-2 mm-btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                {savingProduct ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>{editingProductId ? 'Enregistrer' : 'Publier le produit'}</span>
              </button>
            </div>
          </form>

          <div className="lg:col-span-2 mm-card divide-y divide-[#E8E8EC] dark:divide-[#383838]">
            {products.length === 0 ? (
              <div className="p-8 text-center text-sm text-gray-500">
                Aucun produit enregistré dans cette boutique.
              </div>
            ) : (
              products.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-[#171717] dark:text-white truncate">
                        {p.name}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F4F4F6] dark:bg-[#151515]">
                        {p.status}
                      </span>
                    </div>
                    <p className="text-xs text-[#E51E3C] text-[#E51E3C] font-bold mt-0.5">
                      {formatAriary(p.promo_price_mga ?? p.price_mga)} • Stock : {p.stock_quantity}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEditProduct(p)}
                    className="px-3 py-1.5 rounded-xl border border-[#E8E8EC] dark:border-[#383838] text-xs font-semibold flex items-center gap-1 shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Modifier</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'commandes' && (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'ALL', label: 'Toutes' },
              { id: 'OPEN', label: 'À traiter' },
              { id: 'CLOSED', label: 'Livrées / Terminées' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSellerOrderFilter(f.id as 'ALL' | 'OPEN' | 'CLOSED')}
                className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  sellerOrderFilter === f.id
                    ? 'bg-[#E51E3C] text-white border-[#E51E3C]'
                    : 'bg-white dark:bg-[#222222] text-[#171717] dark:text-white border-[#E8E8EC] dark:border-[#383838]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {orders.filter((o) => {
            if (sellerOrderFilter === 'CLOSED') return o.status === 'LIVREE' || o.status === 'TERMINEE';
            if (sellerOrderFilter === 'OPEN') return o.status !== 'LIVREE' && o.status !== 'TERMINEE';
            return true;
          }).length === 0 ? (
            <div className="mm-card p-8 text-center text-sm text-gray-500">
              Aucune commande reçue pour cette boutique.
            </div>
          ) : (
            orders.map((ord) => (
              <div
                key={ord.id}
                className="mm-card p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="text-sm font-extrabold text-[#171717] dark:text-white">
                    {ord.order_code} • {ord.delivery_quartier}
                  </p>
                  <p className="text-xs text-gray-500">
                    Total : {formatAriary(ord.grand_total_mga)} • Acompte :{' '}
                    {formatAriary(ord.deposit_paid_mga)} • Reste :{' '}
                    {formatAriary(ord.remaining_balance_mga)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[#FFF0F2] text-[#E51E3C] dark:bg-[#E51E3C]/20 dark:text-white">
                    {ord.status}
                  </span>
                  <select
                    value={ord.status}
                    onChange={(e) => void handleSellerOrderStatus(ord.id, e.target.value)}
                    aria-label="Changer le statut de commande"
                    className="px-3 py-1.5 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs font-semibold"
                  >
                    <option value={ord.status}>{ord.status}</option>
                    <option value="EN_PREPARATION">En préparation</option>
                    <option value="EXPEDIEE">Expédiée</option>
                    <option value="LIVREE">Livrée</option>
                  </select>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'boutique' && (
        <form onSubmit={handleUpdateShop} className="mm-card p-5 max-w-2xl space-y-4">
          <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
            Paramètres de la boutique
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Nom de la boutique *</label>
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Téléphone</label>
              <input
                type="tel"
                value={shopPhone}
                onChange={(e) => setShopPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quartier à Mahajanga</label>
              <input
                type="text"
                value={shopQuartier}
                onChange={(e) => setShopQuartier(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Adresse</label>
              <input
                type="text"
                value={shopAddress}
                onChange={(e) => setShopAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Description</label>
              <textarea
                rows={3}
                value={shopDesc}
                onChange={(e) => setShopDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingShop}
              className="px-5 py-2 mm-btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              {savingShop && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Enregistrer la boutique</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
