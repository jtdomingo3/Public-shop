import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Clock,
  Loader2,
  PartyPopper,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import appLogo from '../assets/app-logo.png';
import {
  supabase,
  type CheckClaimStatusResponse,
  type RewardItem,
  type ShopSettings,
  type SubmitClaimResponse,
} from '../lib/supabase';
import {
  clearActivePendingClaim,
  formatPhoneDisplay,
  getActivePendingClaim,
  getOrCreateDeviceId,
  getSavedProfile,
  isValidPhMobile,
  normalizePhone,
  saveActivePendingClaim,
  saveProfile,
} from '../lib/identity';
import { LoyaltyCard } from './LoyaltyCard';

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 5 * 60 * 1000;

interface ClaimViewProps {
  token: string;
  settings: ShopSettings;
  rewards: RewardItem[];
  onGoHome: () => void;
}

type ClaimStage = 'form' | 'pending' | 'approved' | 'rejected' | 'timeout';

export function ClaimView({ token, settings, rewards, onGoHome }: ClaimViewProps) {
  const initialProfile = getSavedProfile();
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [fullName, setFullName] = useState(initialProfile.full_name);
  const [phone, setPhone] = useState(initialProfile.phone);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [stage, setStage] = useState<ClaimStage>('form');
  const [claimId, setClaimId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [approvedData, setApprovedData] = useState<{
    stampsAwarded: number;
    totalStamps: number;
    fullName: string;
  } | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const tickTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  }, []);

  const checkStatusOnce = useCallback(
    async (activeClaimId: string, startedAt: number) => {
      if (inFlightRef.current) return;
      if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
        stopPolling();
        setStage('timeout');
        return;
      }

      inFlightRef.current = true;
      try {
        const { data, error } = await supabase.rpc('check_claim_status', {
          p_claim_id: activeClaimId,
          p_device_id: deviceId,
        });

        if (error) {
          return;
        }

        const res = (data || {}) as CheckClaimStatusResponse;
        if (!res.ok) {
          stopPolling();
          clearActivePendingClaim();
          setErrorMsg(res.error || 'Could not check your stamp request status.');
          setStage('form');
          return;
        }

        if (res.status === 'approved') {
          stopPolling();
          clearActivePendingClaim();
          setApprovedData({
            stampsAwarded: Number(res.stamps_awarded ?? 1),
            totalStamps: Number(res.total_stamps ?? 0),
            fullName: res.full_name || fullName.trim() || 'Valued Customer',
          });
          setStage('approved');
        } else if (res.status === 'rejected') {
          stopPolling();
          clearActivePendingClaim();
          setStage('rejected');
        }
      } finally {
        inFlightRef.current = false;
      }
    },
    [deviceId, fullName, stopPolling],
  );

  const beginPolling = useCallback(
    (activeClaimId: string, startedAt: number) => {
      stopPolling();
      setClaimId(activeClaimId);
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
      setStage('pending');

      void checkStatusOnce(activeClaimId, startedAt);
      pollTimerRef.current = window.setInterval(() => {
        void checkStatusOnce(activeClaimId, startedAt);
      }, POLL_INTERVAL_MS);

      tickTimerRef.current = window.setInterval(() => {
        const seconds = Math.floor((Date.now() - startedAt) / 1000);
        setElapsedSec(seconds);
        if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
          stopPolling();
          setStage('timeout');
        }
      }, 1000);
    },
    [checkStatusOnce, stopPolling],
  );

  // Resume recent pending claim for the same QR token across accidental page reloads
  useEffect(() => {
    if (!token) return;
    const saved = getActivePendingClaim(token);
    if (saved) {
      setFullName(saved.full_name);
      setPhone(saved.phone);
      beginPolling(saved.claim_id, saved.started_at);
    }
    return () => {
      stopPolling();
    };
    // Run only when token changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedName = fullName.trim();
    const normalizedPhone = normalizePhone(phone);

    if (trimmedName.length < 2) {
      setErrorMsg('Please enter your full name so the counter can recognize your request.');
      return;
    }

    if (!isValidPhMobile(normalizedPhone)) {
      setErrorMsg('Enter a valid Philippine mobile number (e.g. 0917 123 4567).');
      return;
    }

    saveProfile({ full_name: trimmedName, phone: normalizedPhone });
    setPhone(normalizedPhone);
    setSubmitting(true);

    try {
      const { data, error } = await supabase.rpc('submit_claim', {
        p_token: token,
        p_phone: normalizedPhone,
        p_full_name: trimmedName,
        p_device_id: deviceId,
      });

      if (error) {
        setErrorMsg(error.message || 'Unable to submit stamp request.');
        return;
      }

      const res = (data || {}) as SubmitClaimResponse;
      if (!res.ok || !res.claim_id) {
        setErrorMsg(res.error || 'Could not submit your stamp request. Please scan the latest QR code.');
        return;
      }

      const startedAt = Date.now();
      saveActivePendingClaim({
        claim_id: res.claim_id,
        token,
        full_name: trimmedName,
        phone: normalizedPhone,
        started_at: startedAt,
      });

      if (res.status === 'rejected') {
        clearActivePendingClaim();
        setStage('rejected');
        return;
      }

      beginPolling(res.claim_id, startedAt);
    } catch {
      setErrorMsg('Network error. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryPolling = () => {
    if (!claimId) {
      setStage('form');
      return;
    }
    beginPolling(claimId, Date.now());
  };

  const handleResetToForm = () => {
    stopPolling();
    clearActivePendingClaim();
    setClaimId(null);
    setErrorMsg(null);
    setStage('form');
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  };

  if (!token) {
    return (
      <div className="mx-auto flex min-h-[85dvh] w-full max-w-md flex-col justify-center px-4 py-10">
        <div className="card-elevated rounded-[26px] p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FEF2F2] text-[#C02626]">
            <QrCode className="h-7 w-7" />
          </div>
          <h1 className="mt-4 font-display text-xl font-extrabold text-[#0F2137]">
            Missing QR Code Token
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#3B536E]">
            Please scan the QR code displayed at the {settings.brand_name} counter to claim your stamp.
          </p>
          <button
            type="button"
            onClick={onGoHome}
            className="btn-primary mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>View Shop Info &amp; Check Stamps</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-lg px-4 pt-4 pb-12 sm:px-6 lg:max-w-4xl lg:pt-8">
      {/* Compact Brand Bar */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[#3B536E] transition hover:bg-[#E6EFF9] hover:text-[#0F2137] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Shop Info</span>
        </button>

        <div className="flex min-w-0 items-center gap-2">
          <img
            src={appLogo}
            alt=""
            className="h-7 w-7 shrink-0 rounded-lg object-cover ring-1 ring-[#0B5CAD]/20"
          />
          <span className="truncate font-display text-sm font-extrabold text-[#0F2137]">
            {settings.brand_name}
          </span>
        </div>
      </div>

      {/* Stage: Form (2-column split on PC showing rewards preview; zero Owner Login link) */}
      {stage === 'form' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
          <div className="card-elevated overflow-hidden rounded-[26px]">
            <div className="px-6 py-5 text-white" style={{ background: 'linear-gradient(140deg, #1676D4 0%, #063263 100%)' }}>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-[11px] font-semibold text-[#F7B94B]">
              <Sparkles className="h-3 w-3" />
              QR Scan Detected
            </div>
            <h1 className="mt-2.5 font-display text-2xl font-extrabold tracking-tight">
              Claim Your Stamp
            </h1>
            <p className="mt-1 text-sm text-sky-50/85">
              Enter your details below and wait a moment for the counter to approve.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            {errorMsg && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-[#FEF2F2] px-4 py-3 text-sm text-[#C02626]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label htmlFor="claim-name" className="mb-1.5 block text-xs font-bold tracking-wide text-[#3B536E] uppercase">
                Full Name
              </label>
              <input
                id="claim-name"
                type="text"
                autoComplete="name"
                placeholder="Juan Dela Cruz"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full rounded-xl border border-[#B6CBE2] bg-[#F7FAFF] px-4 py-3 text-[15px] font-medium text-[#0F2137] placeholder:text-[#8EA3BA] focus:border-[#0B5CAD] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="claim-phone" className="mb-1.5 block text-xs font-bold tracking-wide text-[#3B536E] uppercase">
                Mobile Number
              </label>
              <input
                id="claim-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0917 123 4567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                className="w-full rounded-xl border border-[#B6CBE2] bg-[#F7FAFF] px-4 py-3 text-[15px] font-medium text-[#0F2137] placeholder:text-[#8EA3BA] focus:border-[#0B5CAD] focus:bg-white focus:outline-none"
              />
              <p className="mt-1.5 text-[11.5px] text-[#647D99]">
                We automatically accept 09..., +639..., or 639... formats.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-[15px] font-bold cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Sending Request...</span>
                </>
              ) : (
                <>
                  <Award className="h-4 w-4 text-[#F7B94B]" />
                  <span>Request Stamp</span>
                </>
              )}
            </button>
          </form>

          {rewards.length > 0 && (
            <div className="border-t border-[#D6E3F0] bg-[#F0F6FC]/70 px-6 py-4 lg:hidden">
              <p className="text-[11px] font-bold tracking-wider text-[#647D99] uppercase">
                Available Rewards
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[...rewards]
                  .sort((a, b) => a.stamps_required - b.stamps_required)
                  .slice(0, 4)
                  .map((r) => (
                    <span
                      key={r.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#D6E3F0] bg-white px-3 py-1 text-xs font-semibold text-[#0F2137]"
                    >
                      <span className="tabular-nums font-extrabold text-[#0B5CAD]">
                        {r.stamps_required}
                      </span>
                      <span>{r.title}</span>
                    </span>
                  ))}
              </div>
            </div>
          )}
          </div>

          <aside className="card-elevated hidden rounded-[26px] p-6 lg:block">
            <p className="text-[11px] font-bold tracking-[0.12em] text-[#0B5CAD] uppercase">
              Rewards You Can Unlock
            </p>
            <h2 className="mt-1 font-display text-lg font-extrabold text-[#0F2137]">
              {settings.brand_name}
            </h2>
            {settings.hours && (
              <p className="mt-1 text-xs text-[#647D99]">{settings.hours}</p>
            )}
            {rewards.length > 0 ? (
              <ul className="mt-4 space-y-2.5">
                {[...rewards]
                  .sort((a, b) => a.stamps_required - b.stamps_required)
                  .map((r) => (
                    <li
                      key={r.id}
                      className="flex items-start gap-3 rounded-2xl border border-[#D6E3F0] bg-[#F5F9FF] p-3"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF3FC] font-display text-sm font-extrabold tabular-nums text-[#0B5CAD]">
                        {r.stamps_required}
                      </span>
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold text-[#0F2137]">
                          {r.title}
                        </div>
                        {r.description && (
                          <p className="text-xs text-[#647D99]">{r.description}</p>
                        )}
                      </div>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="mt-4 text-xs text-[#647D99]">
                Collect stamps on every visit to unlock perks!
              </p>
            )}
          </aside>
        </div>
      )}

      {/* Stage: Pending */}
      {stage === 'pending' && (
        <div className="card-elevated rounded-[26px] p-7 text-center">
          <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
            <span className="animate-pulse-ring absolute inset-0 rounded-full bg-[#F7B94B]/40" />
            <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[#FFF7E6] text-[#D98A1C] ring-4 ring-[#F7B94B]/25">
              <Clock className="h-8 w-8" />
            </div>
          </div>

          <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight text-[#0F2137]">
            Waiting for counter approval...
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#3B536E]">
            Please keep this screen open while staff confirms your stamp request.
          </p>

          <div className="mt-5 rounded-2xl border border-[#D6E3F0] bg-[#F0F6FC] px-4 py-3.5 text-left">
            <div className="flex items-center justify-between text-xs text-[#647D99]">
              <span className="font-semibold uppercase tracking-wider">Request Details</span>
              <span className="tabular-nums font-mono font-bold text-[#0B5CAD]">
                {formatTimer(elapsedSec)}
              </span>
            </div>
            <div className="mt-1.5 font-display text-base font-bold text-[#0F2137]">
              {fullName.trim()}
            </div>
            <div className="font-mono text-xs text-[#3B536E]">
              {formatPhoneDisplay(phone)}
            </div>
          </div>

          <div className="mt-5 flex items-center justify-center gap-2 text-xs font-medium text-[#647D99]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0B5CAD]" />
            <span>Checking automatically every 2 seconds</span>
          </div>

          <button
            type="button"
            onClick={handleResetToForm}
            className="mt-6 text-xs font-semibold text-[#647D99] underline underline-offset-2 hover:text-[#0F2137] cursor-pointer"
          >
            Cancel &amp; start a new request
          </button>
        </div>
      )}

      {/* Stage: Approved */}
      {stage === 'approved' && approvedData && (
        <div className="space-y-5 animate-stamp-pop">
          <div className="overflow-hidden rounded-[24px] p-5 text-center text-white" style={{ background: 'linear-gradient(135deg, #0B5CAD 0%, #1575D6 100%)', border: '1px solid rgba(247, 185, 75, 0.5)' }}>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F7B94B] text-[#063263] shadow-md">
              <PartyPopper className="h-6 w-6" />
            </div>
            <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight">
              +{approvedData.stampsAwarded}{' '}
              {approvedData.stampsAwarded === 1 ? 'Stamp' : 'Stamps'} Approved!
            </h1>
            <p className="mt-1 text-sm text-sky-50/90">
              Thank you for visiting {settings.brand_name}. Save your updated card below.
            </p>
          </div>

          <LoyaltyCard
            brandName={settings.brand_name}
            tagline={settings.tagline}
            customerName={approvedData.fullName}
            phone={phone}
            totalStamps={approvedData.totalStamps}
            updatedAt={new Date().toISOString()}
            rewards={rewards}
          />

          <button
            type="button"
            onClick={onGoHome}
            className="btn-secondary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>View All Rewards &amp; Shop Info</span>
          </button>
        </div>
      )}

      {/* Stage: Rejected */}
      {stage === 'rejected' && (
        <div className="card-elevated rounded-[26px] p-7 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FEF2F2] text-[#C02626]">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0F2137]">
            Request Not Approved
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#3B536E]">
            Please verify your visit details with the counter staff so they can help confirm your stamp.
          </p>
          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              onClick={handleResetToForm}
              className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Try Again</span>
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="btn-secondary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold cursor-pointer"
            >
              <span>Check My Stamps</span>
            </button>
          </div>
        </div>
      )}

      {/* Stage: Timeout */}
      {stage === 'timeout' && (
        <div className="card-elevated rounded-[26px] p-7 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FFF7E6] text-[#B87010]">
            <Clock className="h-8 w-8" />
          </div>
          <h1 className="mt-4 font-display text-xl font-extrabold text-[#0F2137]">
            Still Waiting for Approval
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#3B536E]">
            We paused automatic checking after 5 minutes. If the counter just tapped approve, check again below.
          </p>
          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              onClick={handleRetryPolling}
              className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Check Again</span>
            </button>
            <button
              type="button"
              onClick={handleResetToForm}
              className="btn-secondary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold cursor-pointer"
            >
              <span>Submit New Request</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
