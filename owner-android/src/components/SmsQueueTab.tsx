import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
} from 'lucide-react';
import type { CustomerWithBalance, RewardItem, ShopSettings } from '../lib/supabase';
import {
  daysSince,
  formatDateShort,
  formatPhoneDisplay,
  getNextRewardInfo,
  renderSmsMessage,
} from '../lib/format';
import { launchSmsApp } from '../lib/platform';

type SmsFilter = 'inactive' | 'almost' | 'all';

interface SmsQueueTabProps {
  settings: ShopSettings;
  customers: CustomerWithBalance[];
  rewards: RewardItem[];
  onMarkSent: (customerId: string) => Promise<boolean>;
}

export function SmsQueueTab({
  settings,
  customers,
  rewards,
  onMarkSent,
}: SmsQueueTabProps) {
  const [filter, setFilter] = useState<SmsFilter>('inactive');
  const [hideRecentlyTexted, setHideRecentlyTexted] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pendingConfirm, setPendingConfirm] = useState<CustomerWithBalance | null>(null);
  const [markingSent, setMarkingSent] = useState(false);

  const visibleByNudge = useMemo(() => {
    if (!hideRecentlyTexted) return customers;
    return customers.filter((c) => daysSince(c.last_nudged_at) >= 14);
  }, [customers, hideRecentlyTexted]);

  const counts = useMemo(() => {
    const inactive = visibleByNudge.filter((c) => daysSince(c.last_visit_at) >= 14).length;
    const almost = visibleByNudge.filter((c) => {
      const info = getNextRewardInfo(c.balance, rewards);
      return info.nextReward !== null && info.remaining >= 1 && info.remaining <= 2;
    }).length;
    return { inactive, almost, all: visibleByNudge.length };
  }, [visibleByNudge, rewards]);

  const filteredList = useMemo(() => {
    if (filter === 'inactive') {
      return visibleByNudge.filter((c) => daysSince(c.last_visit_at) >= 14);
    }
    if (filter === 'almost') {
      return visibleByNudge.filter((c) => {
        const info = getNextRewardInfo(c.balance, rewards);
        return info.nextReward !== null && info.remaining >= 1 && info.remaining <= 2;
      });
    }
    return visibleByNudge;
  }, [filter, visibleByNudge, rewards]);

  const getDefaultDraft = (customer: CustomerWithBalance) =>
    renderSmsMessage(settings.sms_template, {
      name: customer.full_name,
      totalStamps: customer.balance,
      brandName: settings.brand_name,
      rewards,
    });

  const handleSendSms = (customer: CustomerWithBalance) => {
    const message = drafts[customer.id] ?? getDefaultDraft(customer);
    launchSmsApp(customer.phone, message);
    setPendingConfirm(customer);
  };

  const handleConfirmSent = async () => {
    if (!pendingConfirm || markingSent) return;
    setMarkingSent(true);
    try {
      const ok = await onMarkSent(pendingConfirm.id);
      if (ok) {
        setPendingConfirm(null);
      }
    } finally {
      setMarkingSent(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="panel-card rounded-[24px] p-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6F2ED] text-[#0F5A43]">
            <MessageSquareText className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#151916]">
              SMS Follow-Up Queue
            </h2>
            <p className="text-xs text-[#6C766E]">
              Manual-trigger SMS opens your phone&apos;s Messages app — zero SMS API cost.
            </p>
          </div>
        </div>

        {/* Sub-filters */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { key: 'inactive' as SmsFilter, label: 'Inactive 14d+', count: counts.inactive },
            { key: 'almost' as SmsFilter, label: 'Almost There', count: counts.almost },
            { key: 'all' as SmsFilter, label: 'All', count: counts.all },
          ].map((item) => {
            const active = filter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`rounded-xl border px-2.5 py-2.5 text-center transition cursor-pointer ${
                  active
                    ? 'border-[#0F5A43] bg-[#0F5A43] text-white'
                    : 'border-[#C2C8BE] bg-white text-[#475049] hover:bg-[#ECEEE9]'
                }`}
              >
                <div className="tabular-nums font-display text-base leading-none font-extrabold">
                  {item.count}
                </div>
                <div className="mt-1 truncate text-[10.5px] font-bold">{item.label}</div>
              </button>
            );
          })}
        </div>

        {/* Recently texted toggle */}
        <label className="mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-[#DDE1DA] bg-[#F9FAF8] px-3.5 py-2.5 cursor-pointer">
          <span className="text-xs font-semibold text-[#151916]">
            Hide recently texted (last 14 days)
          </span>
          <input
            type="checkbox"
            checked={hideRecentlyTexted}
            onChange={(e) => setHideRecentlyTexted(e.target.checked)}
            className="h-4 w-4 accent-[#0F5A43]"
          />
        </label>

        {/* Queue list */}
        {filteredList.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#C2C8BE] bg-[#F9FAF8] px-4 py-8 text-center">
            <CheckCircle2 className="mx-auto h-6 w-6 text-[#0F5A43]" />
            <p className="mt-2 text-sm font-semibold text-[#475049]">Queue is clear</p>
            <p className="mt-0.5 text-xs text-[#6C766E]">
              {filter === 'almost'
                ? 'No customers are currently 1–2 stamps away from their next reward.'
                : 'No matching customers need a follow-up text right now.'}
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {filteredList.map((customer) => {
              const info = getNextRewardInfo(customer.balance, rewards);
              const inactiveDays = daysSince(customer.last_visit_at);
              const defaultMsg = getDefaultDraft(customer);
              const currentMsg = drafts[customer.id] ?? defaultMsg;
              const isEdited = currentMsg !== defaultMsg;

              return (
                <li
                  key={customer.id}
                  className="rounded-2xl border border-[#DDE1DA] bg-[#F9FAF8] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display text-[15px] font-bold text-[#151916]">
                        {customer.full_name}
                      </div>
                      <div className="font-mono text-xs text-[#475049]">
                        {formatPhoneDisplay(customer.phone)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                      <span className="tabular-nums rounded-full bg-[#E6F2ED] px-2.5 py-0.5 text-[#0F5A43]">
                        {customer.balance} stamps
                      </span>
                      {info.nextReward && info.remaining <= 2 && (
                        <span className="rounded-full bg-[#FEF6E6] px-2.5 py-0.5 text-[#B54708]">
                          {info.remaining} away
                        </span>
                      )}
                      {Number.isFinite(inactiveDays) && inactiveDays >= 14 && (
                        <span className="tabular-nums rounded-full bg-[#ECEEE9] px-2.5 py-0.5 text-[#475049]">
                          {inactiveDays}d idle
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-1.5 text-[11px] text-[#6C766E]">
                    Last visit: {formatDateShort(customer.last_visit_at)} • Last texted:{' '}
                    {formatDateShort(customer.last_nudged_at)}
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[10.5px] font-bold tracking-wide text-[#475049] uppercase">
                        Message Preview (editable)
                      </span>
                      {isEdited && (
                        <button
                          type="button"
                          onClick={() =>
                            setDrafts((prev) => {
                              const next = { ...prev };
                              delete next[customer.id];
                              return next;
                            })
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F5A43] hover:underline cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={3}
                      value={currentMsg}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [customer.id]: e.target.value }))
                      }
                      className="w-full resize-none rounded-xl border border-[#C2C8BE] bg-white px-3 py-2 text-xs leading-relaxed text-[#151916] focus:border-[#0F5A43] focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSendSms(customer)}
                    className="btn-primary mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
                  >
                    <Send className="h-4 w-4 text-[#F5B041]" />
                    <span>Send SMS</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Follow-up confirmation modal */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1A15]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-sm rounded-[24px] bg-white p-6 shadow-2xl">
            <h3 className="font-display text-lg font-extrabold text-[#151916]">
              Did you send the SMS to {pendingConfirm.full_name}?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#475049]">
              Marking as sent updates their follow-up date so you don&apos;t accidentally text them twice this week.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={markingSent}
                onClick={() => setPendingConfirm(null)}
                className="btn-secondary rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
              >
                Skip
              </button>
              <button
                type="button"
                disabled={markingSent}
                onClick={handleConfirmSent}
                className="btn-primary flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
              >
                {markingSent ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-[#F5B041]" />
                )}
                <span>Mark as Sent</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
