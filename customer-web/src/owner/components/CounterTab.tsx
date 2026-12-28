import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  Clock,
  Copy,
  Download,
  FileDown,
  Gift,
  Loader2,
  MapPin,
  Phone,
  Printer,
  RefreshCw,
  RotateCcw,
  Share2,
  Sun,
  SunDim,
  X,
} from 'lucide-react';
import appLogo from '../../assets/app-logo.png';
import {
  publicSiteUrl,
  type CustomerWithBalance,
  type QrTokenRow,
  type RewardItem,
  type ShopSettings,
  type StampLedgerRow,
} from '../lib/ownerTypes';
import { formatTime, sanitizeFilename } from '../lib/format';
import { isWakeLockSupported } from '../lib/platform';
import { exportPosterPdf, exportPosterPng, sharePosterPng } from '../lib/posterExport';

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
  onOpenManage: () => void;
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
  onOpenManage,
  onNotify,
}: CounterTabProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [rotating, setRotating] = useState(false);
  const [confirmRotateOpen, setConfirmRotateOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [exportingPoster, setExportingPoster] = useState<'png' | 'pdf' | 'share' | null>(null);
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
        dark: '#073466',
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

  const handleExportPoster = async (kind: 'png' | 'pdf' | 'share') => {
    if (!posterRef.current || exportingPoster) return;
    setExportingPoster(kind);
    const filename = `${sanitizeFilename(settings.brand_name)}-counter-qr-poster`;
    try {
      const result =
        kind === 'png'
          ? await exportPosterPng(posterRef.current, filename, `${settings.brand_name} QR Poster`)
          : kind === 'pdf'
            ? await exportPosterPdf(posterRef.current, filename, `${settings.brand_name} QR Poster`)
            : await sharePosterPng(posterRef.current, filename, `${settings.brand_name} QR Poster`);
      onNotify(result.message, !result.ok);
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
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:gap-5">
      {/* Main Counter QR Card */}
      <section className="panel-card rounded-[24px] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-[0.12em] text-[#0B5CAD] uppercase">
              Active Counter QR
            </p>
            <h2 className="mt-0.5 truncate font-display text-xl font-extrabold tracking-tight text-[#0F2137]">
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
                ? 'border-[#D98A1C] bg-[#FFF7E6] text-[#B54708]'
                : 'border-[#B6CBE2] bg-white text-[#3B536E] hover:bg-[#E6EFF9]'
            }`}
          >
            {wakeActive ? <Sun className="h-3.5 w-3.5" /> : <SunDim className="h-3.5 w-3.5" />}
            <span>{wakeActive ? 'Awake On' : 'Keep Awake'}</span>
          </button>
        </div>

        {/* High-contrast QR Display */}
        <div className="mt-4 flex flex-col items-center rounded-[22px] border border-[#D6E3F0] bg-[#F4F8FD] p-5">
          {loading ? (
            <div className="flex h-[240px] w-[240px] items-center justify-center rounded-2xl bg-white">
              <Loader2 className="h-7 w-7 animate-spin text-[#0B5CAD]" />
            </div>
          ) : activeToken && qrDataUrl ? (
            <>
              <div className="rounded-2xl border-2 border-[#0B5CAD]/15 bg-white p-3 shadow-sm">
                <img
                  src={qrDataUrl}
                  alt="Active counter claim QR code"
                  className="block h-[230px] w-[230px] sm:h-[260px] sm:w-[260px]"
                />
              </div>
              <p className="mt-3 text-center text-xs font-semibold text-[#3B536E]">
                Ask customers to scan with their phone camera
              </p>
              <div className="mt-2 flex max-w-full items-center gap-1.5 rounded-lg border border-[#D6E3F0] bg-white px-2.5 py-1">
                <span className="font-mono text-[11px] font-bold text-[#0B5CAD]">
                  TOKEN: {activeToken.token_code.slice(-8)}
                </span>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="rounded p-1 text-[#647D99] hover:bg-[#E6EFF9] hover:text-[#0F2137] cursor-pointer"
                  title="Copy claim URL"
                  aria-label="Copy claim URL"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-[#3B536E]">No active QR token yet</p>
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
            <Printer className="h-4 w-4 text-[#F7B94B]" />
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

      {/* Right column on PC: Rewards, Shop Details, Activity */}
      <div className="space-y-4">
      {/* Active Rewards Quick Summary + Edit Button */}
      <section className="panel-card rounded-[24px] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF7E6] text-[#B54708]">
              <Gift className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-extrabold text-[#0F2137]">
                Active Rewards ({activeRewards.length})
              </h3>
              <p className="truncate text-[11px] text-[#647D99]">
                {activeRewards.length > 0
                  ? 'Visible on customer cards & counter poster'
                  : 'No rewards set yet — add milestones now'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenRewards}
            className="btn-secondary shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#0B5CAD] cursor-pointer"
          >
            Edit Rewards
          </button>
        </div>

        {activeRewards.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {activeRewards.map((r) => (
              <span
                key={r.id}
                className="inline-flex items-center gap-1 rounded-full border border-[#F7B94B]/55 bg-[#FFF7E6] px-2.5 py-1 text-[11px] font-semibold text-[#0F2137]"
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

      {/* Shop Info Quick Summary + Edit Button */}
      <section className="panel-card rounded-[24px] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1 text-xs text-[#3B536E]">
            <h3 className="font-display text-sm font-extrabold text-[#0F2137]">
              Shop Details on Website
            </h3>
            {settings.hours && (
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" />
                <span className="truncate">{settings.hours}</span>
              </div>
            )}
            {settings.address && (
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" />
                <span className="truncate">{settings.address}</span>
              </div>
            )}
            {settings.contact_number && (
              <div className="flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 shrink-0 text-[#0B5CAD]" />
                <span>{settings.contact_number}</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenManage}
            className="btn-secondary shrink-0 rounded-xl px-3 py-2 text-xs font-bold text-[#0B5CAD] cursor-pointer"
          >
            Edit Info
          </button>
        </div>
      </section>

      {/* Today's Activity Feed */}
      <section className="panel-card rounded-[24px] p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3FC] text-[#0B5CAD]">
              <Activity className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-display text-base font-extrabold text-[#0F2137]">
                Today&apos;s Activity Feed
              </h3>
              <p className="text-xs text-[#647D99]">
                {todayLedger.length} {todayLedger.length === 1 ? 'entry' : 'entries'} today
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#EAF3FC] px-3 py-1.5 text-right">
            <div className="text-[10px] font-bold tracking-wider text-[#0B5CAD]/75 uppercase">
              Issued
            </div>
            <div className="tabular-nums font-display text-base leading-none font-extrabold text-[#0B5CAD]">
              +{totalStampsToday}
            </div>
          </div>
        </div>

        {todayLedger.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#B6CBE2] bg-[#F4F8FD] px-4 py-7 text-center text-sm text-[#647D99]">
            No stamp activity recorded yet today.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#D6E3F0]">
            {todayLedger.map((entry) => {
              const cust = customerMap.get(entry.customer_id);
              const isPositive = entry.delta > 0;
              return (
                <li key={entry.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`tabular-nums flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-sm font-extrabold ${
                        isPositive
                          ? 'bg-[#EAF3FC] text-[#0B5CAD]'
                          : 'bg-[#FFF7E6] text-[#B54708]'
                      }`}
                    >
                      {isPositive ? `+${entry.delta}` : entry.delta}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-bold text-[#0F2137]">
                        {cust?.full_name || 'Customer'}
                      </div>
                      <div className="truncate text-xs text-[#647D99]">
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
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-red-200 bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-bold text-[#C02626] transition hover:bg-red-100 disabled:opacity-50 cursor-pointer"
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
      </div>

      {/* Rotate Confirmation Modal */}
      {confirmRotateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1D33]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-sm rounded-[24px] bg-white p-6 shadow-2xl">
            <h3 className="font-display text-lg font-extrabold text-[#0F2137]">
              Rotate Counter QR Code?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#3B536E]">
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
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0A1D33]/65 p-3 backdrop-blur-[2px] sm:items-center sm:p-5"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-modal-in w-full max-w-md overflow-hidden rounded-[26px] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#D6E3F0] px-5 py-3.5">
              <h3 className="font-display text-base font-extrabold text-[#0F2137]">
                Printable Counter Poster
              </h3>
              <button
                type="button"
                aria-label="Close poster preview"
                onClick={() => setPosterOpen(false)}
                className="rounded-xl p-1.5 text-[#647D99] hover:bg-[#E6EFF9] hover:text-[#0F2137] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-y-auto bg-[#E6EFF9] p-4">
              {/* Printable poster capture node */}
              <div
                ref={posterRef}
                className="poster-print-area mx-auto w-full max-w-[380px] overflow-hidden rounded-[22px] bg-white text-center shadow-sm"
                style={{ border: '2px solid #0B5CAD' }}
              >
                <div
                  className="px-6 pt-6 pb-5 text-white"
                  style={{ background: 'linear-gradient(145deg, #1370CC 0%, #063263 100%)' }}
                >
                  <img
                    src={appLogo}
                    alt=""
                    className="mx-auto h-14 w-14 rounded-2xl object-cover shadow-md ring-1 ring-[#F7B94B]/55"
                  />
                  <h4 className="mt-2.5 font-display text-2xl font-extrabold tracking-tight">
                    {settings.brand_name}
                  </h4>
                  {settings.tagline && (
                    <p className="mt-1 text-xs font-medium text-sky-100/90">{settings.tagline}</p>
                  )}
                </div>

                <div className="px-6 py-5">
                  <div className="text-[11px] font-extrabold tracking-[0.16em] text-[#0B5CAD] uppercase">
                    Scan to Collect Stamps
                  </div>

                  <div className="mx-auto mt-3 inline-block rounded-2xl border-2 border-[#0B5CAD] bg-white p-3">
                    {qrDataUrl && (
                      <img src={qrDataUrl} alt="Counter Loyalty QR" className="block h-[190px] w-[190px]" />
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 text-[10.5px] font-semibold text-[#3B536E]">
                    <div className="rounded-xl bg-[#F0F6FC] px-2 py-2">
                      <div className="font-display text-xs font-extrabold text-[#0B5CAD]">1</div>
                      Scan QR
                    </div>
                    <div className="rounded-xl bg-[#F0F6FC] px-2 py-2">
                      <div className="font-display text-xs font-extrabold text-[#0B5CAD]">2</div>
                      Enter Name
                    </div>
                    <div className="rounded-xl bg-[#F0F6FC] px-2 py-2">
                      <div className="font-display text-xs font-extrabold text-[#0B5CAD]">3</div>
                      Earn Rewards
                    </div>
                  </div>

                  {activeRewards.length > 0 && (
                    <div className="mt-4 rounded-2xl border border-[#F7B94B]/55 bg-[#FFF7E6] px-4 py-3 text-left">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider text-[#B54708] uppercase">
                        <Gift className="h-3.5 w-3.5" />
                        <span>Rewards You Can Unlock</span>
                      </div>
                      <ul className="space-y-1 text-xs text-[#0F2137]">
                        {activeRewards.map((r) => (
                          <li key={r.id} className="flex items-baseline justify-between gap-2">
                            <span className="font-semibold">{r.title}</span>
                            <span className="shrink-0 tabular-nums font-display text-[11px] font-extrabold text-[#0B5CAD]">
                              {r.stamps_required} stamps
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {(settings.hours || settings.address) && (
                    <p className="mt-4 text-[10.5px] text-[#647D99]">
                      {[settings.hours, settings.address].filter(Boolean).join(' • ')}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-[#D6E3F0] p-4">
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
                  <span>Save PNG</span>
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
                  <span>Save PDF</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={exportingPoster !== null}
                  onClick={() => handleExportPoster('share')}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#EAF3FC] py-2.5 text-xs font-bold text-[#0B5CAD] hover:bg-[#d7e8f9] disabled:opacity-55 cursor-pointer"
                >
                  {exportingPoster === 'share' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Share2 className="h-3.5 w-3.5" />
                  )}
                  <span>Share Poster</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#F0F6FC] py-2.5 text-xs font-bold text-[#3B536E] hover:bg-[#E6EFF9] cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print View</span>
                </button>
              </div>
              <p className="text-center text-[10.5px] text-[#647D99]">
                Saves to Gallery (Pictures/ChabzLoyalty) or Files (Download/ChabzLoyalty).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
