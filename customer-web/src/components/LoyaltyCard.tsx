import { forwardRef, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Download, FileDown, Gift, Loader2, Sparkles, Star } from 'lucide-react';
import appLogo from '../assets/app-logo.png';
import type { RewardItem } from '../lib/supabase';
import { publicSiteUrl } from '../lib/supabase';
import { formatDateTime, formatPhoneDisplay, sanitizeFilename } from '../lib/identity';
import { downloadCardPdf, downloadCardPng } from '../lib/cardExport';

export interface LoyaltyCardProps {
  brandName: string;
  tagline?: string;
  customerName: string;
  phone?: string;
  totalStamps: number;
  updatedAt?: string | null;
  rewards: RewardItem[];
  showExportActions?: boolean;
}

interface InnerCardProps extends Omit<LoyaltyCardProps, 'showExportActions'> {
  qrDataUrl: string;
}

const LoyaltyCardVisual = forwardRef<HTMLDivElement, InnerCardProps>(function LoyaltyCardVisual(
  { brandName, tagline, customerName, phone, totalStamps, updatedAt, rewards, qrDataUrl },
  ref,
) {
  const safeStamps = Math.max(0, Math.floor(totalStamps));
  const sortedRewards = [...rewards].sort((a, b) => a.stamps_required - b.stamps_required);
  const highestReward = sortedRewards[sortedRewards.length - 1];
  const gridTarget = Math.max(1, Math.min(30, highestReward?.stamps_required || 10));
  const displayTarget = highestReward?.stamps_required || 10;

  const nextReward = sortedRewards.find((r) => r.stamps_required > safeStamps) || null;
  const unlockedRewards = sortedRewards.filter((r) => r.stamps_required <= safeStamps);
  const latestUnlocked = unlockedRewards[unlockedRewards.length - 1] || null;
  const bonusStamps = safeStamps > displayTarget ? safeStamps - displayTarget : 0;

  const milestoneSet = new Set(sortedRewards.map((r) => r.stamps_required));
  const columns = gridTarget <= 8 ? 4 : gridTarget <= 15 ? 5 : 6;

  return (
    <div
      ref={ref}
      className="relative w-full overflow-hidden rounded-[22px] text-white"
      style={{
        background:
          'radial-gradient(circle at 88% 12%, rgba(245, 176, 65, 0.22), transparent 38%), radial-gradient(circle at 12% 90%, rgba(19, 111, 82, 0.55), transparent 45%), linear-gradient(145deg, #116249 0%, #0d4b38 56%, #083326 100%)',
        border: '1px solid rgba(245, 176, 65, 0.28)',
      }}
    >
      {/* Top strip */}
      <div className="px-5 pt-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <img
                src={appLogo}
                alt=""
                className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-[#F5B041]/50"
              />
              <span className="font-display text-[16px] leading-tight font-extrabold tracking-tight text-white">
                {brandName}
              </span>
            </div>
            {tagline && (
              <p className="mt-1 text-[11px] leading-snug font-medium text-emerald-100/85">
                {tagline}
              </p>
            )}
          </div>

          <div
            className="shrink-0 rounded-xl px-2.5 py-1.5 text-right"
            style={{ background: 'rgba(255, 255, 255, 0.09)', border: '1px solid rgba(255, 255, 255, 0.14)' }}
          >
            <div className="text-[10px] font-semibold tracking-wider text-emerald-100/75 uppercase">
              Stamps
            </div>
            <div className="font-display tabular-nums text-[19px] leading-tight font-extrabold text-[#F5B041]">
              {safeStamps}
              <span className="text-[12px] font-semibold text-emerald-100/70">/{displayTarget}</span>
            </div>
          </div>
        </div>

        {/* Customer identity row */}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5" style={{ background: 'rgba(0, 0, 0, 0.18)' }}>
          <div className="min-w-0">
            <div className="text-[10px] font-medium tracking-wider text-emerald-100/65 uppercase">
              Cardholder
            </div>
            <div className="truncate font-display text-[15px] font-bold text-white">
              {customerName || 'Valued Customer'}
            </div>
          </div>
          {phone && (
            <div className="shrink-0 font-mono text-[11px] font-medium text-emerald-100/80">
              {formatPhoneDisplay(phone)}
            </div>
          )}
        </div>

        {/* Stamp grid */}
        <div
          className="mt-4 grid gap-2"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: gridTarget }, (_, idx) => {
            const slotNumber = idx + 1;
            const filled = slotNumber <= safeStamps;
            const isMilestone = milestoneSet.has(slotNumber);
            const isLast = slotNumber === gridTarget;

            return (
              <div
                key={slotNumber}
                className="relative flex aspect-square items-center justify-center rounded-full"
                style={
                  filled
                    ? {
                        background: isMilestone
                          ? 'linear-gradient(145deg, #FBD37A 0%, #D98A1C 100%)'
                          : 'linear-gradient(145deg, #F5B041 0%, #C87914 100%)',
                        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
                        border: '2px solid rgba(255, 248, 224, 0.7)',
                      }
                    : {
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: isMilestone
                          ? '1.5px dashed rgba(245, 176, 65, 0.7)'
                          : '1.5px dashed rgba(255, 255, 255, 0.28)',
                      }
                }
              >
                {filled ? (
                  isMilestone || isLast ? (
                    <Star className="h-4 w-4 fill-[#093B2C] text-[#093B2C]" />
                  ) : (
                    <Check className="h-4 w-4 stroke-[3] text-[#093B2C]" />
                  )
                ) : isMilestone ? (
                  <Gift className="h-3.5 w-3.5 text-[#F5B041]/85" />
                ) : (
                  <span className="tabular-nums text-[11px] font-semibold text-emerald-100/50">
                    {slotNumber}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Status line */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          {nextReward ? (
            <div className="flex items-center gap-1.5 font-medium text-emerald-50">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#F5B041]" />
              <span>
                <strong className="tabular-nums font-bold text-[#F5B041]">
                  {nextReward.stamps_required - safeStamps} more
                </strong>{' '}
                for {nextReward.title}
              </span>
            </div>
          ) : latestUnlocked ? (
            <div className="flex items-center gap-1.5 rounded-full bg-[#F5B041] px-2.5 py-0.5 text-[11px] font-bold text-[#093B2C]">
              <Gift className="h-3 w-3 shrink-0" />
              <span>Unlocked: {latestUnlocked.title}</span>
            </div>
          ) : (
            <span className="font-medium text-emerald-100/80">
              Collect stamps on every visit
            </span>
          )}

          {bonusStamps > 0 && (
            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-bold text-[#F5B041]" style={{ background: 'rgba(245, 176, 65, 0.16)' }}>
              +{bonusStamps} extra
            </span>
          )}
        </div>
        {/* Reward milestone roadmap pills on card (so saved PNG/PDF shows upcoming perks) */}
        {sortedRewards.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {sortedRewards.slice(0, 6).map((reward) => {
              const reached = safeStamps >= reward.stamps_required;
              const isNext = nextReward?.id === reward.id;
              return (
                <div
                  key={reward.id}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  style={
                    reached
                      ? {
                          background: '#F5B041',
                          color: '#093B2C',
                        }
                      : isNext
                        ? {
                            background: 'rgba(245, 176, 65, 0.18)',
                            color: '#FBD37A',
                            border: '1px solid rgba(245, 176, 65, 0.55)',
                          }
                        : {
                            background: 'rgba(255, 255, 255, 0.08)',
                            color: 'rgba(236, 253, 245, 0.85)',
                            border: '1px solid rgba(255, 255, 255, 0.14)',
                          }
                  }
                >
                  <span className="tabular-nums font-extrabold">{reward.stamps_required}</span>
                  <span>{reward.title}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Perforated ticket divider */}
      <div className="relative border-t border-dashed border-white/25">
        <span
          className="block h-4 w-4 rounded-full"
          style={{
            position: 'absolute',
            left: '-8px',
            top: '0px',
            transform: 'translateY(-50%)',
            background: '#F7F4EE',
          }}
        />
        <span
          className="block h-4 w-4 rounded-full"
          style={{
            position: 'absolute',
            right: '-8px',
            top: '0px',
            transform: 'translateY(-50%)',
            background: '#F7F4EE',
          }}
        />
      </div>

      {/* Bottom strip with QR */}
      <div className="flex items-center justify-between gap-4 px-5 py-3.5" style={{ background: 'rgba(6, 36, 27, 0.45)' }}>
        <div className="min-w-0">
          <div className="text-[10px] font-semibold tracking-wider text-emerald-100/60 uppercase">
            Updated
          </div>
          <div className="mt-0.5 text-[12px] font-semibold text-white">
            {formatDateTime(updatedAt)}
          </div>
          <div className="mt-1 text-[10.5px] leading-snug text-emerald-100/70">
            Scan QR anytime to check your live stamp balance
          </div>
        </div>

        <div className="shrink-0 rounded-xl bg-white p-1.5 shadow-sm">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="Scan to check live loyalty balance"
              className="block h-[60px] w-[60px]"
            />
          ) : (
            <div className="flex h-[60px] w-[60px] items-center justify-center bg-stone-100 text-[9px] text-stone-400">
              QR
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export function LoyaltyCard({
  showExportActions = true,
  ...cardProps
}: LoyaltyCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [cardNode, setCardNode] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const targetUrl = publicSiteUrl || window.location.origin;
    QRCode.toDataURL(targetUrl, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#093B2C',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Leave empty fallback
      });
    return () => {
      active = false;
    };
  }, []);

  const handleExport = async (kind: 'png' | 'pdf') => {
    if (!cardNode || exporting) return;
    setExporting(kind);
    setExportMessage(null);
    const filename = `${sanitizeFilename(cardProps.brandName)}-${sanitizeFilename(cardProps.customerName || 'card')}`;
    try {
      if (kind === 'png') {
        await downloadCardPng(cardNode, filename);
        setExportMessage('Saved PNG card to your device.');
      } else {
        await downloadCardPdf(cardNode, filename);
        setExportMessage('Saved PDF card to your device.');
      }
    } catch {
      setExportMessage('Could not export right now. Please try again.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="w-full max-w-[440px] mx-auto">
      <LoyaltyCardVisual ref={setCardNode} {...cardProps} qrDataUrl={qrDataUrl} />

      {showExportActions && (
        <div className="mt-4 space-y-2">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleExport('png')}
              disabled={exporting !== null}
              className="btn-primary flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold cursor-pointer"
            >
              {exporting === 'png' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Download PNG</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              disabled={exporting !== null}
              className="btn-secondary flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold cursor-pointer"
            >
              {exporting === 'pdf' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4" />
              )}
              <span>Download PDF</span>
            </button>
          </div>
          {exportMessage && (
            <p className="text-center text-xs font-medium text-[#0F5A43]" role="status">
              {exportMessage}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
