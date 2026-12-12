import React, { useEffect, useState } from 'react';
import {
  User,
  LogOut,
  Store,
  CheckCircle2,
  Clock,
  XCircle,
  Loader2,
  KeyRound,
  MapPin,
  Phone,
  Mail,
} from 'lucide-react';
import { supabase } from '../services/supabase';

interface ProfileRecord {
  id: string;
  full_name: string | null;
  phone: string | null;
  address: string | null;
  quartier: string | null;
  city: string | null;
  role: string;
  is_suspended?: boolean;
}

interface SellerApplicationRecord {
  id: string;
  shop_name: string;
  main_category: string | null;
  description: string | null;
  business_phone: string | null;
  quartier: string | null;
  address: string | null;
  cin_number: string | null;
  nif_number: string | null;
  stat_number: string | null;
  trade_register: string | null;
  status: string;
  rejection_reason: string | null;
  created_at: string;
}

export const AuthAccountSection: React.FC = () => {
  const [sessionUser, setSessionUser] = useState<{ id: string; email?: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [updatingSecurity, setUpdatingSecurity] = useState(false);
  const [securityNotice, setSecurityNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [profile, setProfile] = useState<ProfileRecord | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [savedAddresses, setSavedAddresses] = useState<Array<{ id: string; label: string; address: string; quartier: string; city: string; isPrimary: boolean }>>([]);
  const [newAddrLabel, setNewAddrLabel] = useState('Maison');
  const [newAddrStreet, setNewAddrStreet] = useState('');
  const [newAddrQuartier, setNewAddrQuartier] = useState('');
  const [newAddrCity, setNewAddrCity] = useState('Mahajanga');
  const [savingProfile, setSavingProfile] = useState(false);

  const [application, setApplication] = useState<SellerApplicationRecord | null>(null);
  const [showSellerForm, setShowSellerForm] = useState(false);
  const [submittingSeller, setSubmittingSeller] = useState(false);

  const [shopName, setShopName] = useState('');
  const [mainCategory, setMainCategory] = useState('');
  const [shopDescription, setShopDescription] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [shopQuartier, setShopQuartier] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [cinNumber, setCinNumber] = useState('');
  const [nifNumber, setNifNumber] = useState('');
  const [statNumber, setStatNumber] = useState('');
  const [tradeRegister, setTradeRegister] = useState('');

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAccountData = async (userId: string) => {
    const { data: profData, error: profError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!profError && profData) {
      setProfile(profData as ProfileRecord);
      setFullName(profData.full_name || '');
      setPhone(profData.phone || '');
    }

    const { data: appData } = await supabase
      .from('seller_applications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    setApplication((appData as SellerApplicationRecord) || null);
  };

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const u = data.session?.user || null;
      setSessionUser(u ? { id: u.id, email: u.email } : null);
      setAuthLoading(false);
      if (u) {
        void loadAccountData(u.id);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user || null;
      setSessionUser(u ? { id: u.id, email: u.email } : null);
      if (u) {
        void loadAccountData(u.id);
      } else {
        setProfile(null);
        setApplication(null);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingAuth) return;
    setSubmittingAuth(true);
    setMessage(null);

    try {
      if (authMode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
        if (error) throw error;
        setMessage({
          type: 'success',
          text: 'Un lien de réinitialisation a été envoyé à votre adresse e-mail.',
        });
      } else if (authMode === 'register') {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              phone: phone.trim(),
            },
          },
        });
        if (error) throw error;
        setMessage({
          type: 'success',
          text: 'Compte créé avec succès. Vérifiez votre boîte e-mail si une confirmation est activée.',
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        setMessage({ type: 'success', text: 'Connexion réussie.' });
      }
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur d’authentification.',
      });
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    setMessage(null);
    await supabase.auth.signOut();
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionUser || !profile || savingProfile) return;
    setSavingProfile(true);
    setMessage(null);

    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: profile.full_name?.trim() || null,
          phone: profile.phone?.trim() || null,
          address: profile.address?.trim() || null,
          quartier: profile.quartier?.trim() || null,
          city: 'Mahajanga',
          updated_at: new Date().toISOString(),
        })
        .eq('id', sessionUser.id);

      if (error) throw error;
      setMessage({ type: 'success', text: 'Profil enregistré.' });
      await loadAccountData(sessionUser.id);
    } catch (err: unknown) {
      const supaErr = err as { message?: string; details?: string; code?: string };
      const detail = [supaErr?.code, supaErr?.message, supaErr?.details].filter(Boolean).join(" — ");
      setMessage({
        type: 'error',
        text: detail || (err instanceof Error ? err.message : 'Impossible de mettre à jour le profil.'),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitSellerApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionUser || submittingSeller) return;
    setSubmittingSeller(true);
    setMessage(null);

    try {
      const { error } = await supabase.from('seller_applications').insert({
        user_id: sessionUser.id,
        applicant_id: sessionUser.id,
        shop_name: shopName.trim(),
        main_category: mainCategory.trim() || null,
        description: shopDescription.trim() || null,
        business_phone: businessPhone.trim() || null,
        quartier: shopQuartier.trim() || null,
        address: shopAddress.trim() || null,
        cin_number: cinNumber.trim() || null,
        nif_number: nifNumber.trim() || null,
        stat_number: statNumber.trim() || null,
        trade_register: tradeRegister.trim() || null,
        status: 'EN_ATTENTE',
      });

      if (error) throw error;

      setShowSellerForm(false);
      setMessage({
        type: 'success',
        text: 'Votre demande vendeur a été transmise pour validation.',
      });
      await loadAccountData(sessionUser.id);
    } catch (err: unknown) {
      const supaErr = err as { message?: string; details?: string; code?: string };
      const detail = [supaErr?.code, supaErr?.message, supaErr?.details].filter(Boolean).join(" — ");
      setMessage({
        type: 'error',
        text: detail || (err instanceof Error ? err.message : (() => {
          const supaErr = err as { message?: string; details?: string; code?: string };
          const d = [supaErr?.code, supaErr?.message, supaErr?.details].filter(Boolean).join(" — ");
          return d || (err instanceof Error ? err.message : 'Erreur lors de la soumission de la demande.');
        })()),
      });
    } finally {
      setSubmittingSeller(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-[#77777F] dark:text-zinc-300 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#E51E3C]" />
        <span>Chargement de votre espace compte...</span>
      </div>
    );
  }

  return (
    <section className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {message && (
        <div
          className={`p-4 rounded-xl border text-sm font-medium ${
            message.type === 'success'
              ? 'bg-[#FFF0F2] border-[#E51E3C]/30 text-[#171717] dark:bg-[#222222] dark:border-[#E51E3C]/50 dark:text-white'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/50 dark:border-red-800 dark:text-red-300'
          }`}
        >
          {message.text}
        </div>
      )}

      {!sessionUser ? (
        <div className="mm-card p-6 max-w-md mx-auto space-y-5">
          <div className="text-center space-y-1">
            <h2 className="text-xl font-extrabold text-[#171717] dark:text-white">
              {authMode === 'login' && 'Connexion à MAHAJANGA MARKET'}
              {authMode === 'register' && 'Créer un compte client'}
              {authMode === 'reset' && 'Réinitialiser le mot de passe'}
            </h2>
            <p className="text-xs text-[#77777F] dark:text-zinc-400">
              Achetez localement à Mahajanga ou ouvrez votre boutique.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-1.5 bg-[#F4F4F6] dark:bg-[#151515] p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setMessage(null);
              }}
              className={`py-2 rounded-lg transition ${
                authMode === 'login'
                  ? 'bg-[#E51E3C] text-white shadow-xs'
                  : 'text-[#77777F] dark:text-zinc-300'
              }`}
            >
              Connexion
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setMessage(null);
              }}
              className={`py-2 rounded-lg transition ${
                authMode === 'register'
                  ? 'bg-[#E51E3C] text-white shadow-xs'
                  : 'text-[#77777F] dark:text-zinc-300'
              }`}
            >
              Inscription
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('reset');
                setMessage(null);
              }}
              className={`py-2 rounded-lg transition ${
                authMode === 'reset'
                  ? 'bg-[#E51E3C] text-white shadow-xs'
                  : 'text-[#77777F] dark:text-zinc-300'
              }`}
            >
              Mot de passe
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authMode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-gray-700 dark:text-gray-300">
                    Nom complet
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ex: Rakoto Jean"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-gray-700 dark:text-gray-300">
                    Téléphone mobile (ex: 032...)
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="032 00 000 00"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1 text-gray-700 dark:text-gray-300">
                Adresse e-mail
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@exemple.mg"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
              />
            </div>

            {authMode !== 'reset' && (
              <div>
                <label className="block text-xs font-semibold mb-1 text-gray-700 dark:text-gray-300">
                  Mot de passe
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submittingAuth}
              className="w-full py-2.5 px-4 mm-btn-primary text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {submittingAuth && <Loader2 className="w-4 h-4 animate-spin" />}
              {authMode === 'login' && 'Se connecter'}
              {authMode === 'register' && 'Créer mon compte'}
              {authMode === 'reset' && (
                <>
                  <KeyRound className="w-4 h-4" />
                  <span>Envoyer le lien</span>
                </>
              )}
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          {/* En-tête profil & bouton DEVENIR VENDEUR */}
          <div className="mm-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <User className="w-5 h-5 text-[#E51E3C]" />
                <h2 className="text-lg font-extrabold text-[#171717] dark:text-white">
                  {profile?.full_name || 'Utilisateur Mahajanga Market'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FFF0F2] text-[#E51E3C] dark:bg-[#E51E3C]/20 dark:text-white">
                  {profile?.role || 'CLIENT'}
                </span>
              </div>
              <p className="text-xs text-[#77777F] dark:text-zinc-400 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" />
                <span>{sessionUser.email}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {profile?.role !== 'VENDEUR' &&
                profile?.role !== 'ADMINISTRATEUR' &&
                profile?.role !== 'SUPER_ADMINISTRATEUR' &&
                application?.status !== 'EN_ATTENTE' && (
                  <button
                    type="button"
                    onClick={() => setShowSellerForm((prev) => !prev)}
                    className="py-2.5 px-4 mm-btn-primary text-xs sm:text-sm flex items-center gap-2 shadow-xs"
                  >
                    <Store className="w-4 h-4" />
                    <span>DEVENIR VENDEUR</span>
                  </button>
                )}

              <button
                type="button"
                onClick={handleLogout}
                className="py-2.5 px-3.5 rounded-xl border border-[#E8E8EC] dark:border-[#383838] text-xs sm:text-sm font-semibold text-[#171717] dark:text-zinc-200 hover:bg-[#FFF0F2] dark:hover:bg-[#151515] flex items-center gap-1.5 transition"
              >
                <LogOut className="w-4 h-4" />
                <span>Déconnexion</span>
              </button>
            </div>
          </div>

          {/* Suivi de la candidature vendeur */}
          {application && (
            <div className="mm-card p-5 space-y-2 border-l-4 border-l-[#E51E3C]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#171717] dark:text-white flex items-center gap-2">
                  <Store className="w-4 h-4 text-[#E51E3C]" />
                  <span>Candidature boutique : {application.shop_name}</span>
                </h3>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-[#F4F4F6] dark:bg-[#151515] text-[#171717] dark:text-zinc-200">
                  {application.status === 'APPROUVEE' && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#E51E3C]" />
                  )}
                  {application.status === 'EN_ATTENTE' && (
                    <Clock className="w-3.5 h-3.5 text-[#E51E3C]" />
                  )}
                  {(application.status === 'REFUSEE' || application.status === 'COMPLEMENT_REQUIS') && (
                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                  )}
                  {application.status}
                </span>
              </div>
              {application.rejection_reason && (
                <p className="text-xs text-red-600 dark:text-red-400">
                  Motif / Complément : {application.rejection_reason}
                </p>
              )}
            </div>
          )}

          {/* Formulaire DEVENIR VENDEUR */}
          {showSellerForm && (
            <form onSubmit={handleSubmitSellerApplication} className="mm-card p-5 space-y-4">
              <h3 className="text-base font-extrabold text-[#171717] dark:text-white">
                Formulaire d’ouverture de boutique à Mahajanga
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Nom de la boutique *</label>
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Ex: Majunga Tech & Style"
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Catégorie principale *</label>
                  <input
                    type="text"
                    required
                    value={mainCategory}
                    onChange={(e) => setMainCategory(e.target.value)}
                    placeholder="Ex: Mode, Électronique, Alimentation..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Téléphone professionnel *</label>
                  <input
                    type="tel"
                    required
                    value={businessPhone}
                    onChange={(e) => setBusinessPhone(e.target.value)}
                    placeholder="032 / 034 / 033..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Quartier à Mahajanga *</label>
                  <input
                    type="text"
                    required
                    value={shopQuartier}
                    onChange={(e) => setShopQuartier(e.target.value)}
                    placeholder="Ex: Centre-ville, Mahavoky, Tsararano..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Adresse exacte *</label>
                  <input
                    type="text"
                    required
                    value={shopAddress}
                    onChange={(e) => setShopAddress(e.target.value)}
                    placeholder="Rue, repère ou lot à Mahajanga"
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Numéro CIN</label>
                  <input
                    type="text"
                    value={cinNumber}
                    onChange={(e) => setCinNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">NIF / STAT / Registre (optionnel)</label>
                  <input
                    type="text"
                    value={nifNumber}
                    onChange={(e) => setNifNumber(e.target.value)}
                    placeholder="NIF ou STAT"
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">STAT (optionnel)</label>
                  <input
                    type="text"
                    value={statNumber}
                    onChange={(e) => setStatNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Registre de commerce (optionnel)</label>
                  <input
                    type="text"
                    value={tradeRegister}
                    onChange={(e) => setTradeRegister(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Description de la boutique *</label>
                  <textarea
                    rows={3}
                    required
                    value={shopDescription}
                    onChange={(e) => setShopDescription(e.target.value)}
                    placeholder="Présentez vos produits, vos horaires et vos services..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSellerForm(false)}
                  className="px-4 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submittingSeller}
                  className="px-5 py-2 mm-btn-primary text-xs sm:text-sm flex items-center gap-2 disabled:opacity-50"
                >
                  {submittingSeller && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Envoyer ma candidature</span>
                </button>
              </div>
            </form>
          )}

          {/* Édition du profil client */}
          {profile && (
            <form onSubmit={handleUpdateProfile} className="mm-card p-5 space-y-4">
              <h3 className="text-base font-extrabold text-[#171717] dark:text-white">
                Informations de livraison & profil
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Nom complet</label>
                  <input
                    type="text"
                    value={profile.full_name || ''}
                    onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-[#E51E3C]" />
                    <span>Téléphone</span>
                  </label>
                  <input
                    type="tel"
                    value={profile.phone || ''}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#E51E3C]" />
                    <span>Quartier à Mahajanga</span>
                  </label>
                  <input
                    type="text"
                    value={profile.quartier || ''}
                    onChange={(e) => setProfile({ ...profile, quartier: e.target.value })}
                    placeholder="Ex: Centre-ville, Mahavoky, Amborovy..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Adresse de livraison</label>
                  <input
                    type="text"
                    value={profile.address || ''}
                    onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                    placeholder="Lot, rue ou point de repère"
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2 mm-btn-primary text-xs sm:text-sm flex items-center gap-2 disabled:opacity-50"
                >
                  {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Enregistrer mon profil</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
};
