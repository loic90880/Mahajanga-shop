import React, { useState } from 'react';
import {
  Heart,
  ShoppingCart,
  Store,
  BadgeCheck,
  Star,
  Loader2,
} from 'lucide-react';

export interface ProductCardData {
  id: string;
  name: string;
  price_mga: number;
  promo_price_mga?: number | null;
  stock_quantity: number;
  image_url?: string | null;
  shop_name: string;
  shop_is_verified?: boolean;
  rating_avg?: number | null;
  reviews_count?: number | null;
  is_sponsored?: boolean;
}

export interface ProductCardProps {
  product: ProductCardData;
  isFavorite: boolean;
  isCompared?: boolean;
  onSelectProduct: (id: string) => void;
  onAddToCart: (id: string) => Promise<void>;
  onToggleFavorite: (id: string) => Promise<void>;
  onToggleCompare?: (id: string) => void;
}

export function formatAriary(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} Ar`;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isFavorite,
  onSelectProduct,
  onAddToCart,
  onToggleFavorite,
}) => {
  const [addingCart, setAddingCart] = useState(false);
  const [togglingFav, setTogglingFav] = useState(false);

  const hasPromo =
    typeof product.promo_price_mga === 'number' &&
    product.promo_price_mga > 0 &&
    product.promo_price_mga < product.price_mga;

  const displayPrice = hasPromo ? Number(product.promo_price_mga) : Number(product.price_mga);
  const discountPercent = hasPromo
    ? Math.max(1, Math.round(((product.price_mga - Number(product.promo_price_mga)) / product.price_mga) * 100))
    : 0;

  const isOutOfStock = Number(product.stock_quantity || 0) <= 0;

  const handleCartClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (addingCart || isOutOfStock) return;
    setAddingCart(true);
    try {
      await onAddToCart(product.id);
    } finally {
      setAddingCart(false);
    }
  };

  const handleFavClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (togglingFav) return;
    setTogglingFav(true);
    try {
      await onToggleFavorite(product.id);
    } finally {
      setTogglingFav(false);
    }
  };

  return (
    <article
      onClick={() => onSelectProduct(product.id)}
      className="mm-card overflow-hidden flex flex-col justify-between cursor-pointer group"
    >
      <div>
        <div className="relative aspect-square bg-[#F4F4F6] dark:bg-[#151515] overflow-hidden">
          {product.image_url ? (
            <img
              src={product.image_url}
              alt={product.name}
              loading="lazy"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[11px] font-medium text-[#77777F] dark:text-zinc-400 px-2 text-center">
              Aperçu produit
            </div>
          )}

          {/* Badges promotion / sponsorisé */}
          <div className="absolute top-2 left-2 flex flex-col gap-1">
            {hasPromo && (
              <span className="px-2 py-0.5 rounded-full bg-[#E51E3C] text-white text-[10px] font-extrabold shadow-sm">
                -{discountPercent}%
              </span>
            )}
            {product.is_sponsored && (
              <span className="px-2 py-0.5 rounded-full bg-[#FF8A24] text-white text-[10px] font-bold shadow-sm">
                Sponsorisé
              </span>
            )}
          </div>

          {/* Bouton favoris circulaire */}
          <button
            type="button"
            onClick={handleFavClick}
            disabled={togglingFav}
            aria-label={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            className={`absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center border transition active:scale-90 ${
              isFavorite
                ? 'bg-[#E51E3C] border-[#E51E3C] text-white'
                : 'bg-white/95 dark:bg-[#222222]/95 border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-white'
            }`}
          >
            {togglingFav ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
            )}
          </button>

          {isOutOfStock && (
            <div className="absolute inset-x-0 bottom-0 bg-black/70 text-white text-[10px] font-bold py-1 text-center">
              Rupture de stock
            </div>
          )}
        </div>

        <div className="p-2.5 space-y-1.5">
          <h3 className="text-xs font-bold text-[#171717] dark:text-white line-clamp-2 leading-snug min-h-[2rem]">
            {product.name}
          </h3>

          <div className="flex flex-col">
            <span className="text-sm font-extrabold text-[#E51E3C]">
              {formatAriary(displayPrice)}
            </span>
            {hasPromo && (
              <span className="text-[11px] text-[#77777F] dark:text-zinc-400 line-through">
                {formatAriary(product.price_mga)}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-1 text-[11px] text-[#77777F] dark:text-zinc-400">
            <span className="inline-flex items-center gap-1 min-w-0 truncate">
              <Store className="w-3 h-3 text-[#E51E3C] shrink-0" />
              <span className="truncate">{product.shop_name}</span>
              {product.shop_is_verified && (
                <BadgeCheck className="w-3.5 h-3.5 text-[#E51E3C] shrink-0" />
              )}
            </span>

            {typeof product.rating_avg === 'number' && product.rating_avg > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#171717] dark:text-zinc-200 shrink-0">
                <Star className="w-3 h-3 text-[#FF8A24] fill-current" />
                {product.rating_avg.toFixed(1)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Actions : Ajouter au panier + bouton circulaire d'ouverture produit */}
      <div className="px-2.5 pb-2.5 pt-1 flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleCartClick}
          disabled={addingCart || isOutOfStock}
          className="flex-1 py-1.5 px-2.5 rounded-full bg-[#E51E3C] hover:bg-[#C91532] disabled:bg-zinc-300 dark:disabled:bg-zinc-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition active:scale-95"
        >
          {addingCart ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ShoppingCart className="w-3.5 h-3.5" />
          )}
          <span>{isOutOfStock ? 'Indisponible' : 'Panier'}</span>
        </button>


      </div>
    </article>
  );
};
