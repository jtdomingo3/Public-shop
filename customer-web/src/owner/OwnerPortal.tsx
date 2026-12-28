import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Gift,
  Loader2,
  LogOut,
  MessageSquareText,
  QrCode,
  Settings,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import appLogo from '../assets/app-logo.png';
import {
  DEFAULT_SHOP_SETTINGS,
  DUMMY_CUSTOMERS,
  SAMPLE_LAUNDRY_REWARDS,
  isDummyCustomer,
  isSupabaseConfigured,
  ownerSupabase,
  type BlockedClientRow,
  type CustomerRow,
  type CustomerWithBalance,
  type PendingClaimRow,
  type QrTokenRow,
  type RewardItem,
  type ShopSettings,
  type StampLedgerRow,
} from './lib/ownerTypes';
import { playScanChime, unlockAudio } from './lib/platform';
import { LoginScreen } from './components/LoginScreen';
import { ApprovalQueue } from './components/ApprovalQueue';
import { CounterTab } from './components/CounterTab';
import { CustomersTab } from './components/CustomersTab';
import { RewardsTab } from './components/RewardsTab';
import { SmsQueueTab } from './components/SmsQueueTab';
import { ManageTab } from './components/ManageTab';

type TabKey = 'counter' | 'customers' | 'rewards' | 'sms' | 'manage';

interface OwnerPortalProps {
  onBackToSite: () => void;
}

export default function OwnerPortal({ onBackToSite }: OwnerPortalProps) {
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
  const [latestLedgerAt, setLatestLedgerAt] = useState<string | null>(null);

  const [pendingClaims, setPendingClaims] = useState<PendingClaimRow[]>([]);
  const [activeClaimId, setActiveClaimId] = useState<string | null>(null);
  const [approvalOpen, setApprovalOpen] = useState(false);

  const [toast, setToast] = useState<{ id: number; message: string; isError: boolean } | null>(null);
  const seenClaimIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, isError = false) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, isError });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  useEffect(() => {
    document.title = 'Owner Console — CHABZ LAUNDRY SHOP';
    if (!isSupabaseConfigured) {
      setAuthReady(true);
      return;
    }

    ownerSupabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setAuthReady(true);
    });

    const { data: listener } = ownerSupabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      setAuthReady(true);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const onInteract = () => unlockAudio();
    window.addEventListener('pointerdown', onInteract, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onInteract);
  }, []);

  const fetchPendingClaims = useCallback(async (chimeForNew: boolean) => {
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data, error } = await ownerSupabase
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
        if (chimeForNew) playScanChime();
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
      ownerSupabase.from('customers').select('*').order('last_visit_at', { ascending: false, nullsFirst: false }),
      ownerSupabase.from('stamp_ledger').select('customer_id, delta, created_at').order('created_at', { ascending: false }),
      ownerSupabase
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
      setCustomers(
        (customersRes.data as CustomerRow[]).map((c) => ({
          ...c,
          balance: balances.get(c.id) ?? 0,
        })),
      );
    }
    if (!todayRes.error && Array.isArray(todayRes.data)) {
      setTodayLedger(todayRes.data as StampLedgerRow[]);
    }
  }, []);

  const loadActiveToken = useCallback(async () => {
    const { data, error } = await ownerSupabase
      .from('qr_tokens')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!error) setActiveToken((data as QrTokenRow | null) ?? null);
  }, []);

  const loadAllData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [settingsRes, rewardsRes, blockedRes] = await Promise.all([
        ownerSupabase.from('shop_settings').select('*').eq('id', 1).maybeSingle(),
        ownerSupabase.from('rewards').select('*').order('stamps_required', { ascending: true }),
        ownerSupabase.from('blocked_clients').select('*').order('created_at', { ascending: false }),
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
      if (!rewardsRes.error && Array.isArray(rewardsRes.data)) setRewards(rewardsRes.data as RewardItem[]);
      if (!blockedRes.error && Array.isArray(blockedRes.data)) setBlockedClients(blockedRes.data as BlockedClientRow[]);
    } finally {
      setLoadingData(false);
    }
  }, [fetchPendingClaims, loadActiveToken, loadCustomersAndLedger]);

  useEffect(() => {
    if (!session) {
      seenClaimIdsRef.current.clear();
      setPendingClaims([]);
      setRealtimeConnected(false);
      return;
    }

    void loadAllData();

    const channel = ownerSupabase
      .channel('web-owner-pending-claims')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pending_claims' }, (payload) => {
        const incoming = payload.new as PendingClaimRow;
        if (!incoming?.id || incoming.status !== 'pending') return;
        if (seenClaimIdsRef.current.has(incoming.id)) return;
        seenClaimIdsRef.current.add(incoming.id);
        setPendingClaims((prev) => (prev.some((p) => p.id === incoming.id) ? prev : [...prev, incoming]));
        setActiveClaimId((prev) => prev || incoming.id);
        setApprovalOpen(true);
        playScanChime();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'pending_claims' }, (payload) => {
        const updated = payload.new as PendingClaimRow;
        if (!updated?.id || updated.status === 'pending') return;
        setPendingClaims((prev) => {
          const next = prev.filter((p) => p.id !== updated.id);
          if (next.length === 0) setApprovalOpen(false);
          return next;
        });
      })
      .subscribe((status) => setRealtimeConnected(status === 'SUBSCRIBED'));

    const pollId = window.setInterval(() => void fetchPendingClaims(true), 4000);
    return () => {
      window.clearInterval(pollId);
      void ownerSupabase.removeChannel(channel);
    };
  }, [session, loadAllData, fetchPendingClaims]);

  const handleClaimResolved = async (claimId: string, msg: string) => {
    setPendingClaims((prev) => {
      const next = prev.filter((c) => c.id !== claimId);
      setActiveClaimId(next[0]?.id ?? null);
      if (next.length === 0) setApprovalOpen(false);
      return next;
    });
    showToast(msg);
    const [, blockedRes] = await Promise.all([
      loadCustomersAndLedger(),
      ownerSupabase.from('blocked_clients').select('*').order('created_at', { ascending: false }),
    ]);
    if (!blockedRes.error && Array.isArray(blockedRes.data)) setBlockedClients(blockedRes.data as BlockedClientRow[]);
  };

  const handleRotateQr = async () => {
    const { data, error } = await ownerSupabase.rpc('rotate_qr_token');
    if (error) return showToast(error.message || 'Could not rotate QR.', true);
    await loadActiveToken();
    showToast(data ? `QR rotated (${String(data).slice(-8)}).` : 'QR rotated.');
  };

  const handleVoidEntry = async (entry: StampLedgerRow) => {
    const { error } = await ownerSupabase
      .from('stamp_ledger')
      .insert({ customer_id: entry.customer_id, delta: -1, note: 'Voided stamp' });
    if (error) return showToast(error.message || 'Could not void stamp.', true);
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
  }) => {
    const { data: customer, error: uErr } = await ownerSupabase
      .from('customers')
      .upsert({ phone, full_name: fullName, last_visit_at: new Date().toISOString() }, { onConflict: 'phone' })
      .select('id')
      .single();
    if (uErr || !customer?.id) {
      showToast(uErr?.message || 'Could not save customer.', true);
      return false;
    }
    const { error: lErr } = await ownerSupabase
      .from('stamp_ledger')
      .insert({ customer_id: customer.id, delta: stamps, note });
    if (lErr) {
      showToast(lErr.message || 'Could not add stamps.', true);
      return false;
    }
    await loadCustomersAndLedger();
    showToast(`Added +${stamps} ${stamps === 1 ? 'stamp' : 'stamps'} for ${fullName}.`);
    return true;
  };

  const handleRedeemReward = async (customer: CustomerWithBalance, reward: RewardItem) => {
    const { error } = await ownerSupabase.from('stamp_ledger').insert({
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

  const handleDeleteCustomer = async (customer: CustomerWithBalance) => {
    const { error: ledErr } = await ownerSupabase.from('stamp_ledger').delete().eq('customer_id', customer.id);
    if (ledErr) {
      showToast(ledErr.message || 'Could not clear customer stamps.', true);
      return false;
    }
    await ownerSupabase.from('pending_claims').delete().eq('phone', customer.phone);
    const { error: custErr } = await ownerSupabase.from('customers').delete().eq('id', customer.id);
    if (custErr) {
      showToast(custErr.message || 'Could not delete customer.', true);
      return false;
    }
    await loadCustomersAndLedger();
    showToast(`Deleted ${customer.full_name}.`);
    return true;
  };

  const handleMarkSmsSent = async (customerId: string) => {
    const nowIso = new Date().toISOString();
    const { error } = await ownerSupabase.from('customers').update({ last_nudged_at: nowIso }).eq('id', customerId);
    if (error) {
      showToast(error.message || 'Could not update SMS status.', true);
      return false;
    }
    setCustomers((prev) => prev.map((c) => (c.id === customerId ? { ...c, last_nudged_at: nowIso } : c)));
    showToast('Marked SMS as sent.');
    return true;
  };

  const handleSaveSettings = async (patch: Partial<ShopSettings>) => {
    const updatedAt = new Date().toISOString();
    const { error } = await ownerSupabase.from('shop_settings').update({ ...patch, updated_at: updatedAt }).eq('id', 1);
    if (error) {
      showToast(error.message || 'Could not save settings.', true);
      return false;
    }
    setSettings((prev) => ({ ...prev, ...patch, updated_at: updatedAt }));
    showToast('Shop settings saved.');
    return true;
  };

  const handleAddReward = async (input: { stamps_required: number; title: string; description: string }) => {
    const { data, error } = await ownerSupabase
      .from('rewards')
      .insert({ ...input, description: input.description || null, is_active: true })
      .select('*')
      .single();
    if (error || !data) {
      showToast(error?.message || 'Could not add reward.', true);
      return false;
    }
    setRewards((prev) => [...prev, data as RewardItem]);
    showToast(`Added "${input.title}".`);
    return true;
  };

  const handleUpdateReward = async (id: string, patch: Partial<RewardItem>) => {
    const { error } = await ownerSupabase.from('rewards').update(patch).eq('id', id);
    if (error) {
      showToast(error.message || 'Could not update reward.', true);
      return false;
    }
    setRewards((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    showToast('Reward updated.');
    return true;
  };

  const handleDeleteReward = async (id: string) => {
    const { error } = await ownerSupabase.from('rewards').delete().eq('id', id);
    if (error) {
      showToast(error.message || 'Could not delete reward.', true);
      return false;
    }
    setRewards((prev) => prev.filter((r) => r.id !== id));
    showToast('Reward deleted.');
    return true;
  };

  const handleLoadSampleRewards = async () => {
    const { data, error } = await ownerSupabase
      .from('rewards')
      .insert(SAMPLE_LAUNDRY_REWARDS.map((r) => ({ ...r, is_active: true })))
      .select('*');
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

  const handleUnblockClient = async (id: string) => {
    const { error } = await ownerSupabase.from('blocked_clients').delete().eq('id', id);
    if (error) {
      showToast(error.message || 'Could not unblock client.', true);
      return false;
    }
    setBlockedClients((prev) => prev.filter((b) => b.id !== id));
    showToast('Client unblocked.');
    return true;
  };

  const handleAddDummyData = async () => {
    const now = Date.now();
    for (const d of DUMMY_CUSTOMERS) {
      const visitIso = new Date(now - d.daysAgo * 86400000).toISOString();
      const { data: upserted, error: uErr } = await ownerSupabase
        .from('customers')
        .upsert({ phone: d.phone, full_name: d.full_name, last_visit_at: visitIso }, { onConflict: 'phone' })
        .select('id')
        .single();
      if (uErr || !upserted?.id) {
        showToast(uErr?.message || 'Could not create dummy customer.', true);
        return false;
      }
      const { data: existingRows } = await ownerSupabase.from('stamp_ledger').select('delta').eq('customer_id', upserted.id);
      const currentBal = Array.isArray(existingRows)
        ? existingRows.reduce((s, r) => s + Number(r.delta ?? 0), 0)
        : 0;
      const { error: lErr } = await ownerSupabase.from('stamp_ledger').insert({
        customer_id: upserted.id,
        delta: currentBal === 0 ? d.stamps : 1,
        note: currentBal === 0 ? d.note : '[DUMMY] Keep-alive database ping (+1)',
      });
      if (lErr) {
        showToast(lErr.message || 'Could not add dummy stamp.', true);
        return false;
      }
    }
    await loadCustomersAndLedger();
    showToast('Added [DUMMY] sample data.');
    return true;
  };

  const handleRemoveDummyData = async () => {
    const dummyRows = customers.filter(isDummyCustomer);
    const dummyIds = dummyRows.map((c) => c.id);
    const dummyPhones = dummyRows.map((c) => c.phone);
    if (dummyIds.length > 0) await ownerSupabase.from('stamp_ledger').delete().in('customer_id', dummyIds);
    await ownerSupabase.from('stamp_ledger').delete().like('note', '[DUMMY]%');
    if (dummyPhones.length > 0) await ownerSupabase.from('pending_claims').delete().in('phone', dummyPhones);
    if (dummyIds.length > 0) await ownerSupabase.from('customers').delete().in('id', dummyIds);
    const updatedAt = new Date().toISOString();
    await ownerSupabase.from('shop_settings').update({ updated_at: updatedAt }).eq('id', 1);
    setSettings((prev) => ({ ...prev, updated_at: updatedAt }));
    await loadCustomersAndLedger();
    showToast('Removed all [DUMMY] data.');
    return true;
  };

  const handleSignOut = async () => {
    await ownerSupabase.auth.signOut();
    setSession(null);
    showToast('Signed out.');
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
    return Math.max(0, Math.floor((Date.now() - Math.max(...timestamps)) / 86400000));
  })();

  if (!authReady) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F0F6FC]">
        <Loader2 className="h-7 w-7 animate-spin text-[#0B5CAD]" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={onBackToSite}
          className="fixed top-4 left-4 z-10 inline-flex items-center gap-1.5 rounded-xl border border-[#B6CBE2] bg-white px-3.5 py-2 text-xs font-bold text-[#0B5CAD] shadow-xs hover:bg-[#EAF3FC] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Customer Site</span>
        </button>
        <LoginScreen onSignedIn={() => void loadAllData()} />
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; icon: typeof QrCode }> = [
    { key: 'counter', label: 'Counter QR', icon: QrCode },
    { key: 'customers', label: 'Customers', icon: Users },
    { key: 'rewards', label: 'Rewards', icon: Gift },
    { key: 'sms', label: 'SMS Queue', icon: MessageSquareText },
    { key: 'manage', label: 'Manage', icon: Settings },
  ];

  return (
    <div className="flex min-h-dvh bg-[#F0F6FC]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#D6E3F0] bg-white lg:sticky lg:top-0 lg:flex lg:h-dvh">
        <div
          className="p-5 text-white"
          style={{ background: 'linear-gradient(150deg, #1676D4 0%, #0A4E94 65%, #062F5F 100%)' }}
        >
          <div className="flex items-center gap-3">
            <img src={appLogo} alt="" className="h-10 w-10 rounded-xl object-cover ring-1 ring-[#F7B94B]/55" />
            <div className="min-w-0">
              <h1 className="truncate font-display text-sm font-extrabold">{settings.brand_name}</h1>
              <div className="flex items-center gap-1.5 text-[10.5px] text-sky-100/90">
                <span className={`inline-block h-1.5 w-1.5 rounded-full ${realtimeConnected ? 'bg-[#4ADE80]' : 'bg-[#F7B94B]'}`} />
                <span>{realtimeConnected ? 'Live Scan Alerts' : 'Connecting...'}</span>
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold transition cursor-pointer ${
                  active ? 'bg-[#EAF3FC] text-[#0B5CAD]' : 'text-[#3B536E] hover:bg-[#F5F9FF]'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-[#D6E3F0] p-3">
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              playScanChime();
              showToast('Test chime played.');
            }}
            className="flex w-full items-center gap-2 rounded-xl bg-[#F5F9FF] px-3 py-2 text-xs font-bold text-[#0B5CAD] hover:bg-[#E6EFF9] cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Test Alert Chime</span>
          </button>
          <button
            type="button"
            onClick={onBackToSite}
            className="flex w-full items-center gap-2 rounded-xl border border-[#D6E3F0] bg-white px-3 py-2 text-xs font-bold text-[#3B536E] hover:bg-[#F5F9FF] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Customer Website</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-[#C02626] hover:bg-[#FEF2F2] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header */}
        <header className="sticky top-0 z-40 border-b border-[#063263] bg-[#0B5CAD] text-white shadow-sm lg:hidden">
          <div className="flex h-14 items-center justify-between gap-2 px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <img src={appLogo} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-[#F7B94B]/50" />
              <div className="min-w-0">
                <h1 className="truncate font-display text-sm font-extrabold">{settings.brand_name}</h1>
                <div className="flex items-center gap-1.5 text-[10px] text-sky-100/85">
                  <span className={`inline-block h-1.5 w-1.5 rounded-full ${realtimeConnected ? 'bg-[#4ADE80]' : 'bg-[#F7B94B]'}`} />
                  <span>{realtimeConnected ? 'Live Scan Alerts On' : 'Connecting...'}</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onBackToSite}
              className="rounded-xl bg-white/12 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer"
            >
              Site
            </button>
          </div>
        </header>

        {!loadingData && daysSinceLastActivity >= 5 && (
          <div className="border-b border-[#F7B94B]/70 bg-[#FFF8E7] px-4 py-2">
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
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

        <ApprovalQueue
          claims={pendingClaims}
          activeClaimId={activeClaimId}
          popupOpen={approvalOpen}
          onSelectClaim={setActiveClaimId}
          onTogglePopup={setApprovalOpen}
          onClaimResolved={(id, msg) => void handleClaimResolved(id, msg)}
          onQrRotated={(t) => {
            void loadActiveToken();
            if (t) showToast(`QR rotated (${t.slice(-8)}).`);
          }}
          onError={(msg) => showToast(msg, true)}
        />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:py-7">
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
              permissions={null}
              onRequestSmsPermission={async () => null}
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
              permissions={null}
              onRequestPermission={async () => null}
              onSaveSettings={handleSaveSettings}
              onAddDummyData={handleAddDummyData}
              onRemoveDummyData={handleRemoveDummyData}
              onOpenRewards={() => setActiveTab('rewards')}
              onUnblockClient={handleUnblockClient}
              onSignOut={handleSignOut}
            />
          )}
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav className="fixed right-0 bottom-0 left-0 z-40 border-t border-[#D6E3F0] bg-white/95 backdrop-blur-md lg:hidden">
          <div className="grid grid-cols-5 px-0.5 pt-1.5 pb-2">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex flex-col items-center gap-1 rounded-xl py-1.5 text-[10.5px] font-bold cursor-pointer ${
                    active ? 'text-[#0B5CAD]' : 'text-[#647D99]'
                  }`}
                >
                  <span className={`flex h-7 w-10 items-center justify-center rounded-full ${active ? 'bg-[#EAF3FC]' : ''}`}>
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  <span>{tab.label.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {toast && (
        <div
          key={toast.id}
          role="status"
          className={`fixed right-4 bottom-20 left-4 z-50 mx-auto flex max-w-md items-center justify-between gap-2.5 rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl lg:bottom-6 ${
            toast.isError ? 'bg-[#C02626] text-white' : 'bg-[#0F2137] text-white'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            {toast.isError ? <AlertCircle className="h-4 w-4 shrink-0 text-red-200" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4ADE80]" />}
            <span className="truncate">{toast.message}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="rounded-lg p-1 text-white/75 hover:bg-white/10 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
