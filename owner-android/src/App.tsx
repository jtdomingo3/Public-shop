import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  AlertCircle,
  CheckCircle2,
  Gift,
  Loader2,
  MessageSquareText,
  QrCode,
  Settings,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import appLogo from './assets/app-logo.png';
import {
  DEFAULT_SHOP_SETTINGS,
  DUMMY_CUSTOMERS,
  SAMPLE_LAUNDRY_REWARDS,
  isDummyCustomer,
  isSupabaseConfigured,
  supabase,
  type BlockedClientRow,
  type CustomerRow,
  type CustomerWithBalance,
  type PendingClaimRow,
  type QrTokenRow,
  type RewardItem,
  type ShopSettings,
  type StampLedgerRow,
} from './lib/supabase';
import { playScanChime, unlockAudio } from './lib/platform';
import {
  getNativePermissionStatus,
  isNativeBridgeAvailable,
  requestNativePermission,
  requestNativeStartupPermissions,
  showNativeNotification,
  type NativePermissionStatus,
} from './lib/nativeBridge';
import { LoginScreen } from './components/LoginScreen';
import { ApprovalQueue } from './components/ApprovalQueue';
import { CounterTab } from './components/CounterTab';
import { CustomersTab } from './components/CustomersTab';
import { RewardsTab } from './components/RewardsTab';
import { SmsQueueTab } from './components/SmsQueueTab';
import { ManageTab } from './components/ManageTab';

type TabKey = 'counter' | 'customers' | 'rewards' | 'sms' | 'manage';

interface ToastState {
  id: number;
  message: string;
  isError: boolean;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeTab, setActiveTab] = useState<TabKey>('counter');
  const [loadingData, setLoadingData] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SHOP_SETTINGS);
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [activeToken, setActiveToken] = useState<QrTokenRow | null>(null);
  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [todayLedger, setTodayLedger] = useState<StampLedgerRow[]>([]);
  const [blockedClients, setBlockedClients] = useState<BlockedClientRow[]>([]);

  const [pendingClaims, setPendingClaims] = useState<PendingClaimRow[]>([]);
  const [activeClaimId, setActiveClaimId] = useState<string | null>(null);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [permissions, setPermissions] = useState<NativePermissionStatus | null>(null);
  const [latestLedgerAt, setLatestLedgerAt] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const seenClaimIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);
  const startupPromptDoneRef = useRef(false);

  const showToast = useCallback((message: string, isError = false) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message, isError });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3800);
  }, []);

  // Auth initialization
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthReady(true);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setAuthReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      setAuthReady(true);
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  // Unlock Web Audio on first user interaction anywhere in app
  useEffect(() => {
    const onInteract = () => unlockAudio();
    window.addEventListener('pointerdown', onInteract, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onInteract);
  }, []);

  // Request Android runtime permissions on app open & refresh status on resume
  useEffect(() => {
    if (!isNativeBridgeAvailable()) return;

    const timer = window.setTimeout(() => {
      if (startupPromptDoneRef.current) return;
      startupPromptDoneRef.current = true;
      void requestNativeStartupPermissions().then((status) => {
        if (status) setPermissions(status);
      });
    }, 650);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void getNativePermissionStatus().then((status) => {
          if (status) setPermissions(status);
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleRequestPermission = useCallback(
    async (kind: 'notifications' | 'sms' | 'storage') => {
      const updated = await requestNativePermission(kind);
      if (updated) {
        setPermissions(updated);
        const granted = updated[kind];
        showToast(
          granted
            ? `${kind === 'sms' ? 'Direct SMS' : kind === 'notifications' ? 'Notifications' : 'Storage'} permission granted.`
            : `Permission denied. You can enable it anytime in App Settings.`,
          !granted,
        );
      }
      return updated;
    },
    [showToast],
  );

  const fetchPendingClaims = useCallback(async (chimeForNew: boolean) => {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('pending_claims')
      .select('*')
      .eq('status', 'pending')
      .gte('created_at', tenMinAgo)
      .order('created_at', { ascending: true });

    if (error || !Array.isArray(data)) return;
    const rows = data as PendingClaimRow[];

    const brandNew: PendingClaimRow[] = [];
    for (const row of rows) {
      if (!seenClaimIdsRef.current.has(row.id)) {
        seenClaimIdsRef.current.add(row.id);
        brandNew.push(row);
      }
    }

    setPendingClaims(rows);
    if (rows.length > 0) {
      setActiveClaimId((prev) => (prev && rows.some((r) => r.id === prev) ? prev : rows[0].id));
      if (brandNew.length > 0) {
        setApprovalOpen(true);
        if (chimeForNew) {
          playScanChime();
          for (const claim of brandNew) {
            void showNativeNotification(
              'New Stamp Request!',
              `${claim.full_name} (${claim.phone}) is waiting for counter approval.`,
              claim.id,
            );
          }
        }
      }
    } else {
      setActiveClaimId(null);
      setApprovalOpen(false);
    }
  }, []);

  const loadCustomersAndLedger = useCallback(async () => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [customersRes, allLedgerRes, todayRes] = await Promise.all([
      supabase.from('customers').select('*').order('last_visit_at', { ascending: false, nullsFirst: false }),
      supabase.from('stamp_ledger').select('customer_id, delta, created_at').order('created_at', { ascending: false }),
      supabase
        .from('stamp_ledger')
        .select('*')
        .gte('created_at', startOfToday.toISOString())
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    const balances = new Map<string, number>();
    let newestLedger: string | null = null;
    if (!allLedgerRes.error && Array.isArray(allLedgerRes.data)) {
      for (const row of allLedgerRes.data as Array<{ customer_id: string; delta: number; created_at: string }>) {
        balances.set(row.customer_id, (balances.get(row.customer_id) ?? 0) + Number(row.delta ?? 0));
        if (row.created_at && (!newestLedger || row.created_at > newestLedger)) {
          newestLedger = row.created_at;
        }
      }
    }
    setLatestLedgerAt(newestLedger);

    if (!customersRes.error && Array.isArray(customersRes.data)) {
      const merged: CustomerWithBalance[] = (customersRes.data as CustomerRow[]).map((c) => ({
        ...c,
        balance: balances.get(c.id) ?? 0,
      }));
      setCustomers(merged);
    }

    if (!todayRes.error && Array.isArray(todayRes.data)) {
      setTodayLedger(todayRes.data as StampLedgerRow[]);
    }
  }, []);

  const loadActiveToken = useCallback(async () => {
    const { data, error } = await supabase
      .from('qr_tokens')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!error) {
      setActiveToken((data as QrTokenRow | null) ?? null);
    }
  }, []);

  const loadAllData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [settingsRes, rewardsRes, blockedRes] = await Promise.all([
        supabase.from('shop_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('rewards').select('*').order('stamps_required', { ascending: true }),
        supabase.from('blocked_clients').select('*').order('created_at', { ascending: false }),
        loadActiveToken(),
        loadCustomersAndLedger(),
        fetchPendingClaims(true),
      ]);

      if (!settingsRes.error && settingsRes.data) {
        const raw = settingsRes.data as Partial<ShopSettings>;
        setSettings({
          ...DEFAULT_SHOP_SETTINGS,
          ...raw,
          services: Array.isArray(raw.services) ? raw.services : [],
        });
      }
      if (!rewardsRes.error && Array.isArray(rewardsRes.data)) {
        setRewards(rewardsRes.data as RewardItem[]);
      }
      if (!blockedRes.error && Array.isArray(blockedRes.data)) {
        setBlockedClients(blockedRes.data as BlockedClientRow[]);
      }
    } finally {
      setLoadingData(false);
    }
  }, [fetchPendingClaims, loadActiveToken, loadCustomersAndLedger]);

  // Load dashboard & attach Realtime + focus/online listeners when authenticated
  useEffect(() => {
    if (!session) {
      seenClaimIdsRef.current.clear();
      setPendingClaims([]);
      setRealtimeConnected(false);
      return;
    }

    void loadAllData();

    const channel = supabase
      .channel('owner-pending-claims')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'pending_claims' },
        (payload) => {
          const incoming = payload.new as PendingClaimRow;
          if (!incoming?.id || incoming.status !== 'pending') return;
          if (seenClaimIdsRef.current.has(incoming.id)) return;

          seenClaimIdsRef.current.add(incoming.id);
          setPendingClaims((prev) => {
            if (prev.some((p) => p.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          setActiveClaimId((prev) => prev || incoming.id);
          setApprovalOpen(true);
          playScanChime();
          void showNativeNotification(
            'New Stamp Request!',
            `${incoming.full_name} (${incoming.phone}) is waiting for counter approval.`,
            incoming.id,
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'pending_claims' },
        (payload) => {
          const updated = payload.new as PendingClaimRow;
          if (!updated?.id || updated.status === 'pending') return;
          setPendingClaims((prev) => {
            const next = prev.filter((p) => p.id !== updated.id);
            if (next.length === 0) setApprovalOpen(false);
            return next;
          });
        },
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    const onVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible') {
        void fetchPendingClaims(true);
      }
    };
    window.addEventListener('online', onVisibilityOrOnline);
    document.addEventListener('visibilitychange', onVisibilityOrOnline);

    // Safety-net poll every 4s in case Realtime WebSocket drops silently on mobile data
    const pollId = window.setInterval(() => {
      void fetchPendingClaims(true);
    }, 4000);

    return () => {
      window.clearInterval(pollId);
      window.removeEventListener('online', onVisibilityOrOnline);
      document.removeEventListener('visibilitychange', onVisibilityOrOnline);
      void supabase.removeChannel(channel);
    };
  }, [session, loadAllData, fetchPendingClaims]);

  const handleClaimResolved = async (claimId: string, toastMessage: string) => {
    setPendingClaims((prev) => {
      const next = prev.filter((c) => c.id !== claimId);
      setActiveClaimId(next[0]?.id ?? null);
      if (next.length === 0) setApprovalOpen(false);
      return next;
    });
    showToast(toastMessage);

    // Refresh balances, activity feed, and blocked list in background
    const [, blockedRes] = await Promise.all([
      loadCustomersAndLedger(),
      supabase.from('blocked_clients').select('*').order('created_at', { ascending: false }),
    ]);
    if (!blockedRes.error && Array.isArray(blockedRes.data)) {
      setBlockedClients(blockedRes.data as BlockedClientRow[]);
    }
  };

  const handleRotateQr = async () => {
    const { data, error } = await supabase.rpc('rotate_qr_token');
    if (error) {
      showToast(error.message || 'Could not rotate QR code.', true);
      return;
    }
    await loadActiveToken();
    showToast(data ? `QR rotated (${String(data).slice(-8)}).` : 'QR code rotated.');
  };

  const handleVoidEntry = async (entry: StampLedgerRow) => {
    const { error } = await supabase.from('stamp_ledger').insert({
      customer_id: entry.customer_id,
      delta: -1,
      note: 'Voided stamp',
    });
    if (error) {
      showToast(error.message || 'Could not void stamp.', true);
      return;
    }
    await loadCustomersAndLedger();
    showToast('Voided -1 stamp.');
  };

  const handleManualStamp = async ({
    phone,
    fullName,
    stamps,
    note,
  }: {
    phone: string;
    fullName: string;
    stamps: number;
    note: string;
  }): Promise<boolean> => {
    const nowIso = new Date().toISOString();
    const { data: customer, error: upsertErr } = await supabase
      .from('customers')
      .upsert(
        {
          phone,
          full_name: fullName,
          last_visit_at: nowIso,
        },
        { onConflict: 'phone' },
      )
      .select('id')
      .single();

    if (upsertErr || !customer?.id) {
      showToast(upsertErr?.message || 'Could not save customer.', true);
      return false;
    }

    const { error: ledgerErr } = await supabase.from('stamp_ledger').insert({
      customer_id: customer.id,
      delta: stamps,
      note,
    });

    if (ledgerErr) {
      showToast(ledgerErr.message || 'Could not add stamps.', true);
      return false;
    }

    await loadCustomersAndLedger();
    showToast(`Added +${stamps} ${stamps === 1 ? 'stamp' : 'stamps'} for ${fullName}.`);
    return true;
  };

  const handleRedeemReward = async (
    customer: CustomerWithBalance,
    reward: RewardItem,
  ): Promise<boolean> => {
    const { error } = await supabase.from('stamp_ledger').insert({
      customer_id: customer.id,
      delta: -reward.stamps_required,
      note: `Redeemed: ${reward.title}`,
    });
    if (error) {
      showToast(error.message || 'Could not redeem reward.', true);
      return false;
    }
    await loadCustomersAndLedger();
    showToast(`Redeemed "${reward.title}" for ${customer.full_name}.`);
    return true;
  };

  const handleMarkSmsSent = async (customerId: string): Promise<boolean> => {
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('customers')
      .update({ last_nudged_at: nowIso })
      .eq('id', customerId);
    if (error) {
      showToast(error.message || 'Could not update SMS status.', true);
      return false;
    }
    setCustomers((prev) =>
      prev.map((c) => (c.id === customerId ? { ...c, last_nudged_at: nowIso } : c)),
    );
    showToast('Marked SMS as sent.');
    return true;
  };

  const handleSaveSettings = async (patch: Partial<ShopSettings>): Promise<boolean> => {
    const updatedAt = new Date().toISOString();
    const { error } = await supabase
      .from('shop_settings')
      .update({ ...patch, updated_at: updatedAt })
      .eq('id', 1);

    if (error) {
      showToast(error.message || 'Could not save shop settings.', true);
      return false;
    }
    setSettings((prev) => ({ ...prev, ...patch, updated_at: updatedAt }));
    showToast('Shop settings saved.');
    return true;
  };

  const handleAddReward = async (input: {
    stamps_required: number;
    title: string;
    description: string;
  }): Promise<boolean> => {
    const { data, error } = await supabase
      .from('rewards')
      .insert({
        stamps_required: input.stamps_required,
        title: input.title,
        description: input.description || null,
        is_active: true,
      })
      .select('*')
      .single();
    if (error || !data) {
      showToast(error?.message || 'Could not add reward.', true);
      return false;
    }
    setRewards((prev) => [...prev, data as RewardItem]);
    showToast(`Added reward "${input.title}".`);
    return true;
  };

  const handleUpdateReward = async (
    id: string,
    patch: Partial<RewardItem>,
  ): Promise<boolean> => {
    const { error } = await supabase.from('rewards').update(patch).eq('id', id);
    if (error) {
      showToast(error.message || 'Could not update reward.', true);
      return false;
    }
    setRewards((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    showToast('Reward updated.');
    return true;
  };

  const handleDeleteReward = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('rewards').delete().eq('id', id);
    if (error) {
      showToast(error.message || 'Could not delete reward.', true);
      return false;
    }
    setRewards((prev) => prev.filter((r) => r.id !== id));
    showToast('Reward deleted.');
    return true;
  };

  const handleLoadSampleRewards = async (): Promise<boolean> => {
    const rows = SAMPLE_LAUNDRY_REWARDS.map((r) => ({
      stamps_required: r.stamps_required,
      title: r.title,
      description: r.description,
      is_active: true,
    }));
    const { data, error } = await supabase.from('rewards').insert(rows).select('*');
    if (error || !Array.isArray(data)) {
      showToast(error?.message || 'Could not load sample rewards.', true);
      return false;
    }
    setRewards((prev) =>
      [...prev, ...(data as RewardItem[])].sort((a, b) => a.stamps_required - b.stamps_required),
    );
    showToast(`Loaded ${data.length} sample laundry rewards.`);
    return true;
  };

  const handleUnblockClient = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('blocked_clients').delete().eq('id', id);
    if (error) {
      showToast(error.message || 'Could not unblock client.', true);
      return false;
    }
    setBlockedClients((prev) => prev.filter((b) => b.id !== id));
    showToast('Client unblocked.');
    return true;
  };

  const handleDeleteCustomer = async (customer: CustomerWithBalance): Promise<boolean> => {
    const { error: ledgerErr } = await supabase
      .from('stamp_ledger')
      .delete()
      .eq('customer_id', customer.id);
    if (ledgerErr) {
      showToast(ledgerErr.message || 'Could not clear customer stamps.', true);
      return false;
    }

    await supabase.from('pending_claims').delete().eq('phone', customer.phone);

    const { error: custErr } = await supabase
      .from('customers')
      .delete()
      .eq('id', customer.id);
    if (custErr) {
      showToast(custErr.message || 'Could not delete customer.', true);
      return false;
    }

    await loadCustomersAndLedger();
    showToast(`Deleted ${customer.full_name}.`);
    return true;
  };

  const handleAddDummyData = async (): Promise<boolean> => {
    const now = Date.now();
    for (const d of DUMMY_CUSTOMERS) {
      const visitIso = new Date(now - d.daysAgo * 86400000).toISOString();
      const { data: upserted, error: uErr } = await supabase
        .from('customers')
        .upsert(
          {
            phone: d.phone,
            full_name: d.full_name,
            last_visit_at: visitIso,
          },
          { onConflict: 'phone' },
        )
        .select('id')
        .single();

      if (uErr || !upserted?.id) {
        showToast(uErr?.message || 'Could not create dummy customer.', true);
        return false;
      }

      // Check existing balance for this dummy user so repeated taps add a small keep-alive entry instead of bloating points
      const { data: existingRows } = await supabase
        .from('stamp_ledger')
        .select('delta')
        .eq('customer_id', upserted.id);
      const currentBal = Array.isArray(existingRows)
        ? existingRows.reduce((s, r) => s + Number(r.delta ?? 0), 0)
        : 0;
      const delta = currentBal === 0 ? d.stamps : 0;

      const { error: lErr } = await supabase.from('stamp_ledger').insert({
        customer_id: upserted.id,
        delta: delta === 0 ? 1 : delta,
        note: delta === 0 ? '[DUMMY] Keep-alive database ping (+1)' : d.note,
      });
      if (lErr) {
        showToast(lErr.message || 'Could not create dummy stamp entry.', true);
        return false;
      }
    }

    await loadCustomersAndLedger();
    showToast('Added [DUMMY] sample data & refreshed database activity.');
    return true;
  };

  const handleRemoveDummyData = async (): Promise<boolean> => {
    const dummyRows = customers.filter(isDummyCustomer);
    const dummyIds = dummyRows.map((c) => c.id);
    const dummyPhones = dummyRows.map((c) => c.phone);

    if (dummyIds.length > 0) {
      const { error: ledErr } = await supabase
        .from('stamp_ledger')
        .delete()
        .in('customer_id', dummyIds);
      if (ledErr) {
        showToast(ledErr.message || 'Could not remove dummy stamp rows.', true);
        return false;
      }
    }

    await supabase.from('stamp_ledger').delete().like('note', '[DUMMY]%');
    if (dummyPhones.length > 0) {
      await supabase.from('pending_claims').delete().in('phone', dummyPhones);
    }

    if (dummyIds.length > 0) {
      const { error: custErr } = await supabase
        .from('customers')
        .delete()
        .in('id', dummyIds);
      if (custErr) {
        showToast(custErr.message || 'Could not remove dummy customers.', true);
        return false;
      }
    }

    // Touch shop_settings.updated_at so removing dummy data also counts as fresh DB activity
    const updatedAt = new Date().toISOString();
    await supabase.from('shop_settings').update({ updated_at: updatedAt }).eq('id', 1);
    setSettings((prev) => ({ ...prev, updated_at: updatedAt }));

    await loadCustomersAndLedger();
    showToast('Removed all [DUMMY] data. Real customers untouched.');
    return true;
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    showToast('Signed out.');
  };

  const handleTestChime = () => {
    unlockAudio();
    playScanChime();
    if (isNativeBridgeAvailable()) {
      void showNativeNotification(
        'Test Scan Alert',
        'Notifications and counter alerts are working!',
      ).then((ok) => {
        showToast(
          ok
            ? 'Test chime & notification sent!'
            : 'Chime played — enable Notification permission in Manage.',
          !ok,
        );
      });
    } else {
      showToast('Test chime played.');
    }
  };

  const daysSinceLastActivity = (() => {
    const timestamps = [
      latestLedgerAt,
      settings.updated_at,
      ...customers.map((c) => c.last_visit_at),
      ...customers.map((c) => c.created_at),
    ]
      .filter((t): t is string => Boolean(t))
      .map((t) => new Date(t).getTime())
      .filter((ms) => Number.isFinite(ms));

    if (timestamps.length === 0) return 0;
    const newest = Math.max(...timestamps);
    return Math.max(0, Math.floor((Date.now() - newest) / 86400000));
  })();

  // Remind owner once per day via Android notification if 5+ days idle
  useEffect(() => {
    if (!session || loadingData || daysSinceLastActivity < 5) return;
    const todayKey = new Date().toISOString().slice(0, 10);
    const storageKey = 'loyalty_keepalive_notif_date';
    try {
      if (window.localStorage.getItem(storageKey) === todayKey) return;
      window.localStorage.setItem(storageKey, todayKey);
    } catch {
      // Ignore storage error
    }
    void showNativeNotification(
      'Keep Your Database Active',
      `No activity for ${daysSinceLastActivity} days. Open Manage to add or remove dummy data so your free Supabase project stays active.`,
      'supabase-keepalive-reminder',
    );
  }, [session, loadingData, daysSinceLastActivity]);

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F0F6FC] p-6">
        <div className="panel-card max-w-sm rounded-2xl p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-[#C02626]" />
          <h1 className="mt-3 font-display text-lg font-extrabold text-[#0F2137]">
            Missing Environment Variables
          </h1>
          <p className="mt-1 text-sm text-[#3B536E]">
            Configure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> before building.
          </p>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div
        className="flex min-h-dvh flex-col items-center justify-center px-6 text-center text-white"
        style={{ background: 'linear-gradient(155deg, #1979D8 0%, #0B5CAD 52%, #062F5F 100%)' }}
      >
        <div className="h-24 w-24 overflow-hidden rounded-[26px] shadow-2xl ring-2 ring-[#F7B94B]/45">
          <img src={appLogo} alt="Chabz Loyalty" className="h-full w-full object-cover" />
        </div>
        <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight">
          {settings.brand_name}
        </h1>
        <p className="mt-1 text-xs font-medium text-sky-100/80">
          Owner Counter &amp; Loyalty Console
        </p>
        <Loader2 className="mt-6 h-5 w-5 animate-spin text-[#F7B94B]" />
      </div>
    );
  }

  if (!session) {
    return <LoginScreen onSignedIn={() => void loadAllData()} />;
  }

  const tabs: Array<{ key: TabKey; label: string; icon: typeof QrCode }> = [
    { key: 'counter', label: 'Counter', icon: QrCode },
    { key: 'customers', label: 'Customers', icon: Users },
    { key: 'rewards', label: 'Rewards', icon: Gift },
    { key: 'sms', label: 'SMS', icon: MessageSquareText },
    { key: 'manage', label: 'Manage', icon: Settings },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-[#F0F6FC]">
      {/* Sticky Top App Header */}
      <header className="safe-pt sticky top-0 z-40 border-b border-[#063263] bg-[#0B5CAD] text-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={appLogo}
              alt=""
              className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-[#F7B94B]/50"
            />
            <div className="min-w-0">
              <h1 className="truncate font-display text-[15px] leading-tight font-extrabold">
                {settings.brand_name}
              </h1>
              <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-sky-100/85">
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    realtimeConnected ? 'bg-[#4ADE80]' : 'bg-[#F7B94B]'
                  }`}
                />
                <span>{realtimeConnected ? 'Live Scan Alerts On' : 'Connecting alerts...'}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTestChime}
            title="Enable and test notification chime"
            aria-label="Test notification chime"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white/12 px-2.5 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5 text-[#F7B94B]" />
            <span className="hidden sm:inline">Test Chime</span>
          </button>
        </div>
      </header>

      {/* 5-Day Supabase Free-Tier Keep-Alive Reminder Banner */}
      {!loadingData && daysSinceLastActivity >= 5 && (
        <div className="border-b border-[#F7B94B]/70 bg-[#FFF8E7] px-3 py-2">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2 text-xs text-[#7A3F0C]">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#B45309]" />
              <span className="truncate font-semibold">
                {daysSinceLastActivity}d idle — add/remove dummy data to keep free DB active.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('manage')}
              className="shrink-0 rounded-lg bg-[#D98A1C] px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer"
            >
              Open
            </button>
          </div>
        </div>
      )}

      {/* Active Across All Tabs: Real-Time Pending Queue + Approval Popup */}
      <ApprovalQueue
        claims={pendingClaims}
        activeClaimId={activeClaimId}
        popupOpen={approvalOpen}
        onSelectClaim={(id) => setActiveClaimId(id)}
        onTogglePopup={(open) => setApprovalOpen(open)}
        onClaimResolved={(id, msg) => void handleClaimResolved(id, msg)}
        onQrRotated={(newToken) => {
          void loadActiveToken();
          if (newToken) {
            showToast(`Active QR rotated (${newToken.slice(-8)}).`);
          }
        }}
        onError={(msg) => showToast(msg, true)}
      />

      {/* Active Tab Content */}
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-4 pb-28 sm:px-5">
        {activeTab === 'counter' && (
          <CounterTab
            settings={settings}
            rewards={rewards}
            activeToken={activeToken}
            customers={customers}
            todayLedger={todayLedger}
            loading={loadingData}
            onRotateQr={handleRotateQr}
            onVoidEntry={handleVoidEntry}
            onOpenRewards={() => setActiveTab('rewards')}
            onOpenManage={() => setActiveTab('manage')}
            onNotify={showToast}
          />
        )}

        {activeTab === 'customers' && (
          <CustomersTab
            customers={customers}
            rewards={rewards}
            onManualStamp={handleManualStamp}
            onRedeemReward={handleRedeemReward}
            onDeleteCustomer={handleDeleteCustomer}
          />
        )}

        {activeTab === 'rewards' && (
          <RewardsTab
            rewards={rewards}
            onAddReward={handleAddReward}
            onUpdateReward={handleUpdateReward}
            onDeleteReward={handleDeleteReward}
            onLoadSampleRewards={handleLoadSampleRewards}
          />
        )}

        {activeTab === 'sms' && (
          <SmsQueueTab
            settings={settings}
            customers={customers}
            rewards={rewards}
            permissions={permissions}
            onRequestSmsPermission={() => handleRequestPermission('sms')}
            onMarkSent={handleMarkSmsSent}
            onNotify={showToast}
          />
        )}

        {activeTab === 'manage' && (
          <ManageTab
            ownerEmail={session.user.email || 'Owner'}
            settings={settings}
            rewards={rewards}
            customers={customers}
            blockedClients={blockedClients}
            daysSinceLastActivity={daysSinceLastActivity}
            permissions={permissions}
            onRequestPermission={handleRequestPermission}
            onSaveSettings={handleSaveSettings}
            onAddDummyData={handleAddDummyData}
            onRemoveDummyData={handleRemoveDummyData}
            onOpenRewards={() => setActiveTab('rewards')}
            onUnblockClient={handleUnblockClient}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className={`fixed right-4 bottom-20 left-4 z-50 mx-auto flex max-w-md items-center justify-between gap-2.5 rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl ${
            toast.isError ? 'bg-[#C02626] text-white' : 'bg-[#0F2137] text-white'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            {toast.isError ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-200" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4ADE80]" />
            )}
            <span className="truncate">{toast.message}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="shrink-0 rounded-lg p-1 text-white/75 hover:bg-white/10 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Thumb-Friendly Bottom Tab Bar */}
      <nav
        aria-label="Owner dashboard navigation"
        className="safe-pb fixed right-0 bottom-0 left-0 z-40 border-t border-[#D6E3F0] bg-white/95 backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5 px-0.5 pt-1.5 pb-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[10.5px] font-bold transition cursor-pointer ${
                  active ? 'text-[#0B5CAD]' : 'text-[#647D99] hover:text-[#0F2137]'
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                    active ? 'bg-[#EAF3FC]' : ''
                  }`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
