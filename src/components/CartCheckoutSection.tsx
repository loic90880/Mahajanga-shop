import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingCart,
  Trash2,
  MapPin,
  Phone,
  Smartphone,
  Upload,
  CheckCircle2,
  Loader2,
  Receipt,
} from 'lucide-react';
import { supabase } from '../services/supabase';
import { formatAriary } from './ProductCard';

export interface CartEntry {
  id: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  product_name: string;
  shop_id: string;
  shop_name: string;
  unit_price_mga: number;
  stock_quantity: number;
  image_url: string | null;
  variant_label: string | null;
}

interface DeliveryZoneRow {
  id: string;
  name: string;
  city: string;
  delivery_fee_mga: number;
}

interface PlatformSettingsRow {
  orange_money_recipient: string;
  ussd_admin_1: string;
  ussd_admin_2: string;
  ussd_template: string;
  deposit_rate_percent: number;
  payment_instructions: string;
}

interface CreatedOrderInfo {
  id: string;
  order_code: string;
  shop_id: string;
  products_total_mga: number;
  delivery_fee_mga: number;
  grand_total_mga: number;
  deposit_required_mga: number;
  remaining_balance_mga: number;
  status: string;
}

export interface CartCheckoutSectionProps {
  items: CartEntry[];
  loadingCart: boolean;
  onUpdateQuantity: (itemId: string, newQty: number) => Promise<void>;
  onRemoveItem: (itemId: string) => Promise<void>;
  onOrderCreatedRefresh: () => Promise<void>;
}

async function compressProofImage(file: File, maxDim = 1280, quality = 0.8): Promise<{ blob: Blob; mimeType: string; ext: string }> {
  if (!file.type.startsWith('image/')) {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
    return { blob: file, mimeType: file.type || 'application/octet-stream', ext };
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Lecture de la capture impossible.'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Chargement de la capture impossible.'));
    el.src = dataUrl;
  });
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { blob: file, mimeType: file.type, ext: 'jpg' };
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Compression de la capture échouée.'))),
      'image/jpeg',
      quality
    );
  });
  return { blob, mimeType: 'image/jpeg', ext: 'jpg' };
}

export const CartCheckoutSection: React.FC<CartCheckoutSectionProps> = ({
  items,
  loadingCart,
  onUpdateQuantity,
  onRemoveItem,
  onOrderCreatedRefresh,
}) => {
  const [zones, setZones] = useState<DeliveryZoneRow[]>([]);
  const [settings, setSettings] = useState<PlatformSettingsRow | null>(null);

  const [selectedShopId, setSelectedShopId] = useState<string>('');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('');
  const [quartier, setQuartier] = useState('');
  const [address, setAddress] = useState('');
  const [clientPhone, setClientPhone] = useState('');

  const [creatingOrder, setCreatingOrder] = useState(false);
  const [activeOrder, setActiveOrder] = useState<CreatedOrderInfo | null>(null);

  // Formulaire de soumission d'acompte Orange Money
  const [senderPhone, setSenderPhone] = useState('');
  const [amountSent, setAmountSent] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [sentAt, setSentAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [copiedUssd, setCopiedUssd] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadMeta = async () => {
      const [zoneRes, setRes, userRes] = await Promise.all([
        supabase
          .from('delivery_zones')
          .select('id, name, city, delivery_fee_mga')
          .eq('is_active', true)
          .order('name'),
        supabase
          .from('platform_settings')
          .select(
            'orange_money_recipient, ussd_admin_1, ussd_admin_2, ussd_template, deposit_rate_percent, payment_instructions'
          )
          .eq('id', 1)
          .maybeSingle(),
        supabase.auth.getUser(),
      ]);

      if (!mounted) return;
      if (zoneRes.data && zoneRes.data.length > 0) {
        setZones(zoneRes.data as DeliveryZoneRow[]);
        setSelectedZoneId(zoneRes.data[0].id);
      }
      if (setRes.data) {
        setSettings(setRes.data as PlatformSettingsRow);
      }
      if (userRes.data.user) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('phone, quartier, address')
          .eq('id', userRes.data.user.id)
          .maybeSingle();
        if (prof && mounted) {
          if (prof.phone) {
            setClientPhone((prev) => prev || prof.phone);
            setSenderPhone((prev) => prev || prof.phone);
          }
          if (prof.quartier) setQuartier((prev) => prev || prof.quartier);
          if (prof.address) setAddress((prev) => prev || prof.address);
        }
      }
    };

    void loadMeta();
    return () => {
      mounted = false;
    };
  }, []);

  const shopGroups = useMemo(() => {
    const map = new Map<string, { shop_id: string; shop_name: string; items: CartEntry[] }>();
    for (const item of items) {
      const existing = map.get(item.shop_id);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.shop_id, {
          shop_id: item.shop_id,
          shop_name: item.shop_name,
          items: [item],
        });
      }
    }
    return Array.from(map.values());
  }, [items]);

  useEffect(() => {
    if (shopGroups.length > 0 && !shopGroups.some((g) => g.shop_id === selectedShopId)) {
      setSelectedShopId(shopGroups[0].shop_id);
    }
  }, [shopGroups, selectedShopId]);

  const currentShopItems = useMemo(
    () => items.filter((i) => i.shop_id === selectedShopId),
    [items, selectedShopId]
  );

  const productsTotal = useMemo(
    () => currentShopItems.reduce((acc, i) => acc + i.unit_price_mga * i.quantity, 0),
    [currentShopItems]
  );

  const deliveryFee = useMemo(() => {
    const z = zones.find((item) => item.id === selectedZoneId);
    return z ? Number(z.delivery_fee_mga || 0) : 0;
  }, [zones, selectedZoneId]);

  const depositRate = settings ? Number(settings.deposit_rate_percent || 10) : 10;
  const depositRequired = Math.floor((productsTotal * depositRate) / 100);
  const grandTotal = productsTotal + deliveryFee;
  const remainingBalance = Math.max(grandTotal - depositRequired, 0);

  const computedUssd = useMemo(() => {
    if (!settings) return '#144#';
    return settings.ussd_template
      .replace('{NUMERO_ADMIN_1}', settings.ussd_admin_1 || '')
      .replace('{NUMERO_ADMIN_2}', settings.ussd_admin_2 || '');
  }, [settings]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingOrder || !selectedShopId) return;
    setCreatingOrder(true);
    setFeedback(null);

    try {
      const { data, error } = await supabase.rpc('create_order_from_cart', {
        p_shop_id: selectedShopId,
        p_delivery_zone_id: selectedZoneId || null,
        p_delivery_address: address.trim(),
        p_delivery_quartier: quartier.trim(),
        p_client_phone: clientPhone.trim(),
      });

      if (error) throw error;
      const created = data as CreatedOrderInfo;
      setActiveOrder(created);
      setAmountSent(String(created.deposit_required_mga));
      setFeedback({
        type: 'success',
        text: `Commande ${created.order_code} créée. Effectuez votre acompte Orange Money puis soumettez votre preuve.`,
      });
      await onOrderCreatedRefresh();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible de créer la commande.',
      });
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingPayment || !activeOrder) return;
    setSubmittingPayment(true);
    setFeedback(null);

    try {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) throw new Error('Session utilisateur introuvable.');

      const parsedAmount = Number(amountSent);
      if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
        throw new Error('Montant envoyé invalide.');
      }

      const cleanRef = transactionRef.trim().toUpperCase();
      if (!cleanRef) {
        throw new Error('La référence de transaction Orange Money est obligatoire.');
      }

      if (!proofFile) {
        throw new Error('Veuillez joindre la capture d’écran de confirmation Orange Money.');
      }

      const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      if (!allowedTypes.includes(proofFile.type)) {
        throw new Error('Format de capture accepté : JPG, PNG ou WEBP.');
      }

      if (proofFile.size > 5 * 1024 * 1024) {
        throw new Error('La capture ne doit pas dépasser 5 Mo.');
      }

      // Vérification anti-doublon de référence avant insertion
      const { data: existingRef } = await supabase
        .from('payments')
        .select('id')
        .ilike('transaction_ref', cleanRef)
        .maybeSingle();

      if (existingRef) {
        throw new Error(
          'Cette référence de transaction Orange Money a déjà été utilisée sur une commande.'
        );
      }

      const { data: paymentRow, error: payErr } = await supabase
        .from('payments')
        .insert({
          order_id: activeOrder.id,
          client_id: userId,
          provider: 'ORANGE_MONEY_MG',
          ussd_code_used: computedUssd,
          sender_phone: senderPhone.trim(),
          amount_sent_mga: parsedAmount,
          transaction_ref: cleanRef,
          sent_at: new Date(sentAt).toISOString(),
          status: 'EN_ATTENTE_DE_VERIFICATION',
        })
        .select()
        .single();

      if (payErr) throw payErr;

      const compressed = await compressProofImage(proofFile);
      const storagePath = `${userId}/${activeOrder.id}/${paymentRow.id}.${compressed.ext}`;
      const { error: upErr } = await supabase.storage
        .from('payment-proofs')
        .upload(storagePath, compressed.blob, {
          contentType: compressed.mimeType,
          upsert: false,
        });

      if (upErr) throw upErr;

      const { error: proofErr } = await supabase.from('payment_proofs').insert({
        payment_id: paymentRow.id,
        order_id: activeOrder.id,
        uploaded_by: userId,
        storage_path: storagePath,
        mime_type: compressed.mimeType,
        file_size_bytes: compressed.blob.size,
      });

      if (proofErr) throw proofErr;

      await supabase
        .from('orders')
        .update({ status: 'PREUVE_ENVOYEE', updated_at: new Date().toISOString() })
        .eq('id', activeOrder.id);

      setActiveOrder({ ...activeOrder, status: 'PREUVE_ENVOYEE' });
      setFeedback({
        type: 'success',
        text: 'Preuve de paiement transmise. Un administrateur va vérifier votre acompte Orange Money.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la soumission du paiement.',
      });
    } finally {
      setSubmittingPayment(false);
    }
  };

  if (loadingCart) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-16 flex items-center justify-center gap-2 text-[#77777F] dark:text-zinc-300">
        <Loader2 className="w-5 h-5 animate-spin text-[#E51E3C]" />
        <span>Chargement de votre panier...</span>
      </div>
    );
  }

  return (
    <section className="max-w-6xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      <div className="flex items-center gap-2">
        <ShoppingCart className="w-6 h-6 text-[#E51E3C]" />
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#171717] dark:text-white">
          Panier & commande — Mahajanga Market
        </h1>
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

      {/* Bloc paiement d'acompte Orange Money après création de commande */}
      {activeOrder && (
        <div className="mm-card p-5 sm:p-6 border border-[#E51E3C] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-[#E51E3C]" />
              <h2 className="text-lg font-extrabold text-[#171717] dark:text-white">
                Acompte Orange Money — Commande {activeOrder.order_code}
              </h2>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#FFF0F2] text-[#E51E3C] dark:bg-[#E51E3C]/20 dark:text-white">
              {activeOrder.status}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F4F4F6] dark:bg-[#151515]/80 p-4 rounded-xl text-sm">
            <div>
              <span className="block text-xs text-[#77777F] dark:text-zinc-400">
                Acompte requis ({depositRate} % produits)
              </span>
              <span className="font-extrabold text-[#E51E3C] font-extrabold text-base">
                {formatAriary(activeOrder.deposit_required_mga)}
              </span>
            </div>
            <div>
              <span className="block text-xs text-[#77777F] dark:text-zinc-400">
                Reste à payer à la livraison
              </span>
              <span className="font-bold text-[#171717] dark:text-white">
                {formatAriary(activeOrder.remaining_balance_mga)}
              </span>
            </div>
            <div>
              <span className="block text-xs text-[#77777F] dark:text-zinc-400">
                Destinataire / Code USSD
              </span>
              <span className="font-bold text-[#E51E3C]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span>{settings?.orange_money_recipient || '032...'} • {computedUssd}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const val = computedUssd || settings?.orange_money_recipient || '';
                      if (val && navigator.clipboard?.writeText) {
                        void navigator.clipboard.writeText(val);
                      }
                      setCopiedUssd(true);
                      setTimeout(() => setCopiedUssd(false), 2000);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#222222] border border-[#E8E8EC] dark:border-[#383838] text-[11px] font-bold text-[#E51E3C]"
                  >
                    {copiedUssd ? 'Code copié' : 'Copier le code'}
                  </button>
                </div>
              </span>
            </div>
          </div>

          {settings?.payment_instructions && (
            <p className="text-xs text-[#77777F] dark:text-zinc-300 bg-[#FFF0F2] dark:bg-[#222222] p-3 rounded-xl">
              {settings.payment_instructions}
            </p>
          )}

          {activeOrder.status !== 'PREUVE_ENVOYEE' ? (
            <form onSubmit={handleSubmitPayment} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Numéro Orange Money émetteur *
                  </label>
                  <input
                    type="tel"
                    required
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                    placeholder="032 XX XXX XX"
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Montant envoyé (Ar) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={amountSent}
                    onChange={(e) => setAmountSent(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Référence de transaction Orange Money *
                  </label>
                  <input
                    type="text"
                    required
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="Ex: MP261210.1920.A12345"
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Date et heure d’envoi *</label>
                  <input
                    type="datetime-local"
                    required
                    value={sentAt}
                    onChange={(e) => setSentAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">
                    Capture d’écran de confirmation (JPG, PNG, WEBP • max 5 Mo) *
                  </label>
                  <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-[#E8E8EC] dark:border-[#383838] cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-800/60 text-xs font-semibold">
                    <Upload className="w-4 h-4 text-[#E51E3C]" />
                    <span>{proofFile ? proofFile.name : 'Choisir la capture d’écran'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingPayment}
                className="w-full sm:w-auto px-6 py-2.5 mm-btn-promo text-sm flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {submittingPayment && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Soumettre la preuve d’acompte</span>
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2 text-sm font-semibold text-[#E51E3C]">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>
                Preuve enregistrée. Consultez l’onglet « Mes commandes » pour suivre la validation.
              </span>
            </div>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <div className="mm-card p-10 text-center space-y-2">
          <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
            Votre panier est vide.
          </p>
          <p className="text-xs text-[#77777F] dark:text-zinc-400">
            Ajoutez des produits depuis le catalogue pour passer commande.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Liste des articles par boutique */}
          <div className="lg:col-span-2 space-y-4">
            {shopGroups.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {shopGroups.map((g) => (
                  <button
                    key={g.shop_id}
                    type="button"
                    onClick={() => setSelectedShopId(g.shop_id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap ${
                      selectedShopId === g.shop_id
                        ? 'bg-[#E51E3C] text-white'
                        : 'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700'
                    }`}
                  >
                    {g.shop_name} ({g.items.length})
                  </button>
                ))}
              </div>
            )}

            <div className="mm-card divide-y divide-[#E8E8EC] dark:divide-[#383838]">
              {currentShopItems.map((entry) => (
                <div key={entry.id} className="p-4 flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-xl bg-[#F4F4F6] dark:bg-[#151515] overflow-hidden shrink-0">
                    {entry.image_url ? (
                      <img
                        src={entry.image_url}
                        alt={entry.product_name}
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                  </div>

                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-bold text-[#171717] dark:text-white truncate">
                      {entry.product_name}
                    </h3>
                    <p className="text-xs text-[#77777F] dark:text-zinc-400">
                      {entry.shop_name}
                      {entry.variant_label ? ` • ${entry.variant_label}` : ''}
                    </p>
                    <p className="text-sm font-extrabold text-[#E51E3C] mt-1">
                      {formatAriary(entry.unit_price_mga * entry.quantity)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onUpdateQuantity(entry.id, entry.quantity - 1)}
                      className="w-7 h-7 rounded-lg border border-[#E8E8EC] dark:border-[#383838] text-xs font-bold"
                    >
                      -
                    </button>
                    <span className="w-6 text-center text-xs font-bold">{entry.quantity}</span>
                    <button
                      type="button"
                      onClick={() => void onUpdateQuantity(entry.id, entry.quantity + 1)}
                      disabled={entry.quantity >= entry.stock_quantity}
                      className="w-7 h-7 rounded-lg border border-[#E8E8EC] dark:border-[#383838] text-xs font-bold disabled:opacity-40"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => void onRemoveItem(entry.id)}
                      aria-label="Supprimer l'article"
                      className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg ml-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Récapitulatif livraison & acompte */}
          <form onSubmit={handleCreateOrder} className="mm-card p-5 space-y-4 h-fit">
            <h2 className="text-base font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#E51E3C]" />
              <span>Livraison & acompte</span>
            </h2>

            <div>
              <label className="block text-xs font-semibold mb-1">Zone à Mahajanga *</label>
              <select
                value={selectedZoneId}
                onChange={(e) => setSelectedZoneId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              >
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} ({formatAriary(z.delivery_fee_mga)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#E51E3C]" />
                <span>Quartier *</span>
              </label>
              <input
                type="text"
                required
                value={quartier}
                onChange={(e) => setQuartier(e.target.value)}
                placeholder="Ex: Mahavoky, Centre-ville..."
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Adresse exacte *</label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rue, lot ou repère"
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-[#E51E3C]" />
                <span>Téléphone client *</span>
              </label>
              <input
                type="tel"
                required
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="032 / 034 / 033..."
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>

            <div className="pt-3 border-t border-[#E8E8EC] dark:border-[#383838] space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#77777F] dark:text-zinc-400">Sous-total produits</span>
                <span className="font-semibold">{formatAriary(productsTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#77777F] dark:text-zinc-400">Frais de livraison</span>
                <span className="font-semibold">{formatAriary(deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-sm font-extrabold text-[#171717] dark:text-white pt-1 border-t border-[#E8E8EC] dark:border-[#383838]">
                <span>Total général</span>
                <span>{formatAriary(grandTotal)}</span>
              </div>
              <div className="flex justify-between text-sm font-extrabold text-[#E51E3C] font-extrabold">
                <span>Acompte à payer ({depositRate} % produits)</span>
                <span>{formatAriary(depositRequired)}</span>
              </div>
              <div className="flex justify-between text-[#E51E3C] font-semibold">
                <span>Reste à payer à la livraison</span>
                <span>{formatAriary(remainingBalance)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingOrder || currentShopItems.length === 0}
              className="w-full py-2.5 px-4 mm-btn-primary text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {creatingOrder && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Valider la commande</span>
            </button>
          </form>
        </div>
      )}
    </section>
  );
};
