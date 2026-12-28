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
  SAMPLE_LAUNDRY_REWARDS,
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

  const [toast, setToast] = useState<ToastState | null>(null);
  const seenClaimIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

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

    let hasBrandNew = false;
    for (const row of rows) {
      if (!seenClaimIdsRef.current.has(row.id)) {
        seenClaimIdsRef.current.add(row.id);
        hasBrandNew = true;
      }
    }

    setPendingClaims(rows);
    if (rows.length > 0) {
      setActiveClaimId((prev) => (prev && rows.some((r) => r.id === prev) ? prev : rows[0].id));
      if (hasBrandNew) {
        setApprovalOpen(true);
        if (chimeForNew) {
          playScanChime();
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
      supabase.from('stamp_ledger').select('customer_id, delta'),
      supabase
        .from('stamp_ledger')
        .select('*')
        .gte('created_at', startOfToday.toISOString())
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    const balances = new Map<string, number>();
    if (!allLedgerRes.error && Array.isArray(allLedgerRes.data)) {
      for (const row of allLedgerRes.data as Array<{ customer_id: string; delta: number }>) {
        balances.set(row.customer_id, (balances.get(row.customer_id) ?? 0) + Number(row.delta ?? 0));
      }
    }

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
        fetchPendingClaims(false),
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

    return () => {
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

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    showToast('Signed out.');
  };

  const handleTestChime = () => {
    unlockAudio();
    playScanChime();
    showToast('Test chime played.');
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F5F3] p-6">
        <div className="panel-card max-w-sm rounded-2xl p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-[#B42318]" />
          <h1 className="mt-3 font-display text-lg font-extrabold text-[#151916]">
            Missing Environment Variables
          </h1>
          <p className="mt-1 text-sm text-[#475049]">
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
        style={{ background: 'linear-gradient(155deg, #146E52 0%, #0F5A43 52%, #073124 100%)' }}
      >
        <div className="h-24 w-24 overflow-hidden rounded-[26px] shadow-2xl ring-2 ring-[#F5B041]/45">
          <img src={appLogo} alt="Chabz Loyalty" className="h-full w-full object-cover" />
        </div>
        <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight">
          {settings.brand_name}
        </h1>
        <p className="mt-1 text-xs font-medium text-emerald-100/80">
          Owner Counter &amp; Loyalty Console
        </p>
        <Loader2 className="mt-6 h-5 w-5 animate-spin text-[#F5B041]" />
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
    <div className="flex min-h-dvh flex-col bg-[#F4F5F3]">
      {/* Sticky Top App Header */}
      <header className="safe-pt sticky top-0 z-40 border-b border-[#093B2C] bg-[#0F5A43] text-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={appLogo}
              alt=""
              className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-[#F5B041]/50"
            />
            <div className="min-w-0">
              <h1 className="truncate font-display text-[15px] leading-tight font-extrabold">
                {settings.brand_name}
              </h1>
              <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-emerald-100/85">
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    realtimeConnected ? 'bg-[#4ADE80]' : 'bg-[#F5B041]'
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
            <Volume2 className="h-3.5 w-3.5 text-[#F5B041]" />
            <span className="hidden sm:inline">Test Chime</span>
          </button>
        </div>
      </header>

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
            onNotify={showToast}
          />
        )}

        {activeTab === 'customers' && (
          <CustomersTab
            customers={customers}
            rewards={rewards}
            onManualStamp={handleManualStamp}
            onRedeemReward={handleRedeemReward}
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
            onMarkSent={handleMarkSmsSent}
          />
        )}

        {activeTab === 'manage' && (
          <ManageTab
            ownerEmail={session.user.email || 'Owner'}
            settings={settings}
            rewards={rewards}
            blockedClients={blockedClients}
            onSaveSettings={handleSaveSettings}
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
            toast.isError ? 'bg-[#B42318] text-white' : 'bg-[#151916] text-white'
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
        className="safe-pb fixed right-0 bottom-0 left-0 z-40 border-t border-[#DDE1DA] bg-white/95 backdrop-blur-md"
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
                  active ? 'text-[#0F5A43]' : 'text-[#6C766E] hover:text-[#151916]'
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                    active ? 'bg-[#E6F2ED]' : ''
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
