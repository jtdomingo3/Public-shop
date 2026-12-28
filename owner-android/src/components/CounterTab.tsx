import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  Copy,
  Download,
  FileDown,
  Gift,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Sun,
  SunDim,
  X,
} from 'lucide-react';
import appLogo from '../assets/app-logo.png';
import {
  publicSiteUrl,
  type CustomerWithBalance,
  type QrTokenRow,
  type RewardItem,
  type ShopSettings,
  type StampLedgerRow,
} from '../lib/supabase';
import { formatTime, sanitizeFilename } from '../lib/format';
import { isWakeLockSupported } from '../lib/platform';
import { exportPosterPdf, exportPosterPng } from '../lib/posterExport';

interface CounterTabProps {
  settings: ShopSettings;
  rewards: RewardItem[];
  activeToken: QrTokenRow | null;
  customers: CustomerWithBalance[];
  todayLedger: StampLedgerRow[];
  loading: boolean;
  onRotateQr: () => Promise<void>;
  onVoidEntry: (entry: StampLedgerRow) => Promise<void>;
  onOpenRewards: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

export function CounterTab({
  settings,
  rewards,
  activeToken,
  customers,
  todayLedger,
  loading,
  onRotateQr,
  onVoidEntry,
  onOpenRewards,
  onNotify,
}: CounterTabProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [rotating, setRotating] = useState(false);
  const [confirmRotateOpen, setConfirmRotateOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [exportingPoster, setExportingPoster] = useState<'png' | 'pdf' | null>(null);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [wakeActive, setWakeActive] = useState(false);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const posterRef = useRef<HTMLDivElement | null>(null);

  const wakeSupported = isWakeLockSupported();
  const claimUrl = activeToken
    ? `${publicSiteUrl}/claim?t=${encodeURIComponent(activeToken.token_code)}`
    : '';
  const activeRewards = [...rewards]
    .filter((r) => r.is_active)
    .sort((a, b) => a.stamps_required - b.stamps_required);

  const customerMap = new Map(customers.map((c) => [c.id, c]));

  useEffect(() => {
    if (!claimUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(claimUrl, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0A2E22',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [claimUrl]);

  // Wake Lock lifecycle
  const acquireWakeLock = async () => {
    if (!wakeSupported) return false;
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await nav.wakeLock?.request('screen');
      if (sentinel) {
        wakeLockRef.current = sentinel;
        setWakeActive(true);
        return true;
      }
    } catch {
      onNotify('Could not enable Keep Screen Awake.', true);
    }
    return false;
  };

  const releaseWakeLock = async () => {
    try {
      await wakeLockRef.current?.release();
    } catch {
      // Ignore release error
    }
    wakeLockRef.current = null;
    setWakeActive(false);
  };

  const toggleWakeLock = async () => {
    if (wakeActive) {
      await releaseWakeLock();
      onNotify('Screen wake lock turned off.');
    } else {
      const ok = await acquireWakeLock();
      if (ok) onNotify('Screen will stay awake while open.');
    }
  };

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && wakeActive) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void wakeLockRef.current?.release().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wakeActive]);

  const handleConfirmRotate = async () => {
    setRotating(true);
    try {
      await onRotateQr();
      setConfirmRotateOpen(false);
    } finally {
      setRotating(false);
    }
  };

  const handleCopyLink = async () => {
    if (!claimUrl) return;
    try {
      await navigator.clipboard.writeText(claimUrl);
      onNotify('Claim URL copied to clipboard.');
    } catch {
      onNotify('Could not copy automatically — hold the link to copy.', true);
    }
  };

  const handleExportPoster = async (kind: 'png' | 'pdf') => {
    if (!posterRef.current || exportingPoster) return;
    setExportingPoster(kind);
    const filename = `${sanitizeFilename(settings.brand_name)}-counter-qr-poster`;
    try {
      const result =
        kind === 'png'
          ? await exportPosterPng(posterRef.current, filename, `${settings.brand_name} QR Poster`)
          : await exportPosterPdf(posterRef.current, filename, `${settings.brand_name} QR Poster`);
      if (result === 'shared') {
        onNotify(`Shared ${kind.toUpperCase()} counter poster.`);
      } else if (result === 'downloaded') {
        onNotify(`Saved ${kind.toUpperCase()} counter poster.`);
      }
    } catch {
      onNotify('Could not export counter poster. Try again.', true);
    } finally {
      setExportingPoster(null);
    }
  };

  const handleVoid = async (entry: StampLedgerRow) => {
    if (voidingId) return;
    setVoidingId(entry.id);
    try {
      await onVoidEntry(entry);
    } finally {
      setVoidingId(null);
    }
  };

  const handleQuickCreateToken = async () => {
    setRotating(true);
    try {
      await onRotateQr();
    } finally {
      setRotating(false);
    }
  };

  const totalStampsToday = todayLedger.reduce((sum, r) => (r.delta > 0 ? sum + r.delta : sum), 0);

  return (
    <div className="space-y-4">
      {/* Main Counter QR Card */}
      <section className="panel-card rounded-[24px] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-[0.12em] text-[#0F5A43] uppercase">
              Active Counter QR
            </p>
            <h2 className="mt-0.5 truncate font-display text-xl font-extrabold tracking-tight text-[#151916]">
              {settings.brand_name}
            </h2>
          </div>

          <button
            type="button"
            disabled={!wakeSupported}
            onClick={toggleWakeLock}
            title={wakeSupported ? 'Prevent screen from sleeping at the counter' : 'Wake Lock not supported in this browser'}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
              wakeActive
                ? 'border-[#D98A1C] bg-[#FEF6E6] text-[#B54708]'
                : 'border-[#C2C8BE] bg-white text-[#475049] hover:bg-[#ECEEE9]'
            }`}
          >
            {wakeActive ? <Sun className="h-3.5 w-3.5" /> : <SunDim className="h-3.5 w-3.5" />}
            <span>{wakeActive ? 'Awake On' : 'Keep Awake'}</span>
          </button>
        </div>

        {/* High-contrast QR Display */}
        <div className="mt-4 flex flex-col items-center rounded-[22px] border border-[#DDE1DA] bg-[#F9FAF8] p-5">
          {loading ? (
            <div className="flex h-[240px] w-[240px] items-center justify-center rounded-2xl bg-white">
              <Loader2 className="h-7 w-7 animate-spin text-[#0F5A43]" />
            </div>
          ) : activeToken && qrDataUrl ? (
            <>
              <div className="rounded-2xl border-2 border-[#0F5A43]/15 bg-white p-3 shadow-sm">
                <img
                  src={qrDataUrl}
                  alt="Active counter claim QR code"
                  className="block h-[230px] w-[230px] sm:h-[260px] sm:w-[260px]"
                />
              </div>
              <p className="mt-3 text-center text-xs font-semibold text-[#475049]">
                Ask customers to scan with their phone camera
              </p>
              <div className="mt-2 flex max-w-full items-center gap-1.5 rounded-lg border border-[#DDE1DA] bg-white px-2.5 py-1">
                <span className="font-mono text-[11px] font-bold text-[#0F5A43]">
                  TOKEN: {activeToken.token_code.slice(-8)}
                </span>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="rounded p-1 text-[#6C766E] hover:bg-[#ECEEE9] hover:text-[#151916] cursor-pointer"
                  title="Copy claim URL"
                  aria-label="Copy claim URL"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-[#475049]">No active QR token yet</p>
              <button
                type="button"
                onClick={handleQuickCreateToken}
                disabled={rotating}
                className="btn-primary mt-3 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer"
              >
                {rotating ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                <span>Generate Active QR</span>
              </button>
            </div>
          )}
        </div>

        {/* Counter Actions */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={!qrDataUrl}
            onClick={() => setPosterOpen(true)}
            className="btn-primary flex items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-bold cursor-pointer"
          >
            <Printer className="h-4 w-4 text-[#F5B041]" />
            <span>Save / Share Poster</span>
          </button>

          <button
            type="button"
            disabled={rotating}
            onClick={() => setConfirmRotateOpen(true)}
            className="btn-secondary flex items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-bold cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${rotating ? 'animate-spin' : ''}`} />
            <span>Rotate QR Code</span>
          </button>
        </div>
      </section>

      {/* Active Rewards Quick Summary + Edit Button */}
      <section className="panel-card rounded-[24px] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FEF6E6] text-[#B54708]">
              <Gift className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-extrabold text-[#151916]">
                Active Rewards ({activeRewards.length})
              </h3>
              <p className="truncate text-[11px] text-[#6C766E]">
                {activeRewards.length > 0
                  ? 'Visible on customer cards & counter poster'
                  : 'No rewards set yet — add milestones now'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenRewards}
            className="btn-secondary shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#0F5A43] cursor-pointer"
          >
            Edit Rewards
          </button>
        </div>

        {activeRewards.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {activeRewards.map((r) => (
              <span
                key={r.id}
                className="inline-flex items-center gap-1 rounded-full border border-[#F5B041]/55 bg-[#FEF6E6] px-2.5 py-1 text-[11px] font-semibold text-[#151916]"
              >
                <span className="tabular-nums font-extrabold text-[#B54708]">
                  {r.stamps_required}
                </span>
                <span>{r.title}</span>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Today's Activity Feed */}
      <section className="panel-card rounded-[24px] p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6F2ED] text-[#0F5A43]">
              <Activity className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-display text-base font-extrabold text-[#151916]">
                Today&apos;s Activity Feed
              </h3>
              <p className="text-xs text-[#6C766E]">
                {todayLedger.length} {todayLedger.length === 1 ? 'entry' : 'entries'} today
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#E6F2ED] px-3 py-1.5 text-right">
            <div className="text-[10px] font-bold tracking-wider text-[#0F5A43]/75 uppercase">
              Issued
            </div>
            <div className="tabular-nums font-display text-base leading-none font-extrabold text-[#0F5A43]">
              +{totalStampsToday}
            </div>
          </div>
        </div>

        {todayLedger.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#C2C8BE] bg-[#F9FAF8] px-4 py-7 text-center text-sm text-[#6C766E]">
            No stamp activity recorded yet today.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#DDE1DA]">
            {todayLedger.map((entry) => {
              const cust = customerMap.get(entry.customer_id);
              const isPositive = entry.delta > 0;
              return (
                <li key={entry.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`tabular-nums flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-sm font-extrabold ${
                        isPositive
                          ? 'bg-[#E6F2ED] text-[#0F5A43]'
                          : 'bg-[#FEF6E6] text-[#B54708]'
                      }`}
                    >
                      {isPositive ? `+${entry.delta}` : entry.delta}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-bold text-[#151916]">
                        {cust?.full_name || 'Customer'}
                      </div>
                      <div className="truncate text-xs text-[#6C766E]">
                        {entry.note || (isPositive ? 'Stamp approved' : 'Adjustment')} •{' '}
                        {formatTime(entry.created_at)}
                      </div>
                    </div>
                  </div>

                  {isPositive && (
                    <button
                      type="button"
                      disabled={voidingId !== null}
                      onClick={() => handleVoid(entry)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-red-200 bg-[#FEF3F2] px-2.5 py-1.5 text-xs font-bold text-[#B42318] transition hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                    >
                      {voidingId === entry.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      <span>Void -1</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Rotate Confirmation Modal */}
      {confirmRotateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1A15]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-sm rounded-[24px] bg-white p-6 shadow-2xl">
            <h3 className="font-display text-lg font-extrabold text-[#151916]">
              Rotate Counter QR Code?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#475049]">
              The current QR code will stop accepting new scans immediately. Any printed poster will need to be reprinted with the new QR.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmRotateOpen(false)}
                disabled={rotating}
                className="btn-secondary rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRotate}
                disabled={rotating}
                className="btn-danger flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
              >
                {rotating && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Rotate Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Counter Poster Modal */}
      {posterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0D1A15]/65 p-3 backdrop-blur-[2px] sm:items-center sm:p-5"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-md overflow-hidden rounded-[26px] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#DDE1DA] px-5 py-3.5">
              <h3 className="font-display text-base font-extrabold text-[#151916]">
                Printable Counter Poster
              </h3>
              <button
                type="button"
                aria-label="Close poster preview"
                onClick={() => setPosterOpen(false)}
                className="rounded-xl p-1.5 text-[#6C766E] hover:bg-[#ECEEE9] hover:text-[#151916] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-y-auto bg-[#ECEEE9] p-4">
              {/* Printable poster capture node */}
              <div
                ref={posterRef}
                className="poster-print-area mx-auto w-full max-w-[380px] overflow-hidden rounded-[22px] bg-white text-center shadow-sm"
                style={{ border: '2px solid #0F5A43' }}
              >
                <div
                  className="px-6 pt-6 pb-5 text-white"
                  style={{ background: 'linear-gradient(145deg, #116249 0%, #093B2C 100%)' }}
                >
                  <img
                    src={appLogo}
                    alt=""
                    className="mx-auto h-14 w-14 rounded-2xl object-cover shadow-md ring-1 ring-[#F5B041]/55"
                  />
                  <h4 className="mt-2.5 font-display text-2xl font-extrabold tracking-tight">
                    {settings.brand_name}
                  </h4>
                  {settings.tagline && (
                    <p className="mt-1 text-xs font-medium text-emerald-100/90">{settings.tagline}</p>
                  )}
                </div>

                <div className="px-6 py-5">
                  <div className="text-[11px] font-extrabold tracking-[0.16em] text-[#0F5A43] uppercase">
                    Scan to Collect Stamps
                  </div>

                  <div className="mx-auto mt-3 inline-block rounded-2xl border-2 border-[#0F5A43] bg-white p-3">
                    {qrDataUrl && (
                      <img src={qrDataUrl} alt="Counter Loyalty QR" className="block h-[190px] w-[190px]" />
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 text-[10.5px] font-semibold text-[#475049]">
                    <div className="rounded-xl bg-[#F4F5F3] px-2 py-2">
                      <div className="font-display text-xs font-extrabold text-[#0F5A43]">1</div>
                      Scan QR
                    </div>
                    <div className="rounded-xl bg-[#F4F5F3] px-2 py-2">
                      <div className="font-display text-xs font-extrabold text-[#0F5A43]">2</div>
                      Enter Name
                    </div>
                    <div className="rounded-xl bg-[#F4F5F3] px-2 py-2">
                      <div className="font-display text-xs font-extrabold text-[#0F5A43]">3</div>
                      Earn Rewards
                    </div>
                  </div>

                  {activeRewards.length > 0 && (
                    <div className="mt-4 rounded-2xl border border-[#F5B041]/55 bg-[#FEF6E6] px-4 py-3 text-left">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider text-[#B54708] uppercase">
                        <Gift className="h-3.5 w-3.5" />
                        <span>Rewards You Can Unlock</span>
                      </div>
                      <ul className="space-y-1 text-xs text-[#151916]">
                        {activeRewards.map((r) => (
                          <li key={r.id} className="flex items-baseline justify-between gap-2">
                            <span className="font-semibold">{r.title}</span>
                            <span className="shrink-0 tabular-nums font-display text-[11px] font-extrabold text-[#0F5A43]">
                              {r.stamps_required} stamps
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {(settings.hours || settings.address) && (
                    <p className="mt-4 text-[10.5px] text-[#6C766E]">
                      {[settings.hours, settings.address].filter(Boolean).join(' • ')}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-[#DDE1DA] p-4">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={exportingPoster !== null}
                  onClick={() => handleExportPoster('png')}
                  className="btn-primary flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
                >
                  {exportingPoster === 'png' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span>Save / Share PNG</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPoster !== null}
                  onClick={() => handleExportPoster('pdf')}
                  className="btn-secondary flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
                >
                  {exportingPoster === 'pdf' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileDown className="h-4 w-4" />
                  )}
                  <span>Save / Share PDF</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-[#475049] hover:bg-[#ECEEE9] cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print View</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
