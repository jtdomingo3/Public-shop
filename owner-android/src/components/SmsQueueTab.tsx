import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Send,
  ShieldCheck,
  Smartphone,
  StopCircle,
  Zap,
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
import {
  isNativeBridgeAvailable,
  openNativeAppSettings,
  sendNativeSms,
  type NativePermissionStatus,
} from '../lib/nativeBridge';

type SmsFilter = 'inactive' | 'almost' | 'all';

const MAX_SMS_BATCH_SIZE = 25;
const MIN_SMS_DELAY_MS = 22000;
const MAX_SMS_JITTER_MS = 8000;

interface SmsQueueTabProps {
  settings: ShopSettings;
  customers: CustomerWithBalance[];
  rewards: RewardItem[];
  permissions: NativePermissionStatus | null;
  onRequestSmsPermission: () => Promise<NativePermissionStatus | null>;
  onMarkSent: (customerId: string) => Promise<boolean>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function SmsQueueTab({
  settings,
  customers,
  rewards,
  permissions,
  onRequestSmsPermission,
  onMarkSent,
  onNotify,
}: SmsQueueTabProps) {
  const [filter, setFilter] = useState<SmsFilter>('inactive');
  const [hideRecentlyTexted, setHideRecentlyTexted] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pendingConfirm, setPendingConfirm] = useState<CustomerWithBalance | null>(null);
  const [markingSent, setMarkingSent] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const [batchConfirmOpen, setBatchConfirmOpen] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    running: boolean;
    current: number;
    total: number;
    currentName: string;
    waitSec: number;
    sent: number;
    failed: number;
  } | null>(null);
  const cancelBatchRef = useRef(false);

  const isNative = isNativeBridgeAvailable();
  const canDirectSms = Boolean(isNative && permissions?.sms);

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

  const handleOpenMessages = (customer: CustomerWithBalance) => {
    const message = drafts[customer.id] ?? getDefaultDraft(customer);
    launchSmsApp(customer.phone, message);
    setPendingConfirm(customer);
  };

  const handleDirectSend = async (customer: CustomerWithBalance) => {
    if (sendingId || batchProgress?.running) return;
    const message = drafts[customer.id] ?? getDefaultDraft(customer);
    setSendingId(customer.id);
    try {
      const res = await sendNativeSms(customer.phone, message);
      if (!res.ok) {
        if (res.needsPermission) {
          await onRequestSmsPermission();
        }
        onNotify(res.error || 'SMS failed to send.', true);
        return;
      }
      await onMarkSent(customer.id);
      onNotify(`SMS sent to ${customer.full_name} via your SIM.`);
    } finally {
      setSendingId(null);
    }
  };

  const batchTargetsCount = Math.min(filteredList.length, MAX_SMS_BATCH_SIZE);

  const handleStartBatch = async () => {
    setBatchConfirmOpen(false);
    if (!canDirectSms || filteredList.length === 0) return;
    cancelBatchRef.current = false;

    const targets = filteredList.slice(0, MAX_SMS_BATCH_SIZE);
    let sent = 0;
    let failed = 0;

    setBatchProgress({
      running: true,
      current: 0,
      total: targets.length,
      currentName: '',
      waitSec: 0,
      sent: 0,
      failed: 0,
    });

    for (let i = 0; i < targets.length; i += 1) {
      if (cancelBatchRef.current) break;
      const customer = targets[i];
      setBatchProgress({
        running: true,
        current: i + 1,
        total: targets.length,
        currentName: customer.full_name,
        waitSec: 0,
        sent,
        failed,
      });

      const message = drafts[customer.id] ?? getDefaultDraft(customer);
      const res = await sendNativeSms(customer.phone, message);
      if (res.ok) {
        sent += 1;
        await onMarkSent(customer.id);
      } else {
        failed += 1;
      }

      if (i < targets.length - 1 && !cancelBatchRef.current) {
        const delayMs = MIN_SMS_DELAY_MS + Math.floor(Math.random() * MAX_SMS_JITTER_MS);
        const totalWaitSec = Math.ceil(delayMs / 1000);
        for (let sec = totalWaitSec; sec > 0; sec -= 1) {
          if (cancelBatchRef.current) break;
          setBatchProgress({
            running: true,
            current: i + 1,
            total: targets.length,
            currentName: customer.full_name,
            waitSec: sec,
            sent,
            failed,
          });
          await new Promise<void>((resolve) => window.setTimeout(resolve, 1000));
        }
      }
    }

    setBatchProgress({
      running: false,
      current: targets.length,
      total: targets.length,
      currentName: cancelBatchRef.current ? 'Stopped' : 'Done',
      waitSec: 0,
      sent,
      failed,
    });
    onNotify(
      cancelBatchRef.current
        ? `Batch stopped: ${sent} sent, ${failed} failed.`
        : `Batch complete: ${sent} sent${failed > 0 ? `, ${failed} failed` : ''}.`,
      failed > 0 && sent === 0,
    );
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
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3FC] text-[#0B5CAD]">
            <MessageSquareText className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#0F2137]">
              SMS Follow-Up Queue
            </h2>
            <p className="text-xs text-[#647D99]">
              {canDirectSms
                ? 'Direct SIM SMS is enabled — uses your phone load/SMS promo.'
                : 'Send via your phone SIM (Android app) or Messages app.'}
            </p>
          </div>
        </div>

        {/* Direct SIM SMS permission status card on Android */}
        {isNative && (
          <div
            className="mt-4 rounded-2xl border p-3.5"
            style={
              canDirectSms
                ? { background: '#EAF3FC', borderColor: '#B6D4F2' }
                : { background: '#FFF8E7', borderColor: '#F7B94B' }
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2">
                {canDirectSms ? (
                  <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-[#0B5CAD]" />
                ) : (
                  <Smartphone className="h-4.5 w-4.5 shrink-0 text-[#B54708]" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#0F2137]">
                    {canDirectSms ? 'Auto-Send SMS Ready (SIM)' : 'Enable Direct SIM SMS'}
                  </div>
                  <div className="text-[11px] text-[#3B536E]">
                    {canDirectSms
                      ? 'Send individually or run a confirmed batch using your SIM.'
                      : 'Grant SMS permission to send texts directly without switching apps.'}
                  </div>
                </div>
              </div>

              {canDirectSms ? (
                filteredList.length > 0 && (
                  <button
                    type="button"
                    disabled={batchProgress?.running}
                    onClick={() => setBatchConfirmOpen(true)}
                    className="btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                  >
                    <Zap className="h-3.5 w-3.5 text-[#F7B94B]" />
                    <span className="tabular-nums">Send Batch ({batchTargetsCount})</span>
                  </button>
                )
              ) : (
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void onRequestSmsPermission()}
                    className="btn-primary rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                  >
                    Allow SMS
                  </button>
                  <button
                    type="button"
                    onClick={() => void openNativeAppSettings()}
                    className="btn-secondary rounded-xl px-2.5 py-2 text-xs font-bold cursor-pointer"
                  >
                    Settings
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Batch send progress bar */}
        {batchProgress && (
          <div className="mt-3 rounded-2xl border border-[#D6E3F0] bg-[#F4F8FD] p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0F2137]">
              <span>
                {batchProgress.running
                  ? batchProgress.waitSec > 0
                    ? `Sent ${batchProgress.current}/${batchProgress.total} — next SMS in ${batchProgress.waitSec}s`
                    : `Sending ${batchProgress.current}/${batchProgress.total}: ${batchProgress.currentName}`
                  : `${batchProgress.currentName} — ${batchProgress.sent} sent, ${batchProgress.failed} failed`}
              </span>
              {batchProgress.running ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelBatchRef.current = true;
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-bold text-[#C02626] cursor-pointer"
                >
                  <StopCircle className="h-3.5 w-3.5" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setBatchProgress(null)}
                  className="text-[11px] font-semibold text-[#0B5CAD] cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#D6E3F0]">
              <div
                className="h-full rounded-full bg-[#0B5CAD] transition-all"
                style={{
                  width: `${Math.min(100, Math.round((batchProgress.current / Math.max(1, batchProgress.total)) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}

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
                    ? 'border-[#0B5CAD] bg-[#0B5CAD] text-white'
                    : 'border-[#B6CBE2] bg-white text-[#3B536E] hover:bg-[#E6EFF9]'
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
        <label className="mt-3.5 flex items-center justify-between gap-3 rounded-xl border border-[#D6E3F0] bg-[#F4F8FD] px-3.5 py-2.5 cursor-pointer">
          <span className="text-xs font-semibold text-[#0F2137]">
            Hide recently texted (last 14 days)
          </span>
          <input
            type="checkbox"
            checked={hideRecentlyTexted}
            onChange={(e) => setHideRecentlyTexted(e.target.checked)}
            className="h-4 w-4 accent-[#0B5CAD]"
          />
        </label>

        {/* Queue list */}
        {filteredList.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#B6CBE2] bg-[#F4F8FD] px-4 py-8 text-center">
            <CheckCircle2 className="mx-auto h-6 w-6 text-[#0B5CAD]" />
            <p className="mt-2 text-sm font-semibold text-[#3B536E]">Queue is clear</p>
            <p className="mt-0.5 text-xs text-[#647D99]">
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
              const isSending = sendingId === customer.id;

              return (
                <li
                  key={customer.id}
                  className="rounded-2xl border border-[#D6E3F0] bg-[#F4F8FD] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display text-[15px] font-bold text-[#0F2137]">
                        {customer.full_name}
                      </div>
                      <div className="font-mono text-xs text-[#3B536E]">
                        {formatPhoneDisplay(customer.phone)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                      <span className="tabular-nums rounded-full bg-[#EAF3FC] px-2.5 py-0.5 text-[#0B5CAD]">
                        {customer.balance} stamps
                      </span>
                      {info.nextReward && info.remaining <= 2 && (
                        <span className="rounded-full bg-[#FFF7E6] px-2.5 py-0.5 text-[#B54708]">
                          {info.remaining} away
                        </span>
                      )}
                      {Number.isFinite(inactiveDays) && inactiveDays >= 14 && (
                        <span className="tabular-nums rounded-full bg-[#E6EFF9] px-2.5 py-0.5 text-[#3B536E]">
                          {inactiveDays}d idle
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-1.5 text-[11px] text-[#647D99]">
                    Last visit: {formatDateShort(customer.last_visit_at)} • Last texted:{' '}
                    {formatDateShort(customer.last_nudged_at)}
                  </div>

                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[10.5px] font-bold tracking-wide text-[#3B536E] uppercase">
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
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B5CAD] hover:underline cursor-pointer"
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
                      className="w-full resize-none rounded-xl border border-[#B6CBE2] bg-white px-3 py-2 text-xs leading-relaxed text-[#0F2137] focus:border-[#0B5CAD] focus:outline-none"
                    />
                  </div>

                  {canDirectSms ? (
                    <div className="mt-2.5 grid grid-cols-[1fr_auto] gap-2">
                      <button
                        type="button"
                        disabled={isSending || batchProgress?.running}
                        onClick={() => void handleDirectSend(customer)}
                        className="btn-primary flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
                      >
                        {isSending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Zap className="h-4 w-4 text-[#F7B94B]" />
                        )}
                        <span>{isSending ? 'Sending...' : 'Send SMS Now'}</span>
                      </button>

                      <button
                        type="button"
                        title="Open in Messages app instead"
                        aria-label="Open in Messages app"
                        onClick={() => handleOpenMessages(customer)}
                        className="btn-secondary flex items-center justify-center rounded-xl px-3.5 py-3 text-xs font-bold cursor-pointer"
                      >
                        <ExternalLink className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenMessages(customer)}
                      className="btn-primary mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
                    >
                      <Send className="h-4 w-4 text-[#F7B94B]" />
                      <span>Send SMS</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Batch auto-send confirmation modal */}
      {batchConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1D33]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-sm rounded-[24px] bg-white p-6 shadow-2xl">
            <h3 className="font-display text-lg font-extrabold text-[#0F2137]">
              Send SMS to {batchTargetsCount} {batchTargetsCount === 1 ? 'Customer' : 'Customers'}?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#3B536E]">
              To avoid carrier spam blocks and Android rate limits, messages are spaced{' '}
              <strong>22–30 seconds</strong> apart (random jitter) and capped at{' '}
              <strong>{MAX_SMS_BATCH_SIZE} per batch</strong>. Uses your SIM load/SMS promo; only confirmed sends are marked as texted.
            </p>
            {filteredList.length > MAX_SMS_BATCH_SIZE && (
              <p className="mt-2 rounded-xl bg-[#FFF7E6] px-3 py-2 text-xs font-semibold text-[#B45309]">
                Sending the first {MAX_SMS_BATCH_SIZE} of {filteredList.length} customers. Wait 30+ minutes before starting the next batch.
              </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setBatchConfirmOpen(false)}
                className="btn-secondary rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleStartBatch()}
                className="btn-primary flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
              >
                <Zap className="h-4 w-4 text-[#F7B94B]" />
                <span>Send Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Follow-up confirmation modal for Messages-app launch */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1D33]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-sm rounded-[24px] bg-white p-6 shadow-2xl">
            <h3 className="font-display text-lg font-extrabold text-[#0F2137]">
              Did you send the SMS to {pendingConfirm.full_name}?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#3B536E]">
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
                  <CheckCircle2 className="h-4 w-4 text-[#F7B94B]" />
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
