import React, { useEffect, useState } from 'react';
import {
  Scale,
  Heart,
  Megaphone,
  Wrench,
  ShoppingCart,
  Trash2,
  MapPin,
  Phone,
  Plus,
  Loader2,
} from 'lucide-react';
import { supabase } from '../services/supabase';
import { formatAriary } from './ProductCard';

export interface ComparableProduct {
  id: string;
  name: string;
  price_mga: number;
  promo_price_mga?: number | null;
  stock_quantity: number;
  image_url?: string | null;
  shop_name: string;
  rating_avg?: number;
  condition?: string;
}

interface ClassifiedAdRow {
  id: string;
  title: string;
  description: string;
  price_mga: number | null;
  quartier: string | null;
  contact_phone: string | null;
  created_at: string;
}

interface ServiceOfferRow {
  id: string;
  title: string;
  description: string;
  starting_price_mga: number | null;
  quartier: string | null;
  contact_phone: string | null;
  created_at: string;
}

export interface MarketplaceExtrasSectionProps {
  mode: 'petites-annonces' | 'services' | 'comparateur' | 'favoris';
  allProducts: ComparableProduct[];
  favoriteIds: Set<string>;
  compareIds: Set<string>;
  onAddToCart: (productId: string) => Promise<void>;
  onToggleFavorite: (productId: string) => Promise<void>;
  onToggleCompare: (productId: string) => void;
  onClearCompare: () => void;
}

export const MarketplaceExtrasSection: React.FC<MarketplaceExtrasSectionProps> = ({
  mode,
  allProducts,
  favoriteIds,
  compareIds,
  onAddToCart,
  onToggleFavorite,
  onToggleCompare,
  onClearCompare,
}) => {
  const [userId, setUserId] = useState<string | null>(null);
  const [ads, setAds] = useState<ClassifiedAdRow[]>([]);
  const [services, setServices] = useState<ServiceOfferRow[]>([]);
  const [loadingExtras, setLoadingExtras] = useState(false);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [quartier, setQuartier] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadExtras = async () => {
      setLoadingExtras(true);
      const { data: uRes } = await supabase.auth.getUser();
      if (mounted) setUserId(uRes.user?.id || null);

      if (mode === 'petites-annonces') {
        const { data } = await supabase
          .from('classified_ads')
          .select('id, title, description, price_mga, quartier, contact_phone, created_at')
          .order('created_at', { ascending: false });
        if (mounted && data) setAds(data as ClassifiedAdRow[]);
      } else if (mode === 'services') {
        const { data } = await supabase
          .from('service_offers')
          .select('id, title, description, starting_price_mga, quartier, contact_phone, created_at')
          .order('created_at', { ascending: false });
        if (mounted && data) setServices(data as ServiceOfferRow[]);
      }

      if (mounted) setLoadingExtras(false);
    };

    void loadExtras();
    return () => {
      mounted = false;
    };
  }, [mode]);

  const handlePublishExtra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || submitting) {
      setFeedback({
        type: 'error',
        text: 'Connectez-vous à votre compte pour publier une annonce ou un service.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const parsedPrice = priceInput.trim() ? Number(priceInput) : null;

      if (mode === 'petites-annonces') {
        const { data, error } = await supabase
          .from('classified_ads')
          .insert({
            author_id: userId,
            title: title.trim(),
            description: description.trim(),
            price_mga: parsedPrice,
            quartier: quartier.trim() || 'Mahajanga',
            contact_phone: phone.trim() || null,
          })
          .select('id, title, description, price_mga, quartier, contact_phone, created_at')
          .single();

        if (error) throw error;
        setAds((prev) => [data as ClassifiedAdRow, ...prev]);
      } else if (mode === 'services') {
        const { data, error } = await supabase
          .from('service_offers')
          .insert({
            provider_id: userId,
            title: title.trim(),
            description: description.trim(),
            starting_price_mga: parsedPrice,
            quartier: quartier.trim() || 'Mahajanga',
            contact_phone: phone.trim() || null,
          })
          .select('id, title, description, starting_price_mga, quartier, contact_phone, created_at')
          .single();

        if (error) throw error;
        setServices((prev) => [data as ServiceOfferRow, ...prev]);
      }

      setTitle('');
      setDescription('');
      setPriceInput('');
      setQuartier('');
      setPhone('');
      setShowCreateForm(false);
      setFeedback({ type: 'success', text: 'Publication enregistrée avec succès.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la publication.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (mode === 'comparateur') {
    const comparedItems = allProducts.filter((p) => compareIds.has(p.id));

    return (
      <section className="max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#E51E3C] text-[#E51E3C]" />
            <span>Comparateur de produits ({comparedItems.length})</span>
          </h1>
          {comparedItems.length > 0 && (
            <button
              type="button"
              onClick={onClearCompare}
              className="px-3.5 py-1.5 rounded-xl border border-[#E8E8EC] dark:border-[#383838] text-xs font-bold hover:bg-[#FFF0F2] dark:hover:bg-[#151515]"
            >
              Vider la comparaison
            </button>
          )}
        </div>

        {comparedItems.length === 0 ? (
          <div className="mm-card p-10 text-center text-sm text-[#77777F] dark:text-zinc-400">
            Sélectionnez des produits avec l’icône balance pour les comparer côte à côte.
          </div>
        ) : (
          <div className="overflow-x-auto mm-card">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515]/60">
                  <th className="p-3.5 font-bold">Critère</th>
                  {comparedItems.map((item) => (
                    <th key={item.id} className="p-3.5 font-bold min-w-[180px]">
                      {item.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E8EC] dark:divide-[#383838]">
                <tr>
                  <td className="p-3.5 font-semibold text-gray-500">Prix</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="p-3.5 font-extrabold text-[#E51E3C] text-[#E51E3C]">
                      {formatAriary(item.promo_price_mga ?? item.price_mga)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-gray-500">Boutique</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="p-3.5">
                      {item.shop_name}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-gray-500">Disponibilité</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="p-3.5">
                      {item.stock_quantity > 0 ? `${item.stock_quantity} en stock` : 'Rupture'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-gray-500">Actions</td>
                  {comparedItems.map((item) => (
                    <td key={item.id} className="p-3.5 space-y-2">
                      <button
                        type="button"
                        disabled={item.stock_quantity <= 0}
                        onClick={() => void onAddToCart(item.id)}
                        className="w-full py-2 px-3 mm-btn-primary text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Ajouter au panier</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleCompare(item.id)}
                        className="w-full py-1.5 px-3 rounded-xl border border-[#E8E8EC] dark:border-[#383838] text-xs font-semibold flex items-center justify-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Retirer</span>
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  }

  if (mode === 'favoris') {
    const favoriteProducts = allProducts.filter((p) => favoriteIds.has(p.id));

    return (
      <section className="max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-5">
        <h1 className="text-xl font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
          <Heart className="w-5 h-5 text-[#E51E3C] fill-current" />
          <span>Mes favoris ({favoriteProducts.length})</span>
        </h1>

        {favoriteProducts.length === 0 ? (
          <div className="mm-card p-10 text-center text-sm text-[#77777F] dark:text-zinc-400">
            Vous n’avez pas encore ajouté de produit aux favoris.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {favoriteProducts.map((item) => (
              <div key={item.id} className="mm-card p-4 flex flex-col justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 rounded-xl bg-[#F4F4F6] dark:bg-[#151515] overflow-hidden shrink-0">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-[#171717] dark:text-white truncate">
                      {item.name}
                    </h2>
                    <p className="text-xs text-[#77777F] dark:text-zinc-400">{item.shop_name}</p>
                    <p className="text-sm font-extrabold text-[#E51E3C] text-[#E51E3C] mt-1">
                      {formatAriary(item.promo_price_mga ?? item.price_mga)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={item.stock_quantity <= 0}
                    onClick={() => void onAddToCart(item.id)}
                    className="flex-1 py-2 px-3 mm-btn-primary text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    <span>Ajouter au panier</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onToggleFavorite(item.id)}
                    aria-label="Retirer des favoris"
                    className="p-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  const isAds = mode === 'petites-annonces';
  const entries = isAds
    ? ads.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        price: a.price_mga,
        quartier: a.quartier,
        phone: a.contact_phone,
      }))
    : services.map((s) => ({
        id: s.id,
        title: s.title,
        description: s.description,
        price: s.starting_price_mga,
        quartier: s.quartier,
        phone: s.contact_phone,
      }));

  return (
    <section className="max-w-6xl mx-auto px-3 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
          {isAds ? (
            <Megaphone className="w-5 h-5 text-[#E51E3C]" />
          ) : (
            <Wrench className="w-5 h-5 text-[#E51E3C] text-[#E51E3C]" />
          )}
          <span>{isAds ? 'Petites annonces à Mahajanga' : 'Services locaux à Mahajanga'}</span>
        </h1>

        <button
          type="button"
          onClick={() => setShowCreateForm((prev) => !prev)}
          className="px-4 py-2 mm-btn-primary text-xs sm:text-sm flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
        </button>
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

      {showCreateForm && (
        <form onSubmit={handlePublishExtra} className="mm-card p-5 space-y-4">
          <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
            {isAds ? 'Nouvelle petite annonce' : 'Nouvelle offre de service'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Titre *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {isAds ? 'Prix indicatif (Ar)' : 'Tarif de départ (Ar)'}
              </label>
              <input
                type="number"
                min={0}
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quartier</label>
              <input
                type="text"
                value={quartier}
                onChange={(e) => setQuartier(e.target.value)}
                placeholder="Ex: Centre-ville, Mahavoky..."
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Téléphone de contact</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="032 / 034 / 033..."
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Description *</label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] text-xs font-semibold"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 mm-btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Publier</span>
            </button>
          </div>
        </form>
      )}

      {loadingExtras ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#E51E3C]" />
          <span>Chargement...</span>
        </div>
      ) : entries.length === 0 ? (
        <div className="mm-card p-10 text-center text-sm text-[#77777F] dark:text-zinc-400">
          {isAds
            ? 'Aucune petite annonce disponible pour le moment.'
            : 'Aucun service enregistré pour le moment.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {entries.map((entry) => (
            <div key={entry.id} className="mm-card p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
                  {entry.title}
                </h2>
                {typeof entry.price === 'number' && entry.price > 0 && (
                  <span className="text-sm font-extrabold text-[#E51E3C] text-[#E51E3C] shrink-0">
                    {formatAriary(entry.price)}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#77777F] dark:text-zinc-300 whitespace-pre-line">
                {entry.description}
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#E8E8EC] dark:border-[#383838] text-xs text-[#77777F] dark:text-zinc-400">
                {entry.quartier && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#E51E3C]" />
                    {entry.quartier}
                  </span>
                )}
                {entry.phone && (
                  <span className="flex items-center gap-1 font-semibold text-[#171717] dark:text-zinc-200">
                    <Phone className="w-3.5 h-3.5 text-[#E51E3C]" />
                    {entry.phone}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
