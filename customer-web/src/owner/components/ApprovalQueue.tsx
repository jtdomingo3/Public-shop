import { useEffect, useState } from 'react';
import {
  Ban,
  BellRing,
  Check,
  ChevronDown,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ownerSupabase,
  type ApproveClaimResponse,
  type PendingClaimRow,
  type RejectClaimResponse,
} from '../lib/ownerTypes';
import { formatPhoneDisplay, formatTime, normalizePhone, relativeAge } from '../lib/format';

interface ApprovalQueueProps {
  claims: PendingClaimRow[];
  activeClaimId: string | null;
  popupOpen: boolean;
  onSelectClaim: (claimId: string) => void;
  onTogglePopup: (open: boolean) => void;
  onClaimResolved: (claimId: string, toast: string) => void;
  onQrRotated: (newToken: string | null) => void;
  onError: (msg: string) => void;
}

interface LookupStatus {
  loading: boolean;
  isReturning: boolean;
  totalStamps: number;
}

export function ApprovalQueue({
  claims,
  activeClaimId,
  popupOpen,
  onSelectClaim,
  onTogglePopup,
  onClaimResolved,
  onQrRotated,
  onError,
}: ApprovalQueueProps) {
  const [stampCount, setStampCount] = useState(1);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lookup, setLookup] = useState<LookupStatus>({
    loading: false,
    isReturning: false,
    totalStamps: 0,
  });
  const [, setClockTick] = useState(0);

  const activeClaim = claims.find((c) => c.id === activeClaimId) || claims[0] || null;

  // Tick every 10s so "Xs ago" stays fresh
  useEffect(() => {
    if (claims.length === 0) return;
    const id = window.setInterval(() => setClockTick((t) => t + 1), 10000);
    return () => window.clearInterval(id);
  }, [claims.length]);

  // Reset stamp selector & query customer status when active claim changes
  useEffect(() => {
    if (!activeClaim) return;
    setStampCount(1);

    let cancelled = false;
    setLookup({ loading: true, isReturning: false, totalStamps: 0 });

    const normPhone = normalizePhone(activeClaim.phone);
    (async () => {
      try {
        const { data: customer } = await ownerSupabase
          .from('customers')
          .select('id')
          .eq('phone', normPhone)
          .maybeSingle();

        if (!customer?.id) {
          if (!cancelled) {
            setLookup({ loading: false, isReturning: false, totalStamps: 0 });
          }
          return;
        }

        const { data: ledgerRows } = await ownerSupabase
          .from('stamp_ledger')
          .select('delta')
          .eq('customer_id', customer.id);

        const total = Array.isArray(ledgerRows)
          ? ledgerRows.reduce((sum, row) => sum + Number(row.delta ?? 0), 0)
          : 0;

        if (!cancelled) {
          setLookup({ loading: false, isReturning: true, totalStamps: total });
        }
      } catch {
        if (!cancelled) {
          setLookup({ loading: false, isReturning: false, totalStamps: 0 });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeClaim?.id, activeClaim?.phone]);

  if (claims.length === 0) return null;

  const handleApprove = async () => {
    if (!activeClaim || busyAction) return;
    const safeCount = Math.max(1, Math.min(50, Math.floor(stampCount)));
    setBusyAction('approve');
    try {
      const { data, error } = await ownerSupabase.rpc('approve_claim', {
        p_claim_id: activeClaim.id,
        p_stamps: safeCount,
      });

      if (error) {
        onError(error.message || 'Could not approve claim.');
        return;
      }

      const res = (data || {}) as ApproveClaimResponse;
      if (!res.ok) {
        onError(res.error || 'Could not approve claim.');
        return;
      }

      onClaimResolved(
        activeClaim.id,
        `Approved +${safeCount} ${safeCount === 1 ? 'stamp' : 'stamps'} for ${activeClaim.full_name}`,
      );
    } catch {
      onError('Network error while approving claim.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReject = async (action: 'reject' | 'block' | 'block_rotate') => {
    if (!activeClaim || busyAction) return;
    const shouldBlock = action === 'block' || action === 'block_rotate';
    const shouldRotate = action === 'block_rotate';
    setBusyAction(action);

    try {
      const { data, error } = await ownerSupabase.rpc('reject_claim', {
        p_claim_id: activeClaim.id,
        p_block: shouldBlock,
        p_rotate_qr: shouldRotate,
      });

      if (error) {
        onError(error.message || 'Could not update claim.');
        return;
      }

      const res = (data || {}) as RejectClaimResponse;
      if (!res.ok) {
        onError(res.error || 'Could not update claim.');
        return;
      }

      if (shouldRotate) {
        onQrRotated(res.new_token ?? null);
      }

      const label =
        action === 'block_rotate'
          ? `Blocked ${activeClaim.full_name} & rotated QR`
          : action === 'block'
            ? `Blocked ${activeClaim.full_name}`
            : `Rejected request from ${activeClaim.full_name}`;
      onClaimResolved(activeClaim.id, label);
    } catch {
      onError('Network error while rejecting claim.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <>
      {/* Persistent Top Pending Queue Bar (always visible across tabs) */}
      <div className="sticky top-[56px] z-30 border-b border-[#F7B94B]/60 bg-[#FFF8E7] px-3 py-2 shadow-xs">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onTogglePopup(true)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
          >
            <span className="animate-urgent-pulse inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D98A1C] text-white">
              <BellRing className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="tabular-nums rounded-md bg-[#B54708] px-1.5 py-0.5 text-[10px] font-extrabold text-white uppercase">
                  {claims.length} Pending
                </span>
                <span className="truncate font-display text-sm font-bold text-[#0F2137]">
                  {activeClaim?.full_name}
                </span>
              </div>
              <div className="truncate text-[11px] font-medium text-[#7A3F0C]">
                Tap to review &amp; approve stamp requests
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onTogglePopup(true)}
            className="btn-primary shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
          >
            Review
          </button>
        </div>

        {claims.length > 1 && (
          <div className="mx-auto mt-2 flex max-w-3xl gap-1.5 overflow-x-auto pb-0.5">
            {claims.map((claim, idx) => {
              const selected = activeClaim?.id === claim.id;
              return (
                <button
                  key={claim.id}
                  type="button"
                  onClick={() => {
                    onSelectClaim(claim.id);
                    onTogglePopup(true);
                  }}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold transition cursor-pointer ${
                    selected
                      ? 'border-[#0B5CAD] bg-[#0B5CAD] text-white'
                      : 'border-[#E6C27A] bg-white text-[#3B536E] hover:border-[#D98A1C]'
                  }`}
                >
                  #{idx + 1} {claim.full_name.split(' ')[0]}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Real-Time Scan Approval Popup */}
      {popupOpen && activeClaim && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0A1D33]/60 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="approval-modal-title"
        >
          <div className="animate-modal-in w-full max-w-md overflow-hidden rounded-[26px] bg-white shadow-2xl">
            {/* Popup header */}
            <div
              className="flex items-center justify-between gap-3 px-5 py-4 text-white"
              style={{ background: 'linear-gradient(135deg, #0B5CAD 0%, #063263 100%)' }}
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F7B94B] text-[#063263]">
                  <Sparkles className="h-5 w-5" />
                </span>
                <div>
                  <h2 id="approval-modal-title" className="font-display text-base font-extrabold leading-tight">
                    New Stamp Request
                  </h2>
                  <p className="text-[11.5px] text-sky-100/85">
                    {claims.length > 1 ? `${claims.length} waiting in queue` : 'Confirm customer visit at counter'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Minimize popup"
                onClick={() => onTogglePopup(false)}
                className="rounded-xl p-2 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <ChevronDown className="h-5 w-5" />
              </button>
            </div>

            {/* Queue switcher inside popup when rush-hour hits */}
            {claims.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto border-b border-[#D6E3F0] bg-[#F0F6FC] px-4 py-2">
                {claims.map((claim, idx) => {
                  const selected = activeClaim.id === claim.id;
                  return (
                    <button
                      key={claim.id}
                      type="button"
                      onClick={() => onSelectClaim(claim.id)}
                      className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                        selected
                          ? 'border-[#0B5CAD] bg-[#0B5CAD] text-white'
                          : 'border-[#B6CBE2] bg-white text-[#3B536E]'
                      }`}
                    >
                      {idx + 1}. {claim.full_name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="p-5">
              {/* Customer identity + live lookup badge */}
              <div className="rounded-2xl border border-[#D6E3F0] bg-[#F4F8FD] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {lookup.loading ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6EFF9] px-2.5 py-1 text-[11px] font-bold text-[#3B536E]">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Checking history...
                    </span>
                  ) : lookup.isReturning ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF3FC] px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-[#0B5CAD] uppercase">
                      <UserCheck className="h-3.5 w-3.5" />
                      RETURNING • {lookup.totalStamps} {lookup.totalStamps === 1 ? 'Stamp' : 'Stamps'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7E6] px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-[#B54708] uppercase">
                      <UserPlus className="h-3.5 w-3.5" />
                      NEW CUSTOMER
                    </span>
                  )}

                  <span className="tabular-nums text-[11.5px] font-semibold text-[#647D99]">
                    {formatTime(activeClaim.created_at)} • {relativeAge(activeClaim.created_at)}
                  </span>
                </div>

                <div className="mt-3 font-display text-2xl font-extrabold tracking-tight text-[#0F2137]">
                  {activeClaim.full_name}
                </div>
                <div className="mt-0.5 font-mono text-sm font-semibold text-[#3B536E]">
                  {formatPhoneDisplay(activeClaim.phone)}
                </div>
              </div>

              {/* Stamp selector */}
              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold tracking-wide text-[#3B536E] uppercase">
                    Stamps to Award
                  </span>
                  <span className="tabular-nums text-xs font-semibold text-[#0B5CAD]">
                    New total: {lookup.totalStamps + stampCount}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStampCount(preset)}
                      className={`tabular-nums rounded-xl border py-2.5 text-sm font-extrabold transition cursor-pointer ${
                        stampCount === preset
                          ? 'border-[#0B5CAD] bg-[#0B5CAD] text-white shadow-sm'
                          : 'border-[#B6CBE2] bg-white text-[#0F2137] hover:bg-[#E6EFF9]'
                      }`}
                    >
                      +{preset}
                    </button>
                  ))}

                  <div className="flex items-center justify-between rounded-xl border border-[#B6CBE2] bg-white px-1">
                    <button
                      type="button"
                      aria-label="Decrease stamps"
                      onClick={() => setStampCount((c) => Math.max(1, c - 1))}
                      className="rounded-lg p-1.5 text-[#3B536E] hover:bg-[#E6EFF9] cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      aria-label="Custom stamp count"
                      value={stampCount}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setStampCount(Number.isFinite(val) ? Math.max(1, Math.min(50, val)) : 1);
                      }}
                      className="w-8 bg-transparent text-center tabular-nums text-sm font-extrabold text-[#0F2137] focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Increase stamps"
                      onClick={() => setStampCount((c) => Math.min(50, c + 1))}
                      className="rounded-lg p-1.5 text-[#3B536E] hover:bg-[#E6EFF9] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Action buttons */}
              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={busyAction !== null}
                  className="btn-primary flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-4 text-base font-extrabold shadow-md cursor-pointer"
                >
                  {busyAction === 'approve' ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Check className="h-5 w-5 stroke-[3] text-[#F7B94B]" />
                  )}
                  <span className="tabular-nums">Approve (+{stampCount})</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleReject('reject')}
                    disabled={busyAction !== null}
                    className="btn-secondary flex items-center justify-center gap-1.5 rounded-xl px-3 py-3 text-sm font-bold cursor-pointer"
                  >
                    {busyAction === 'reject' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <X className="h-4 w-4 text-[#C02626]" />
                    )}
                    <span>Reject</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleReject('block')}
                    disabled={busyAction !== null}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-[#FEF2F2] px-3 py-3 text-sm font-bold text-[#C02626] transition hover:bg-red-100 disabled:opacity-55 cursor-pointer"
                  >
                    {busyAction === 'block' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Ban className="h-4 w-4" />
                    )}
                    <span>Block</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleReject('block_rotate')}
                  disabled={busyAction !== null}
                  className="btn-danger flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold cursor-pointer"
                >
                  {busyAction === 'block_rotate' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" />
                  )}
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Block &amp; Rotate QR</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
