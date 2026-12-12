import React, { useEffect, useState } from 'react';
import {
  Package,
  Bell,
  MessageSquare,
  Star,
  Send,
  CheckCheck,
  Loader2,
  MapPin,
} from 'lucide-react';
import { supabase } from '../services/supabase';
import { formatAriary } from './ProductCard';

interface OrderRow {
  id: string;
  order_code: string;
  status: string;
  products_total_mga: number;
  delivery_fee_mga: number;
  grand_total_mga: number;
  deposit_required_mga: number;
  deposit_paid_mga: number;
  remaining_balance_mga: number;
  delivery_quartier: string;
  delivery_address: string;
  created_at: string;
}

interface OrderMessageRow {
  id: string;
  order_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

interface NotificationRow {
  id: string;
  title: string;
  description: string;
  is_read: boolean;
  created_at: string;
}

export interface OrdersAndActivitySectionProps {
  mode: 'mes-commandes' | 'notifications';
  onNotificationsChanged?: () => Promise<void> | void;
}

export const OrdersAndActivitySection: React.FC<OrdersAndActivitySectionProps> = ({
  mode,
  onNotificationsChanged,
}) => {
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [orderFilter, setOrderFilter] = useState<'ALL' | 'ACTIVE' | 'DONE'>('ALL');
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [messages, setMessages] = useState<OrderMessageRow[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadOrderMessages = async (orderId: string) => {
    const { data } = await supabase
      .from('order_messages')
      .select('id, order_id, sender_id, body, created_at')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true });

    setMessages((data || []) as OrderMessageRow[]);
  };

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      setLoading(true);
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id || null;
      if (!mounted) return;
      setUserId(uid);

      if (!uid) {
        setLoading(false);
        return;
      }

      if (mode === 'mes-commandes') {
        const { data: ordData } = await supabase
          .from('orders')
          .select(
            'id, order_code, status, products_total_mga, delivery_fee_mga, grand_total_mga, deposit_required_mga, deposit_paid_mga, remaining_balance_mga, delivery_quartier, delivery_address, created_at'
          )
          .or(`client_id.eq.${uid},seller_id.eq.${uid}`)
          .order('created_at', { ascending: false });

        if (!mounted) return;
        const list = (ordData || []) as OrderRow[];
        setOrders(list);
        if (list.length > 0) {
          setSelectedOrderId(list[0].id);
          await loadOrderMessages(list[0].id);
        }
      } else {
        const { data: notifData } = await supabase
          .from('notifications')
          .select('id, title, description, is_read, created_at')
          .eq('user_id', uid)
          .order('created_at', { ascending: false });

        if (!mounted) return;
        setNotifications((notifData || []) as NotificationRow[]);
      }

      if (mounted) setLoading(false);
    };

    void init();
    return () => {
      mounted = false;
    };
  }, [mode]);

  const handleSelectOrder = async (orderId: string) => {
    setSelectedOrderId(orderId);
    setFeedback(null);
    await loadOrderMessages(orderId);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderId || !userId || !newMessage.trim() || sendingMsg) return;
    setSendingMsg(true);
    setFeedback(null);

    try {
      const { error } = await supabase.from('order_messages').insert({
        order_id: selectedOrderId,
        sender_id: userId,
        body: newMessage.trim(),
      });
      if (error) throw error;
      setNewMessage('');
      await loadOrderMessages(selectedOrderId);
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de l’envoi du message.',
      });
    } finally {
      setSendingMsg(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderId || !userId || submittingReview) return;
    setSubmittingReview(true);
    setFeedback(null);

    try {
      const { data: firstItem } = await supabase
        .from('order_items')
        .select('product_id')
        .eq('order_id', selectedOrderId)
        .limit(1)
        .maybeSingle();

      if (!firstItem?.product_id) {
        throw new Error('Aucun produit trouvé sur cette commande.');
      }

      const { error } = await supabase.from('reviews').insert({
        order_id: selectedOrderId,
        product_id: firstItem.product_id,
        client_id: userId,
        rating: reviewRating,
        comment: reviewComment.trim() || null,
      });

      if (error) throw error;
      setReviewComment('');
      setFeedback({ type: 'success', text: 'Merci, votre avis a bien été enregistré.' });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible d’enregistrer l’avis.',
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notifId);

    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, is_read: true } : n))
    );
    await onNotificationsChanged?.();
  };

  const handleMarkAllRead = async () => {
    if (!userId) return;
    await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('is_read', false);

    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await onNotificationsChanged?.();
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-16 flex items-center justify-center gap-2 text-[#77777F] dark:text-zinc-300">
        <Loader2 className="w-5 h-5 animate-spin text-[#E51E3C]" />
        <span>Chargement en cours...</span>
      </div>
    );
  }

  if (!userId) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="mm-card p-6 text-center space-y-2">
          <p className="text-sm font-bold text-[#171717] dark:text-zinc-200">
            Veuillez vous connecter pour consulter vos commandes et notifications.
          </p>
        </div>
      </div>
    );
  }

  if (mode === 'notifications') {
    const unreadCount = notifications.filter((n) => !n.is_read).length;

    return (
      <section className="max-w-4xl mx-auto px-3 sm:px-6 py-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#E51E3C] text-[#E51E3C]" />
            <span>Notifications ({unreadCount} non lue{unreadCount > 1 ? 's' : ''})</span>
          </h1>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="px-3.5 py-1.5 rounded-xl border border-[#E51E3C] text-[#E51E3C] text-[#E51E3C] text-xs font-bold flex items-center gap-1.5"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Tout marquer comme lu</span>
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="mm-card p-8 text-center text-sm text-[#77777F] dark:text-zinc-400">
            Aucune notification pour le moment.
          </div>
        ) : (
          <div className="space-y-3">
            {notifications.map((notif) => (
              <div
                key={notif.id}
                onClick={() => !notif.is_read && void handleMarkNotificationRead(notif.id)}
                className={`mm-card p-4 flex items-start justify-between gap-3 cursor-pointer ${
                  !notif.is_read ? 'border-l-4 border-l-[#E51E3C]' : 'opacity-80'
                }`}
              >
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#171717] dark:text-white">{notif.title}</h2>
                  <p className="text-xs text-[#77777F] dark:text-zinc-300">{notif.description}</p>
                </div>
                {!notif.is_read && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E51E3C] text-white shrink-0">
                    Nouveau
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  const activeOrder = orders.find((o) => o.id === selectedOrderId) || null;

  return (
    <section className="max-w-6xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      <h1 className="text-xl sm:text-2xl font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
        <Package className="w-6 h-6 text-[#E51E3C] text-[#E51E3C]" />
        <span>Mes commandes ({orders.length})</span>
      </h1>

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

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'ALL', label: 'Toutes' },
            { id: 'ACTIVE', label: 'En cours' },
            { id: 'DONE', label: 'Livrées / Terminées' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOrderFilter(tab.id as 'ALL' | 'ACTIVE' | 'DONE')}
              className={`px-3 py-1 rounded-full text-xs font-bold border ${
                orderFilter === tab.id
                  ? 'bg-[#E51E3C] text-white border-[#E51E3C]'
                  : 'bg-white dark:bg-[#222222] text-[#171717] dark:text-white border-[#E8E8EC] dark:border-[#383838]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setRefreshTick((n) => n + 1)}
          className="px-2.5 py-1 rounded-lg border border-[#E8E8EC] dark:border-[#383838] text-xs font-bold text-[#171717] dark:text-white"
        >
          Actualiser
        </button>
      </div>

      {orders.filter((o) => {
        if (orderFilter === 'DONE') return o.status === 'LIVREE' || o.status === 'TERMINEE';
        if (orderFilter === 'ACTIVE') return o.status !== 'LIVREE' && o.status !== 'TERMINEE';
        return true;
      }).length === 0 ? (
        <div className="mm-card p-10 text-center text-sm text-[#77777F] dark:text-zinc-400">
          Vous n’avez pas encore de commande enregistrée.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Liste des commandes */}
          <div className="space-y-3">
            {orders
              .filter((o) => {
                if (orderFilter === 'DONE') return o.status === 'LIVREE' || o.status === 'TERMINEE';
                if (orderFilter === 'ACTIVE') return o.status !== 'LIVREE' && o.status !== 'TERMINEE';
                return true;
              })
              .map((ord) => {
              const isSel = ord.id === selectedOrderId;
              return (
                <div
                  key={ord.id}
                  onClick={() => void handleSelectOrder(ord.id)}
                  className={`mm-card p-4 cursor-pointer space-y-2 border-2 ${
                    isSel ? 'border-[#E51E3C]' : 'border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-[#171717] dark:text-white">
                      {ord.order_code}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF0F2] text-[#E51E3C] dark:bg-[#E51E3C]/20 dark:text-white">
                      {ord.status}
                    </span>
                  </div>
                  <div className="text-xs text-[#77777F] dark:text-zinc-400 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#E51E3C] shrink-0" />
                    <span className="truncate">
                      {ord.delivery_quartier} — {ord.delivery_address}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-[#E8E8EC] dark:border-[#383838]">
                    <span>Total : {formatAriary(ord.grand_total_mga)}</span>
                    <span className="font-bold text-[#E51E3C] text-[#E51E3C]">
                      Reste : {formatAriary(ord.remaining_balance_mga)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Détails, messagerie privée Client <-> Admin et avis */}
          {activeOrder && (
            <div className="lg:col-span-2 space-y-5">
              <div className="mm-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-[#171717] dark:text-white">
                    Détails commande {activeOrder.order_code}
                  </h2>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#FFF0F2] text-[#E51E3C] dark:bg-[#E51E3C]/20 dark:text-white">
                    {activeOrder.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#F4F4F6] dark:bg-[#151515]/70 p-3.5 rounded-xl">
                  <div>
                    <span className="block text-gray-500">Produits</span>
                    <span className="font-bold">{formatAriary(activeOrder.products_total_mga)}</span>
                  </div>
                  <div>
                    <span className="block text-gray-500">Livraison</span>
                    <span className="font-bold">{formatAriary(activeOrder.delivery_fee_mga)}</span>
                  </div>
                  <div>
                    <span className="block text-gray-500">Acompte versé</span>
                    <span className="font-bold text-[#E51E3C]">
                      {formatAriary(activeOrder.deposit_paid_mga)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-gray-500">Reste à livrer</span>
                    <span className="font-bold text-[#E51E3C] text-[#E51E3C]">
                      {formatAriary(activeOrder.remaining_balance_mga)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Messagerie privée commande (Client <-> Administrateur uniquement) */}
              <div className="mm-card p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#E51E3C]" />
                  <span>Messagerie privée commande (Client &amp; Administration)</span>
                </h3>

                <div className="max-h-60 overflow-y-auto space-y-2.5 bg-[#F4F4F6] dark:bg-[#151515]/50 p-3.5 rounded-xl">
                  {messages.length === 0 ? (
                    <p className="text-xs text-gray-500 text-center py-4">
                      Aucun message sur cette commande.
                    </p>
                  ) : (
                    messages.map((msg) => {
                      const mine = msg.sender_id === userId;
                      return (
                        <div
                          key={msg.id}
                          className={`p-3 rounded-xl text-xs max-w-[85%] ${
                            mine
                              ? 'ml-auto bg-[#E51E3C] text-white'
                              : 'bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700'
                          }`}
                        >
                          <p className="whitespace-pre-line">{msg.body}</p>
                        </div>
                      );
                    })
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder="Écrire un message au support / administrateur..."
                    className="flex-1 px-3.5 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={sendingMsg || !newMessage.trim()}
                    className="px-4 py-2 mm-btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {sendingMsg ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>Envoyer</span>
                  </button>
                </form>
              </div>

              {/* Avis client si commande livrée ou terminée */}
              {(activeOrder.status === 'LIVREE' || activeOrder.status === 'TERMINEE') && (
                <form onSubmit={handleSubmitReview} className="mm-card p-5 space-y-3">
                  <h3 className="text-sm font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
                    <Star className="w-4 h-4 text-[#E51E3C] fill-current" />
                    <span>Laisser un avis sur votre commande</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold">Note :</label>
                    <select
                      value={reviewRating}
                      onChange={(e) => setReviewRating(Number(e.target.value))}
                      className="px-3 py-1.5 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs font-bold"
                    >
                      <option value={5}>5 / 5 — Excellent</option>
                      <option value={4}>4 / 5 — Très bien</option>
                      <option value={3}>3 / 5 — Correct</option>
                      <option value={2}>2 / 5 — Moyen</option>
                      <option value={1}>1 / 5 — Insuffisant</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Votre commentaire sur le produit et la livraison..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E8E8EC] dark:border-[#383838] bg-[#F4F4F6] dark:bg-[#151515] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="px-4 py-2 mm-btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {submittingReview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Publier mon avis</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
