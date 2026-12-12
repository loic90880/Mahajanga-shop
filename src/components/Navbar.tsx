import React, { useState, useMemo } from 'react';
import {
  Store,
  Search,
  ShoppingCart,
  Bell,
  Heart,
  Scale,
  User,
  Menu,
  X,
  Sun,
  Moon,
  Tag,
  Grid,
  Megaphone,
  Wrench,
  Package,
  Home,
  Smartphone,
  Laptop,
  Shirt,
  Sparkles,
  Tv,
  Building2,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react';

export type NavSection =
  | 'accueil'
  | 'boutiques'
  | 'categories'
  | 'promotions'
  | 'petites-annonces'
  | 'services'
  | 'comparateur'
  | 'favoris'
  | 'panier'
  | 'mes-commandes'
  | 'notifications'
  | 'mon-compte'
  | 'espace-vendeur'
  | 'administration';

export interface NavbarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchSuggestions?: string[];
  onSelectSuggestion?: (suggestion: string) => void;
  cartCount: number;
  unreadNotificationsCount: number;
  favoritesCount: number;
  compareCount: number;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  currentUserLabel?: string | null;
  canAccessSeller?: boolean;
  canAccessAdmin?: boolean;
  onQuickTopicSelect?: (topicLabel: string, targetSection?: NavSection) => void;
}

interface HorizontalTopic {
  id: string;
  label: string;
  section: NavSection;
  searchTerm?: string;
}

const HORIZONTAL_TOPICS: HorizontalTopic[] = [
  { id: 'accueil', label: 'Accueil', section: 'accueil', searchTerm: '' },
  { id: 'dernieres-annonces', label: 'Dernières annonces', section: 'petites-annonces' },
  { id: 'telephones', label: 'Téléphones et accessoires', section: 'categories', searchTerm: 'Téléphone' },
  { id: 'informatique', label: 'Informatique', section: 'categories', searchTerm: 'Informatique' },
  { id: 'mode', label: 'Mode', section: 'categories', searchTerm: 'Mode' },
  { id: 'beaute', label: 'Beauté', section: 'categories', searchTerm: 'Beauté' },
  { id: 'electromenager', label: 'Électroménager', section: 'categories', searchTerm: 'Électroménager' },
  { id: 'immobilier', label: 'Immobilier', section: 'petites-annonces', searchTerm: 'Immobilier' },
  { id: 'services', label: 'Services', section: 'services' },
];

const DRAWER_LINKS: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}[] = [
  { id: 'accueil', label: 'Accueil', icon: Home },
  { id: 'boutiques', label: 'Boutiques', icon: Store },
  { id: 'categories', label: 'Catégories', icon: Grid },
  { id: 'promotions', label: 'Promotions', icon: Tag },
  { id: 'petites-annonces', label: 'Petites annonces', icon: Megaphone },
  { id: 'services', label: 'Services', icon: Wrench },
  { id: 'comparateur', label: 'Comparateur', icon: Scale },
  { id: 'favoris', label: 'Favoris', icon: Heart },
  { id: 'mes-commandes', label: 'Mes commandes', icon: Package },
];

function getTopicIcon(id: string): React.ComponentType<{ className?: string }> {
  switch (id) {
    case 'dernieres-annonces':
      return Megaphone;
    case 'telephones':
      return Smartphone;
    case 'informatique':
      return Laptop;
    case 'mode':
      return Shirt;
    case 'beaute':
      return Sparkles;
    case 'electromenager':
      return Tv;
    case 'immobilier':
      return Building2;
    case 'services':
      return Wrench;
    default:
      return Home;
  }
}

export const Navbar: React.FC<NavbarProps> = ({
  activeSection,
  onSelectSection,
  searchQuery,
  onSearchChange,
  searchSuggestions = [],
  onSelectSuggestion,
  cartCount,
  unreadNotificationsCount,
  favoritesCount,
  compareCount,
  isDarkMode,
  onToggleDarkMode,
  currentUserLabel,
  canAccessSeller = false,
  canAccessAdmin = false,
  onQuickTopicSelect,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeTopicId, setActiveTopicId] = useState<string>('accueil');

  const filteredSuggestions = useMemo(() => {
    const clean = searchQuery.trim().toLowerCase();
    if (!clean) return searchSuggestions.slice(0, 6);
    return searchSuggestions
      .filter((item) => item.toLowerCase().includes(clean))
      .slice(0, 6);
  }, [searchQuery, searchSuggestions]);

  const handleNavigate = (section: NavSection, topicId = 'accueil') => {
    onSelectSection(section);
    setActiveTopicId(topicId);
    setMobileMenuOpen(false);
    setShowSuggestions(false);
  };

  const handleTopicClick = (topic: HorizontalTopic) => {
    setActiveTopicId(topic.id);
    if (typeof topic.searchTerm === 'string') {
      onSearchChange(topic.searchTerm);
    }
    onQuickTopicSelect?.(topic.label, topic.section);
    onSelectSection(topic.section);
    setShowSuggestions(false);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    setActiveTopicId('accueil');
    onSelectSection('accueil');
  };

  const handlePickSuggestion = (suggestion: string) => {
    onSearchChange(suggestion);
    onSelectSuggestion?.(suggestion);
    setShowSuggestions(false);
    setActiveTopicId('accueil');
    onSelectSection('accueil');
  };

  const bottomAccountSection: NavSection = canAccessAdmin ? 'administration' : 'mon-compte';
  const bottomAccountLabel: string = canAccessAdmin ? 'Admin' : 'Mon compte';

  const isBottomActive = (slot: 'accueil' | 'annonces' | 'promotion' | 'panier' | 'compte') => {
    if (slot === 'accueil') return activeSection === 'accueil' && activeTopicId !== 'dernieres-annonces';
    if (slot === 'annonces') return activeSection === 'petites-annonces' || activeTopicId === 'dernieres-annonces';
    if (slot === 'promotion') return activeSection === 'promotions';
    if (slot === 'panier') return activeSection === 'panier';
    return activeSection === 'mon-compte' || activeSection === 'administration' || activeSection === 'espace-vendeur';
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white dark:bg-[#222222] border-b border-[#E8E8EC] dark:border-[#383838]">
        {/* Ligne 1 : Logo carré contour rouge, Hamburger, Recherche, Mode sombre, Notifications, Panier, Profil */}
        <div className="max-w-xl mx-auto px-3 h-14 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              className="w-10 h-10 rounded-xl bg-white dark:bg-[#222222] border border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-white flex items-center justify-center shrink-0 active:scale-95 transition"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('accueil', 'accueil')}
              className="flex items-center gap-2 text-left min-w-0 active:scale-95 transition"
            >
              <span className="w-10 h-10 rounded-xl bg-white dark:bg-[#222222] border-2 border-[#E51E3C] text-[#E51E3C] flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" />
              </span>
              <span className="text-xs font-extrabold tracking-tight text-[#171717] dark:text-white truncate">
                MAHAJANGA <span className="text-[#E51E3C]">MARKET</span>
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((prev) => !prev);
                setShowSuggestions(false);
              }}
              aria-label="Rechercher"
              className={`w-9 h-9 rounded-full border flex items-center justify-center transition active:scale-95 ${
                searchOpen || searchQuery.trim().length > 0
                  ? 'bg-[#FFF0F2] dark:bg-[#E51E3C]/20 border-[#E51E3C] text-[#E51E3C]'
                  : 'bg-white dark:bg-[#222222] border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-white'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={isDarkMode ? 'Passer en mode clair' : 'Passer en mode sombre'}
              className="w-9 h-9 rounded-full bg-white dark:bg-[#222222] border border-[#E8E8EC] dark:border-[#383838] text-[#171717] dark:text-white flex items-center justify-center active:scale-95 transition"
            >
              {isDarkMode ? <Sun className="w-4 h-4 text-[#FF8A24]" /> : <Moon className="w-4 h-4" />}
            </button>

            

            

            
          </div>
        </div>

        {/* Barre de recherche dépliable ou active */}
        {(searchOpen || searchQuery.trim().length > 0) && (
          <div className="max-w-xl mx-auto px-3 pb-2.5 relative">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center">
              <Search className="w-4 h-4 text-[#77777F] dark:text-zinc-400 absolute left-3.5 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder="Rechercher à Mahajanga (téléphone, mode, service...)"
                className="w-full pl-9 pr-16 py-2 text-xs rounded-full bg-[#F4F4F6] dark:bg-[#151515] text-[#171717] dark:text-white border border-[#E8E8EC] dark:border-[#383838] focus:outline-none focus:border-[#E51E3C]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    setShowSuggestions(false);
                  }}
                  aria-label="Effacer la recherche"
                  className="text-[11px] font-semibold text-[#77777F] dark:text-zinc-400 mr-2"
                >
                  Effacer
                </button>
              )}
              <button
                type="submit"
                className="px-3 py-1 rounded-full bg-[#E51E3C] text-white text-[11px] font-bold shrink-0"
              >
                OK
              </button>
            </form>

            {showSuggestions && filteredSuggestions.length > 0 && (
              <div className="mt-1.5 rounded-2xl bg-white dark:bg-[#222222] border border-[#E8E8EC] dark:border-[#383838] shadow-lg overflow-hidden z-50">
                {filteredSuggestions.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onMouseDown={() => handlePickSuggestion(item)}
                    className="w-full px-3.5 py-2 text-left text-xs text-[#171717] dark:text-white hover:bg-[#FFF0F2] dark:hover:bg-[#E51E3C]/15 flex items-center justify-between border-b last:border-b-0 border-[#E8E8EC] dark:border-[#383838]"
                  >
                    <span className="truncate">{item}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#E51E3C] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Navigation horizontale défilante */}
        <nav
          aria-label="Rubriques rapides"
          className="max-w-xl mx-auto px-2 flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-[#E8E8EC] dark:border-[#383838]"
        >
          {HORIZONTAL_TOPICS.map((topic) => {
            const isSelected =
              activeTopicId === topic.id ||
              (topic.id === 'dernieres-annonces' && activeSection === 'petites-annonces') ||
              (topic.id === 'services' && activeSection === 'services');
            return (
              <button
                key={topic.id}
                type="button"
                onClick={() => handleTopicClick(topic)}
                className={`relative shrink-0 px-3 py-2.5 text-xs font-semibold whitespace-nowrap transition ${
                  isSelected
                    ? 'text-[#E51E3C] font-bold'
                    : 'text-[#171717] dark:text-zinc-200 hover:text-[#E51E3C]'
                }`}
              >
                <span>{topic.label}</span>
                {isSelected && (
                  <span className="absolute bottom-0 left-2.5 right-2.5 h-[2.5px] rounded-full bg-[#E51E3C]" />
                )}
              </button>
            );
          })}
        </nav>
            
      </header>

      {/* Tiroir menu mobile (MobileDrawer) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="Fermer le tiroir"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/50"
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-white dark:bg-[#222222] border-r border-[#E8E8EC] dark:border-[#383838] flex flex-col overflow-y-auto p-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E8E8EC] dark:border-[#383838]">
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#171717] dark:text-white truncate">
                    MAHAJANGA <span className="text-[#E51E3C]">MARKET</span>
                  </p>
                  <p className="text-[11px] text-[#77777F] dark:text-zinc-400 truncate">
                    {currentUserLabel || 'Visiteur • Mahajanga'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fermer"
                  className="w-8 h-8 rounded-full bg-[#F4F4F6] dark:bg-[#151515] text-[#171717] dark:text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {(canAccessSeller || canAccessAdmin) && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#77777F] dark:text-zinc-400 px-1">
                    Espaces professionnels
                  </p>
                  {canAccessSeller && (
                    <button
                      type="button"
                      onClick={() => handleNavigate('espace-vendeur')}
                      className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition ${
                        activeSection === 'espace-vendeur'
                          ? 'bg-[#E51E3C] text-white'
                          : 'bg-[#FFF0F2] dark:bg-[#E51E3C]/15 text-[#E51E3C]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Store className="w-4 h-4" />
                        <span>Espace Vendeur</span>
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                  {canAccessAdmin && (
                    <button
                      type="button"
                      onClick={() => handleNavigate('administration')}
                      className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition ${
                        activeSection === 'administration'
                          ? 'bg-[#E51E3C] text-white'
                          : 'bg-[#FFF0F2] dark:bg-[#E51E3C]/15 text-[#E51E3C]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4" />
                        <span>Administration</span>
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#77777F] dark:text-zinc-400 px-1">
                  Rubriques
                </p>
                {DRAWER_LINKS.map((item) => {
                  const IconComp = item.icon;
                  const active = activeSection === item.id;
                  const countBadge =
                    item.id === 'panier'
                      ? cartCount
                      : item.id === 'notifications'
                      ? unreadNotificationsCount
                      : item.id === 'favoris'
                      ? favoritesCount
                      : item.id === 'comparateur'
                      ? compareCount
                      : 0;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition ${
                        active
                          ? 'bg-[#E51E3C] text-white font-bold'
                          : 'text-[#171717] dark:text-zinc-100 hover:bg-[#F4F4F6] dark:hover:bg-[#151515]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <IconComp className="w-4 h-4" />
                        <span>{item.label}</span>
                      </span>
                      {countBadge > 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            active
                              ? 'bg-white text-[#E51E3C]'
                              : 'bg-[#E51E3C] text-white'
                          }`}
                        >
                          {countBadge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>


            </div>


          </aside>
        </div>
      )}

      {/* Navigation inférieure fixe : Accueil, Annonces, Promotion, Panier, Administrateur / Mon compte */}
      <nav
        aria-label="Navigation inférieure"
        className="fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-[#222222] border-t border-[#E8E8EC] dark:border-[#383838] mm-bottom-bar"
      >
        <div className="max-w-xl mx-auto px-1.5 pt-1.5 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => handleNavigate('accueil', 'accueil')}
            className={`flex-1 py-1.5 px-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition active:scale-95 ${
              isBottomActive('accueil')
                ? 'bg-[#E51E3C] text-white'
                : 'text-[#77777F] dark:text-zinc-300'
            }`}
          >
            <Home className="w-4 h-4" />
            <span className="truncate max-w-full">Accueil</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('petites-annonces', 'dernieres-annonces')}
            className={`flex-1 py-1.5 px-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition active:scale-95 ${
              isBottomActive('annonces')
                ? 'bg-[#E51E3C] text-white'
                : 'text-[#77777F] dark:text-zinc-300'
            }`}
          >
            <Megaphone className="w-4 h-4" />
            <span className="truncate max-w-full">Annonces</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('promotions', 'promotions')}
            className={`flex-1 py-1.5 px-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition active:scale-95 ${
              isBottomActive('promotion')
                ? 'bg-[#E51E3C] text-white'
                : 'text-[#77777F] dark:text-zinc-300'
            }`}
          >
            <Tag className="w-4 h-4" />
            <span className="truncate max-w-full">Promotion</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('panier', 'panier')}
            className={`relative flex-1 py-1.5 px-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition active:scale-95 ${
              isBottomActive('panier')
                ? 'bg-[#E51E3C] text-white'
                : 'text-[#77777F] dark:text-zinc-300'
            }`}
          >
            <span className="relative inline-flex">
              <ShoppingCart className="w-4 h-4" />
              {cartCount > 0 && (
                <span
                  className={`-top-1.5 -right-2.5 absolute min-w-[14px] h-3.5 px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center ${
                    isBottomActive('panier')
                      ? 'bg-white text-[#E51E3C]'
                      : 'bg-[#E51E3C] text-white'
                  }`}
                >
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </span>
            <span className="truncate max-w-full">Panier</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate(bottomAccountSection, bottomAccountSection)}
            className={`flex-1 py-1.5 px-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition active:scale-95 ${
              isBottomActive('compte')
                ? 'bg-[#E51E3C] text-white'
                : 'text-[#77777F] dark:text-zinc-300'
            }`}
          >
            {canAccessAdmin ? <ShieldCheck className="w-4 h-4" /> : <User className="w-4 h-4" />}
            <span className="truncate max-w-full">{bottomAccountLabel}</span>
          </button>
        </div>
      </nav>
            
    </>
  );
};
