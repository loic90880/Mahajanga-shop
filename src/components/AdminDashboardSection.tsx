import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Store,
  Smartphone,
  Settings,
  CheckCircle2,
  XCircle,
  Loader2,
  MapPin,
  FolderPlus,
} from 'lucide-react';
import { supabase } from '../services/supabase';
import { formatAriary } from './ProductCard';

interface SellerApplicationAdmin {
  id: string;
  user_id: string;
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

interface PaymentAdminItem {
  id: string;
  order_id: string;
  client_id: string;
  sender_phone: string;
  amount_sent_mga: number;
  transaction_ref: string;
  status: string;
  rejection_reason: string | null;
  created_at: string;
  order_code?: string;
  grand_total_mga?: number;
  delivery_fee_mga?: number;
  proof_path?: string | null;
}

interface DeliveryZoneAdmin {
  id: string;
  name: string;
  city: string;
  delivery_fee_mga: number;
  is_active: boolean;
}

interface PlatformSettingsAdmin {
  orange_money_recipient: string;
  ussd_admin_1: string;
  ussd_admin_2: string;
  ussd_template: string;
  deposit_rate_percent: number;
  payment_instructions: string;
}

export const AdminDashboardSection: React.FC = () => {
  const [adminUserId, setAdminUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'vendeurs' | 'paiements' | 'zones' | 'parametres'>(
    'vendeurs'
  );

  const [applications, setApplications] = useState<SellerApplicationAdmin[]>([]);
  const [payments, setPayments] = useState<PaymentAdminItem[]>([]);
  const [adminPaymentFilter, setAdminPaymentFilter] = useState<'ALL' | 'PENDING' | 'VALIDATED' | 'REJECTED'>('ALL');
  const [proofSignedUrls, setProofSignedUrls] = useState<Record<string, string>>({});
  const [zones, setZones] = useState<DeliveryZoneAdmin[]>([]);

  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneFee, setNewZoneFee] = useState('');

  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');

  const [settings, setSettings] = useState<PlatformSettingsAdmin>({
    orange_money_recipient: '',
    ussd_admin_1: '',
    ussd_admin_2: '',
    ussd_template: '#144#',
    deposit_rate_percent: 10,
    payment_instructions: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAdminData = async () => {
    setLoading(true);
    try {
      const { data: uRes } = await supabase.auth.getUser();
      const uid = uRes.user?.id || null;
      setAdminUserId(uid);

      if (!uid) {
        setIsAdmin(false);
        return;
      }

      const { data: prof } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', uid)
        .maybeSingle();

      const allowed = prof?.role === 'ADMINISTRATEUR' || prof?.role === 'SUPER_ADMINISTRATEUR';
      setIsAdmin(allowed);
      if (!allowed) return;

      const [appRes, payRes, proofRes, ordRes, zoneRes, setRes] = await Promise.all([
        supabase
          .from('seller_applications')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase.from('payments').select('*').order('created_at', { ascending: false }),
        supabase.from('payment_proofs').select('payment_id, storage_path'),
        supabase.from('orders').select('id, order_code, grand_total_mga, delivery_fee_mga'),
        supabase.from('delivery_zones').select('*').order('name'),
        supabase.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

      setApplications((appRes.data || []) as SellerApplicationAdmin[]);

      const ordMap = new Map(
        (ordRes.data || []).map((o) => [
          o.id,
          {
            order_code: o.order_code,
            grand_total_mga: Number(o.grand_total_mga || 0),
            delivery_fee_mga: Number(o.delivery_fee_mga || 0),
          },
        ])
      );

      const proofMap = new Map<string, string>();
      const signedMap: Record<string, string> = {};

      for (const pr of proofRes.data || []) {
        proofMap.set(pr.payment_id, pr.storage_path);
        const { data: signed } = await supabase.storage
          .from('payment-proofs')
          .createSignedUrl(pr.storage_path, 300);
        if (signed?.signedUrl) {
          signedMap[pr.payment_id] = signed.signedUrl;
        }
      }
      setProofSignedUrls(signedMap);

      const enrichedPayments: PaymentAdminItem[] = (payRes.data || []).map((p) => {
        const ordInfo = ordMap.get(p.order_id);
        return {
          ...p,
          amount_sent_mga: Number(p.amount_sent_mga || 0),
          order_code: ordInfo?.order_code || p.order_id,
          grand_total_mga: ordInfo?.grand_total_mga || 0,
          delivery_fee_mga: ordInfo?.delivery_fee_mga || 0,
          proof_path: proofMap.get(p.id) || null,
        };
      });

      setPayments(enrichedPayments);
      setZones((zoneRes.data || []) as DeliveryZoneAdmin[]);

      if (setRes.data) {
        setSettings({
          orange_money_recipient: setRes.data.orange_money_recipient || '',
          ussd_admin_1: setRes.data.ussd_admin_1 || '',
          ussd_admin_2: setRes.data.ussd_admin_2 || '',
          ussd_template: setRes.data.ussd_template || '#144#',
          deposit_rate_percent: Number(setRes.data.deposit_rate_percent ?? 10),
          payment_instructions: setRes.data.payment_instructions || '',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, []);

  const handleReviewApplication = async (
    app: SellerApplicationAdmin,
    decision: 'APPROUVEE' | 'REFUSEE' | 'COMPLEMENT_REQUIS'
  ) => {
    if (!adminUserId) return;
    setFeedback(null);

    try {
      const reason =
        decision === 'APPROUVEE'
          ? null
          : window.prompt('Motif ou complément demandé (optionnel) :') || null;

      const { error: rpcErr } = await supabase.rpc('review_seller_application', {
        p_application_id: app.id,
        p_decision: decision,
        p_rejection_reason: reason,
      });
      if (rpcErr) throw rpcErr;

      setFeedback({ type: 'success', text: `Candidature ${app.shop_name} mise à jour (${decision}).` });
      await loadAdminData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : (() => {
          const supaErr = err as { message?: string; details?: string; code?: string };
          const d = [supaErr?.code, supaErr?.message, supaErr?.details].filter(Boolean).join(" — ");
          return d || (err instanceof Error ? err.message : (() => {
          const supaErr = err as { message?: string; details?: string; code?: string };
          const d = [supaErr?.code, supaErr?.message, supaErr?.details].filter(Boolean).join(" — ");
          return d || (err instanceof Error ? err.message : "Erreur lors de la décision vendeur.");
        })());
        })(),
      });
    }
  };

  const handleReviewPayment = async (
    pay: PaymentAdminItem,
    decision: 'CONFIRME' | 'REJETE'
  ) => {
    if (!adminUserId) return;
    setFeedback(null);
    try {
      if (decision === 'CONFIRME') {
        const { error: rpcErr } = await supabase.rpc('confirm_payment_by_admin', {
          p_payment_id: pay.id,
        });
        if (rpcErr) throw rpcErr;

        if (pay.proof_path) {
          await supabase.storage.from('payment-proofs').remove([pay.proof_path]);
        }
        await supabase.from('payment_proofs').delete().eq('payment_id', pay.id);
        setProofSignedUrls((prev) => {
          const next = { ...prev };
          delete next[pay.id];
          return next;
        });
      } else {
        const reason =
          window.prompt('Motif du rejet de preuve (ex: référence introuvable) :') || 'Preuve rejetée';
        const { error: payErr } = await supabase
          .from('payments')
          .update({
            status: 'REJETE',
            rejection_reason: reason,
            verified_by: adminUserId,
            verified_at: new Date().toISOString(),
          })
          .eq('id', pay.id);
        if (payErr) throw payErr;
      }
      setFeedback({
        type: 'success',
        text:
          decision === 'CONFIRME'
            ? 'Paiement confirmé et commande mise à jour.'
            : 'Paiement rejeté.',
      });
      await loadAdminData();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la vérification du paiement.',
      });
    }
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newZoneName.trim()) return;
    const feeNum = Math.max(0, Number(newZoneFee) || 0);

    const { error } = await supabase.from('delivery_zones').insert({
      name: newZoneName.trim(),
      city: 'Mahajanga',
      delivery_fee_mga: feeNum,
      is_active: true,
    });

    if (error) {
      setFeedback({ type: 'error', text: error.message });
      return;
    }

    setNewZoneName('');
    setNewZoneFee('');
    setFeedback({ type: 'success', text: 'Zone de livraison ajoutée.' });
    await loadAdminData();
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const slug =
      newCatSlug.trim().toLowerCase() ||
      newCatName
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-');

    const { error } = await supabase.from('categories').insert({
      name: newCatName.trim(),
      slug,
      is_active: true,
    });

    if (error) {
      setFeedback({ type: 'error', text: error.message });
      return;
    }

    setNewCatName('');
    setNewCatSlug('');
    setFeedback({ type: 'success', text: 'Catégorie ajoutée au catalogue.' });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);

    try {
      const { error } = await supabase
        .from('platform_settings')
        .update({
          orange_money_recipient: settings.orange_money_recipient.trim(),
          ussd_admin_1: settings.ussd_admin_1.trim(),
          ussd_admin_2: settings.ussd_admin_2.trim(),
          ussd_template: settings.ussd_template.trim(),
          deposit_rate_percent: Number(settings.deposit_rate_percent) || 10,
          payment_instructions: settings.payment_instructions.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', 1);

      if (error) throw error;
      setFeedback({ type: 'success', text: 'Paramètres plateforme mis à jour.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur de sauvegarde des paramètres.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-16 flex items-center justify-center gap-2 text-[#77777F] dark:text-zinc-300">
        <Loader2 className="w-5 h-5 animate-spin text-[#E51E3C]" />
        <span>Chargement de la console d’administration...</span>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="mm-card p-6 text-center space-y-2">
          <ShieldCheck className="w-8 h-8 mx-auto text-red-600" />
          <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
            Accès réservé aux administrateurs
          </h2>
          <p className="text-xs text-[#77777F] dark:text-zinc-400">
            Votre compte ne dispose pas des droits d’administration sur MAHAJANGA MARKET.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      <div className="mm-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-6 h-6 text-[#E51E3C] text-[#E51E3C]" />
          <div>
            <h1 className="text-xl font-extrabold text-[#171717] dark:text-white">
              Administration — MAHAJANGA MARKET
            </h1>
            <p className="text-xs text-[#77777F] dark:text-zinc-400">
              Validation vendeurs, vérification acomptes Orange Money, zones &amp; paramètres
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('vendeurs')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              activeTab === 'vendeurs'
                ? 'bg-[#E51E3C] text-white'
                : 'bg-[#F4F4F6] dark:bg-[#151515]'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>Vendeurs ({applications.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('paiements')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              activeTab === 'paiements'
                ? 'bg-[#E51E3C] text-white'
                : 'bg-[#F4F4F6] dark:bg-[#151515]'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>Acomptes OM ({payments.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('zones')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              activeTab === 'zones'
                ? 'bg-[#E51E3C] text-white'
                : 'bg-[#F4F4F6] dark:bg-[#151515]'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Zones &amp; Catégories</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('parametres')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              activeTab === 'parametres'
                ? 'bg-[#E51E3C] text-white'
                : 'bg-[#F4F4F6] dark:bg-[#151515]'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Paramètres</span>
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

      {activeTab === 'vendeurs' && (
        <div className="space-y-4">
          {applications.length === 0 ? (
            <div className="mm-card p-8 text-center text-sm text-gray-500">
              Aucune candidature vendeur enregistrée.
            </div>
          ) : (
            applications.map((app) => (
              <div key={app.id} className="mm-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
                      {app.shop_name} • {app.main_category || 'Catégorie non précisée'}
                    </h2>
                    <p className="text-xs text-gray-500">
                      {app.quartier} — {app.address} • Tél : {app.business_phone}
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#F4F4F6] dark:bg-[#151515]">
                    {app.status}
                  </span>
                </div>

                {app.description && (
                  <p className="text-xs text-[#77777F] dark:text-zinc-300">{app.description}</p>
                )}

                <div className="flex flex-wrap gap-3 text-xs text-gray-500">
                  {app.cin_number && <span>CIN : {app.cin_number}</span>}
                  {app.nif_number && <span>NIF : {app.nif_number}</span>}
                  {app.stat_number && <span>STAT : {app.stat_number}</span>}
                  {app.trade_register && <span>Registre : {app.trade_register}</span>}
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleReviewApplication(app, 'APPROUVEE')}
                    className="px-3.5 py-2 mm-btn-primary text-xs flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Approuver &amp; créer boutique</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewApplication(app, 'COMPLEMENT_REQUIS')}
                    className="px-3.5 py-2 rounded-xl border border-[#E51E3C] text-[#E51E3C] text-[#E51E3C] text-xs font-bold"
                  >
                    Complément requis
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewApplication(app, 'REFUSEE')}
                    className="px-3.5 py-2 rounded-xl border border-red-400 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-1"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Refuser</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'paiements' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {[
              { id: 'ALL', label: 'Tous' },
              { id: 'PENDING', label: 'En attente' },
              { id: 'VALIDATED', label: 'Validés' },
              { id: 'REJECTED', label: 'Rejetés' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAdminPaymentFilter(tab.id as 'ALL' | 'PENDING' | 'VALIDATED' | 'REJECTED')}
                className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  adminPaymentFilter === tab.id
                    ? 'bg-[#E51E3C] text-white border-[#E51E3C]'
                    : 'bg-white dark:bg-[#222222] text-[#171717] dark:text-white border-[#E8E8EC] dark:border-[#383838]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {payments.filter((pay) => {
            const st = (pay.status || '').toUpperCase();
            if (adminPaymentFilter === 'PENDING') return st.includes('ATTENTE');
            if (adminPaymentFilter === 'VALIDATED') return st.includes('VALIDE') || st.includes('CONFIRME');
            if (adminPaymentFilter === 'REJECTED') return st.includes('REJET');
            return true;
          }).length === 0 ? (
            <div className="mm-card p-8 text-center text-sm text-gray-500">
              Aucune soumission d’acompte Orange Money pour le moment.
            </div>
          ) : (
            payments.map((pay) => (
              <div key={pay.id} className="mm-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-[#171717] dark:text-white">
                      Commande {pay.order_code} • Réf : {pay.transaction_ref}
                    </h2>
                    <p className="text-xs text-gray-500">
                      Montant envoyé :{' '}
                      <strong className="text-[#E51E3C]">
                        {formatAriary(pay.amount_sent_mga)}
                      </strong>{' '}
                      • Émetteur : {pay.sender_phone}
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#FFF0F2] text-[#E51E3C] dark:bg-[#E51E3C]/20 dark:text-white">
                    {pay.status}
                  </span>
                </div>

                {proofSignedUrls[pay.id] && (
                  <div>
                    <a
                      href={proofSignedUrls[pay.id]}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold text-[#E51E3C] text-[#E51E3C] underline"
                    >
                      Voir la capture d’écran de confirmation (lien sécurisé 5 min)
                    </a>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleReviewPayment(pay, 'CONFIRME')}
                    className="px-4 py-2 mm-btn-primary text-xs flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Valider l’acompte</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReviewPayment(pay, 'REJETE')}
                    className="px-4 py-2 rounded-xl border border-red-400 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-1.5"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Rejeter la preuve</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'zones' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="mm-card p-5 space-y-4">
            <h2 className="text-base font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#E51E3C]" />
              <span>Zones de livraison à Mahajanga</span>
            </h2>
            <form onSubmit={handleAddZone} className="flex flex-wrap gap-2">
              <input
                type="text"
                required
                value={newZoneName}
                onChange={(e) => setNewZoneName(e.target.value)}
                placeholder="Nom du quartier / zone"
                className="flex-1 min-w-[140px] px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
              <input
                type="number"
                required
                min={0}
                value={newZoneFee}
                onChange={(e) => setNewZoneFee(e.target.value)}
                placeholder="Frais (Ar)"
                className="w-28 px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
              <button type="submit" className="px-4 py-2 mm-btn-primary text-xs">
                Ajouter
              </button>
            </form>

            <ul className="divide-y divide-[#E8E8EC] dark:divide-[#383838] text-xs">
              {zones.map((z) => (
                <li key={z.id} className="py-2.5 flex items-center justify-between">
                  <span className="font-semibold">{z.name}</span>
                  <span className="font-extrabold text-[#E51E3C] text-[#E51E3C]">
                    {formatAriary(z.delivery_fee_mga)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <form onSubmit={handleAddCategory} className="mm-card p-5 space-y-4 h-fit">
            <h2 className="text-base font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-[#E51E3C]" />
              <span>Ajouter une catégorie au catalogue</span>
            </h2>
            <div>
              <label className="block text-xs font-semibold mb-1">Nom de la catégorie *</label>
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Ex: Téléphones & Accessoires"
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Slug (optionnel)</label>
              <input
                type="text"
                value={newCatSlug}
                onChange={(e) => setNewCatSlug(e.target.value)}
                placeholder="telephones-accessoires"
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <button type="submit" className="px-4 py-2 mm-btn-primary text-xs">
              Créer la catégorie
            </button>
          </form>
        </div>
      )}

      {activeTab === 'parametres' && (
        <form onSubmit={handleSaveSettings} className="mm-card p-5 max-w-2xl space-y-4">
          <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
            Paramètres Orange Money, USSD &amp; Acompte
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">
                Numéro destinataire Orange Money *
              </label>
              <input
                type="text"
                required
                value={settings.orange_money_recipient}
                onChange={(e) =>
                  setSettings({ ...settings, orange_money_recipient: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Taux d’acompte sur produits (%) *
              </label>
              <input
                type="number"
                required
                min={0}
                max={100}
                value={settings.deposit_rate_percent}
                onChange={(e) =>
                  setSettings({ ...settings, deposit_rate_percent: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Numéro Admin 1 (USSD)</label>
              <input
                type="text"
                value={settings.ussd_admin_1}
                onChange={(e) => setSettings({ ...settings, ussd_admin_1: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Numéro Admin 2 (USSD)</label>
              <input
                type="text"
                value={settings.ussd_admin_2}
                onChange={(e) => setSettings({ ...settings, ussd_admin_2: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Modèle USSD</label>
              <input
                type="text"
                value={settings.ussd_template}
                onChange={(e) => setSettings({ ...settings, ussd_template: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">
                Instructions de paiement affichées au client
              </label>
              <textarea
                rows={3}
                value={settings.payment_instructions}
                onChange={(e) =>
                  setSettings({ ...settings, payment_instructions: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="px-5 py-2 mm-btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
          >
            {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Enregistrer les paramètres</span>
          </button>
        </form>
      )}
    </section>
  );
};
