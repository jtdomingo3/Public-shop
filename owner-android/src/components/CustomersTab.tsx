import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Gift,
  Loader2,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { CustomerWithBalance, RewardItem } from '../lib/supabase';
import {
  formatDateTime,
  formatPhoneDisplay,
  getNextRewardInfo,
  isValidPhMobile,
  normalizePhone,
} from '../lib/format';

interface CustomersTabProps {
  customers: CustomerWithBalance[];
  rewards: RewardItem[];
  onManualStamp: (input: {
    phone: string;
    fullName: string;
    stamps: number;
    note: string;
  }) => Promise<boolean>;
  onRedeemReward: (customer: CustomerWithBalance, reward: RewardItem) => Promise<boolean>;
}

export function CustomersTab({
  customers,
  rewards,
  onManualStamp,
  onRedeemReward,
}: CustomersTabProps) {
  const [query, setQuery] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [stamps, setStamps] = useState(1);
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [redeemTarget, setRedeemTarget] = useState<CustomerWithBalance | null>(null);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [quickBusyId, setQuickBusyId] = useState<string | null>(null);

  const activeRewards = useMemo(
    () => [...rewards].filter((r) => r.is_active).sort((a, b) => a.stamps_required - b.stamps_required),
    [rewards],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    const normQ = normalizePhone(q).toLowerCase();
    return customers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (normQ && c.phone.toLowerCase().includes(normQ)),
    );
  }, [customers, query]);

  const openManualModal = (prefill?: CustomerWithBalance) => {
    setFormError(null);
    setPhone(prefill?.phone || '');
    setFullName(prefill?.full_name || '');
    setStamps(1);
    setNote('');
    setManualOpen(true);
  };

  const handlePhoneChange = (value: string) => {
    setPhone(value);
    const norm = normalizePhone(value);
    const match = customers.find((c) => normalizePhone(c.phone) === norm);
    if (match && !fullName.trim()) {
      setFullName(match.full_name);
    }
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const normPhone = normalizePhone(phone);
    const trimmedName = fullName.trim();

    if (!isValidPhMobile(normPhone)) {
      setFormError('Enter a valid PH mobile number (e.g. 0917 123 4567).');
      return;
    }
    if (trimmedName.length < 2) {
      setFormError('Enter the customer full name.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onManualStamp({
        phone: normPhone,
        fullName: trimmedName,
        stamps: Math.max(1, Math.min(50, Math.floor(stamps))),
        note: note.trim() || 'Manual counter stamp',
      });
      if (ok) {
        setManualOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickPlusOne = async (customer: CustomerWithBalance) => {
    if (quickBusyId) return;
    setQuickBusyId(customer.id);
    try {
      await onManualStamp({
        phone: customer.phone,
        fullName: customer.full_name,
        stamps: 1,
        note: 'Manual +1 stamp',
      });
    } finally {
      setQuickBusyId(null);
    }
  };

  const handleRedeem = async (reward: RewardItem) => {
    if (!redeemTarget || redeemingId) return;
    setRedeemingId(reward.id);
    try {
      const ok = await onRedeemReward(redeemTarget, reward);
      if (ok) {
        setRedeemTarget(null);
      }
    } finally {
      setRedeemingId(null);
    }
  };

  const eligibleRewards = redeemTarget
    ? activeRewards.filter((r) => r.stamps_required <= redeemTarget.balance)
    : [];

  return (
    <div className="space-y-4">
      <section className="panel-card rounded-[24px] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6F2ED] text-[#0F5A43]">
              <Users className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#151916]">Customers</h2>
              <p className="tabular-nums text-xs text-[#6C766E]">
                {customers.length} total registered
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openManualModal()}
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer"
          >
            <UserPlus className="h-4 w-4 text-[#F5B041]" />
            <span>+ Manual Stamp</span>
          </button>
        </div>

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6C766E]" />
          <input
            type="search"
            placeholder="Search by name or mobile number..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-xl border border-[#C2C8BE] bg-[#F9FAF8] py-3 pr-4 pl-10 text-sm font-medium text-[#151916] placeholder:text-[#98A19A] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#C2C8BE] bg-[#F9FAF8] px-4 py-8 text-center text-sm text-[#6C766E]">
            {customers.length === 0
              ? 'No customers yet. Add one manually or wait for your first QR scan.'
              : 'No customers match your search.'}
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#DDE1DA]">
            {filtered.map((cust) => {
              const rewardInfo = getNextRewardInfo(cust.balance, activeRewards);
              const hasEligible = rewardInfo.unlockedReward !== null;
              return (
                <li key={cust.id} className="flex flex-col gap-3 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl tabular-nums ${
                        hasEligible
                          ? 'bg-[#FEF6E6] text-[#B54708] ring-1 ring-[#F5B041]'
                          : 'bg-[#E6F2ED] text-[#0F5A43]'
                      }`}
                    >
                      <span className="font-display text-lg leading-none font-extrabold">
                        {cust.balance}
                      </span>
                      <span className="text-[9px] font-bold tracking-wider uppercase">pts</span>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-display text-[15px] font-bold text-[#151916]">
                        {cust.full_name}
                      </div>
                      <div className="font-mono text-xs text-[#475049]">
                        {formatPhoneDisplay(cust.phone)}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6C766E]">
                        <span>Last visit: {formatDateTime(cust.last_visit_at)}</span>
                        {rewardInfo.unlockedReward ? (
                          <span className="rounded-full bg-[#FEF6E6] px-2 py-0.5 text-[10px] font-bold text-[#B54708]">
                            Ready: {rewardInfo.unlockedReward.title}
                          </span>
                        ) : rewardInfo.nextReward ? (
                          <span className="rounded-full bg-[#E6F2ED] px-2 py-0.5 text-[10px] font-bold text-[#0F5A43]">
                            Next: {rewardInfo.nextReward.title} ({rewardInfo.remaining} more)
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={quickBusyId !== null}
                      onClick={() => handleQuickPlusOne(cust)}
                      className="btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                    >
                      {quickBusyId === cust.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5 text-[#0F5A43]" />
                      )}
                      <span>+1</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRedeemTarget(cust)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                        hasEligible
                          ? 'bg-[#D98A1C] text-white hover:bg-[#B87010]'
                          : 'border border-[#C2C8BE] bg-white text-[#475049] hover:bg-[#ECEEE9]'
                      }`}
                    >
                      <Gift className="h-3.5 w-3.5" />
                      <span>Redeem</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Manual Stamp / Add Customer Modal */}
      {manualOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0D1A15]/60 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-md rounded-[24px] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold text-[#151916]">
                Manual Stamp / Add Customer
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setManualOpen(false)}
                className="rounded-xl p-1.5 text-[#6C766E] hover:bg-[#ECEEE9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-[#6C766E]">
              For walk-ins without mobile data. Creates or updates the customer record automatically.
            </p>

            <form onSubmit={handleManualSubmit} className="mt-4 space-y-3.5">
              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEF3F2] px-3 py-2 text-xs font-medium text-[#B42318]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold tracking-wide text-[#475049] uppercase">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  placeholder="0917 123 4567"
                  value={phone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm font-medium text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold tracking-wide text-[#475049] uppercase">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="Maria Santos"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm font-medium text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold tracking-wide text-[#475049] uppercase">
                  Stamps to Add
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStamps(preset)}
                      className={`tabular-nums rounded-xl border py-2 text-sm font-extrabold cursor-pointer ${
                        stamps === preset
                          ? 'border-[#0F5A43] bg-[#0F5A43] text-white'
                          : 'border-[#C2C8BE] bg-white text-[#151916]'
                      }`}
                    >
                      +{preset}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={stamps}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      setStamps(Number.isFinite(v) ? Math.max(1, Math.min(50, v)) : 1);
                    }}
                    className="rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] text-center tabular-nums text-sm font-extrabold text-[#151916] focus:border-[#0F5A43] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold tracking-wide text-[#475049] uppercase">
                  Note (optional)
                </label>
                <input
                  type="text"
                  placeholder="Manual counter stamp"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm font-medium text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="btn-secondary flex-1 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Add +{stamps}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Redeem Reward Modal */}
      {redeemTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0D1A15]/60 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-md rounded-[24px] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-extrabold text-[#151916]">
                  Redeem Reward
                </h3>
                <p className="mt-0.5 text-xs text-[#6C766E]">
                  {redeemTarget.full_name} •{' '}
                  <strong className="tabular-nums text-[#0F5A43]">
                    {redeemTarget.balance} stamps available
                  </strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setRedeemTarget(null)}
                className="rounded-xl p-1.5 text-[#6C766E] hover:bg-[#ECEEE9] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {eligibleRewards.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-dashed border-[#C2C8BE] bg-[#F9FAF8] p-5 text-center">
                <Gift className="mx-auto h-6 w-6 text-[#98A19A]" />
                <p className="mt-2 text-sm font-semibold text-[#475049]">
                  No rewards unlocked yet
                </p>
                <p className="mt-1 text-xs text-[#6C766E]">
                  {activeRewards.length === 0
                    ? 'Add active rewards in the Manage tab first.'
                    : `Needs at least ${activeRewards[0].stamps_required} stamps for "${activeRewards[0].title}".`}
                </p>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {eligibleRewards.map((reward) => (
                  <li
                    key={reward.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#F5B041]/60 bg-[#FEF6E6] p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-[#151916]">
                        {reward.title}
                      </div>
                      <div className="tabular-nums text-xs font-semibold text-[#B54708]">
                        Deducts {reward.stamps_required} stamps
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={redeemingId !== null}
                      onClick={() => handleRedeem(reward)}
                      className="btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
                    >
                      {redeemingId === reward.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>Confirm</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={() => setRedeemTarget(null)}
              className="btn-secondary mt-5 w-full rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
