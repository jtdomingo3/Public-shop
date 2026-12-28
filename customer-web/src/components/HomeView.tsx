import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Gift,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  Receipt,
  Search,
  Sparkles,
  UserRound,
} from 'lucide-react';
import appLogo from '../assets/app-logo.png';
import { supabase, type CheckCustomerStatusResponse, type RewardItem, type ShopSettings } from '../lib/supabase';
import {
  formatDateTime,
  formatPrice,
  getSavedProfile,
  isValidPhMobile,
  normalizePhone,
  saveProfile,
} from '../lib/identity';
import { LoyaltyCard } from './LoyaltyCard';

interface HomeViewProps {
  settings: ShopSettings;
  rewards: RewardItem[];
  loadingMeta: boolean;
  metaError: string | null;
  onOpenOwner: () => void;
}

export function HomeView({ settings, rewards, loadingMeta, metaError, onOpenOwner }: HomeViewProps) {
  const initialProfile = getSavedProfile();
  const [phoneInput, setPhoneInput] = useState(initialProfile.phone);
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [customerStatus, setCustomerStatus] = useState<{
    phone: string;
    display_name: string;
    total_stamps: number;
    last_visit_at: string | null;
  } | null>(null);

  const sortedRewards = [...rewards].sort((a, b) => a.stamps_required - b.stamps_required);
  const phoneDial = settings.contact_number.trim().replace(/[^\d+]/g, '');

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizePhone(phoneInput);
    if (!isValidPhMobile(normalized)) {
      setLookupError('Enter a valid Philippine mobile number (e.g. 0917 123 4567).');
      setCustomerStatus(null);
      setNotFound(false);
      return;
    }

    setSearching(true);
    setLookupError(null);
    setNotFound(false);

    try {
      const { data, error } = await supabase.rpc('check_customer_status', {
        p_phone: normalized,
      });

      if (error) {
        setLookupError(error.message || 'Unable to check your stamps right now.');
        setCustomerStatus(null);
        return;
      }

      const result = (data || {}) as CheckCustomerStatusResponse;
      if (!result.found) {
        setCustomerStatus(null);
        setNotFound(true);
        return;
      }

      const displayName = result.display_name || initialProfile.full_name || 'Valued Customer';
      saveProfile({ full_name: displayName, phone: normalized });
      setPhoneInput(normalized);
      setCustomerStatus({
        phone: normalized,
        display_name: displayName,
        total_stamps: Number(result.total_stamps ?? 0),
        last_visit_at: result.last_visit_at ?? null,
      });
    } catch {
      setLookupError('Network error. Please check your connection and try again.');
      setCustomerStatus(null);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-5 pb-14 sm:px-6 lg:px-8 lg:pt-8 lg:pb-16">
      {/* Desktop Top Utility Bar with Owner Login (never rendered on /claim QR scans) */}
      <div className="mb-3 hidden items-center justify-between md:flex">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#647D99]">
          <span className="inline-block h-2 w-2 rounded-full bg-[#0E7C5A]" />
          <span>Live Digital Loyalty &amp; Rewards Portal</span>
        </div>
        <button
          type="button"
          onClick={onOpenOwner}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#B6CBE2] bg-white px-3.5 py-2 text-xs font-bold text-[#0B5CAD] shadow-xs transition hover:border-[#0B5CAD] hover:bg-[#EAF3FC] cursor-pointer"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Owner Login</span>
        </button>
      </div>

      {/* Shop Header Card (full-width split on PC, stacked on mobile) */}
      <header
        className="relative overflow-hidden rounded-[26px] p-6 text-white shadow-sm lg:p-8"
        style={{ background: 'linear-gradient(135deg, #1676D4 0%, #0A4E94 60%, #052B57 100%)' }}
      >
        <div
          className="pointer-events-none absolute -top-12 -right-10 h-56 w-56 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(124, 196, 255, 0.30), transparent 70%)' }}
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <img
              src={appLogo}
              alt={settings.brand_name}
              className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-md ring-2 ring-[#F7B94B]/50 lg:h-16 lg:w-16"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-[#F7B94B] uppercase">
                Digital Loyalty Card
              </p>
              <h1 className="mt-0.5 font-display text-[clamp(1.5rem,3vw,2.25rem)] leading-tight font-extrabold tracking-tight text-white">
                {loadingMeta ? 'Loading shop...' : settings.brand_name}
              </h1>
              {settings.tagline && (
                <p className="mt-1 max-w-xl text-sm leading-relaxed text-sky-50/90 lg:text-[15px]">
                  {settings.tagline}
                </p>
              )}
            </div>
          </div>

          {(settings.hours || settings.address || phoneDial) && (
            <div className="space-y-2 border-t border-white/15 pt-4 text-[13px] text-sky-50/95 lg:min-w-[300px] lg:border-t-0 lg:border-l lg:pt-0 lg:pl-7">
              {settings.hours && (
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#F7B94B]" />
                  <span>{settings.hours}</span>
                </div>
              )}
              {settings.address && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#F7B94B]" />
                  <span>{settings.address}</span>
                </div>
              )}
              {phoneDial && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <a
                    href={`tel:${phoneDial}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#063263] transition hover:bg-sky-50"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    <span>Call {settings.contact_number}</span>
                  </a>
                  <a
                    href={`sms:${phoneDial}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Text Shop</span>
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {metaError && (
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-red-200 bg-[#FEF2F2] px-4 py-3 text-sm text-[#C02626]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{metaError}</span>
        </div>
      )}

      {/* Responsive 2-column Bento Layout on PC, stacked cleanly on Phone */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:mt-6 lg:grid-cols-[1.12fr_0.88fr] lg:items-start lg:gap-6">
        {/* Left Column: Check My Stamps + Digital Loyalty Card */}
        <section className="card-elevated rounded-[24px] p-5 sm:p-6 lg:p-7">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3FC] text-[#0B5CAD]">
            <Search className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-tight text-[#0F2137]">
              Check My Stamps
            </h2>
            <p className="text-xs text-[#647D99]">
              Enter your mobile number to view and download your live card.
            </p>
          </div>
        </div>

        <form onSubmit={handleLookup} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <label htmlFor="lookup-phone" className="sr-only">
              Mobile Number
            </label>
            <input
              id="lookup-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0917 123 4567"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              className="w-full rounded-xl border border-[#B6CBE2] bg-[#F7FAFF] px-4 py-3 text-[15px] font-medium text-[#0F2137] placeholder:text-[#8EA3BA] focus:border-[#0B5CAD] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold whitespace-nowrap cursor-pointer"
          >
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{searching ? 'Checking...' : 'Check Stamps'}</span>
          </button>
        </form>

        {lookupError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#C02626]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{lookupError}</span>
          </div>
        )}

        {notFound && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#D6E3F0] bg-[#E6EFF9]/65 p-4 text-sm text-[#3B536E]">
            <UserRound className="mt-0.5 h-5 w-5 shrink-0 text-[#0B5CAD]" />
            <div>
              <p className="font-semibold text-[#0F2137]">No loyalty card found for this number yet</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#647D99]">
                Scan the QR code at the counter on your next visit to collect your first stamp!
              </p>
            </div>
          </div>
        )}

        {customerStatus && (
          <div className="mt-5 animate-stamp-pop">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#EAF3FC] px-3.5 py-2 text-xs text-[#0B5CAD]">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4" />
                Live Balance Found
              </span>
              {customerStatus.last_visit_at && (
                <span className="font-medium text-[#063263]/80">
                  Last visit: {formatDateTime(customerStatus.last_visit_at)}
                </span>
              )}
            </div>
            <LoyaltyCard
              brandName={settings.brand_name}
              tagline={settings.tagline}
              customerName={customerStatus.display_name}
              phone={customerStatus.phone}
              totalStamps={customerStatus.total_stamps}
              updatedAt={customerStatus.last_visit_at || new Date().toISOString()}
              rewards={sortedRewards}
            />
          </div>
        )}
        {!customerStatus && !notFound && !lookupError && (
          <div className="mt-5 hidden rounded-2xl border border-dashed border-[#B6CBE2] bg-[#F5F9FF] p-5 lg:block">
            <p className="font-display text-sm font-bold text-[#0F2137]">
              How to collect stamps
            </p>
            <div className="mt-3 grid grid-cols-3 gap-3 text-xs text-[#3B536E]">
              <div className="rounded-xl bg-white p-3 ring-1 ring-[#D6E3F0]">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#EAF3FC] font-display text-xs font-extrabold text-[#0B5CAD]">
                  1
                </span>
                <p className="mt-2 font-semibold text-[#0F2137]">Visit the shop</p>
                <p className="mt-0.5 text-[11px] text-[#647D99]">Drop off laundry at the counter.</p>
              </div>
              <div className="rounded-xl bg-white p-3 ring-1 ring-[#D6E3F0]">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#EAF3FC] font-display text-xs font-extrabold text-[#0B5CAD]">
                  2
                </span>
                <p className="mt-2 font-semibold text-[#0F2137]">Scan counter QR</p>
                <p className="mt-0.5 text-[11px] text-[#647D99]">Staff approves your stamp live.</p>
              </div>
              <div className="rounded-xl bg-white p-3 ring-1 ring-[#D6E3F0]">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#FFF7E6] font-display text-xs font-extrabold text-[#B45309]">
                  3
                </span>
                <p className="mt-2 font-semibold text-[#0F2137]">Unlock perks</p>
                <p className="mt-0.5 text-[11px] text-[#647D99]">Save your card as PNG or PDF.</p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Right Column: Rewards Roadmap + Services & Price List */}
      <div className="space-y-5 lg:space-y-6">
        {/* Rewards Roadmap */}
        <section className="card-elevated rounded-[24px] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF7E6] text-[#B87010]">
            <Gift className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-tight text-[#0F2137]">
              Rewards Roadmap
            </h2>
            <p className="text-xs text-[#647D99]">
              Collect stamps at the counter to unlock these perks.
            </p>
          </div>
        </div>

        {loadingMeta ? (
          <div className="mt-4 space-y-2.5">
            {[1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-[#E6EFF9]" />
            ))}
          </div>
        ) : sortedRewards.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#B6CBE2] bg-[#F0F6FC] px-4 py-6 text-center">
            <Gift className="mx-auto h-6 w-6 text-[#8EA3BA]" />
            <p className="mt-2 text-sm font-semibold text-[#3B536E]">Rewards coming soon</p>
            <p className="mt-0.5 text-xs text-[#647D99]">
              Keep collecting stamps — new reward milestones will appear here automatically.
            </p>
          </div>
        ) : (
          <ol className="mt-4 space-y-2.5">
            {sortedRewards.map((reward) => {
              const current = customerStatus?.total_stamps ?? null;
              const unlocked = current !== null && current >= reward.stamps_required;
              const remaining = current !== null ? Math.max(0, reward.stamps_required - current) : null;

              return (
                <li
                  key={reward.id}
                  className="flex items-start gap-3.5 rounded-2xl border p-3.5 transition"
                  style={
                    unlocked
                      ? { background: '#FFF7E6', borderColor: '#F7B94B' }
                      : { background: '#F7FAFF', borderColor: '#D6E3F0' }
                  }
                >
                  <div
                    className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl tabular-nums"
                    style={
                      unlocked
                        ? { background: '#D98A1C', color: '#FFFFFF' }
                        : { background: '#EAF3FC', color: '#0B5CAD' }
                    }
                  >
                    <span className="font-display text-base leading-none font-extrabold">
                      {reward.stamps_required}
                    </span>
                    <span className="text-[9px] font-bold tracking-wider uppercase">
                      {reward.stamps_required === 1 ? 'Stamp' : 'Stamps'}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-[15px] font-bold text-[#0F2137]">
                        {reward.title}
                      </h3>
                      {unlocked ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#0B5CAD] px-2.5 py-0.5 text-[11px] font-bold text-white">
                          <CheckCircle2 className="h-3 w-3" />
                          Unlocked
                        </span>
                      ) : remaining !== null ? (
                        <span className="tabular-nums text-[11px] font-semibold text-[#647D99]">
                          {remaining} more
                        </span>
                      ) : null}
                    </div>
                    {reward.description && (
                      <p className="mt-0.5 text-xs leading-relaxed text-[#3B536E]">
                        {reward.description}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

        {/* Services & Price List */}
        <section className="card-elevated rounded-[24px] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6EFF9] text-[#3B536E]">
            <Receipt className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-tight text-[#0F2137]">
              Services &amp; Price List
            </h2>
            <p className="text-xs text-[#647D99]">Current rates posted by the shop.</p>
          </div>
        </div>

        {loadingMeta ? (
          <div className="mt-4 space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-xl bg-[#E6EFF9]" />
            ))}
          </div>
        ) : !settings.services || settings.services.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#B6CBE2] bg-[#F0F6FC] px-4 py-6 text-center">
            <p className="text-sm font-semibold text-[#3B536E]">Ask at the counter for today&apos;s rates</p>
            <p className="mt-0.5 text-xs text-[#647D99]">
              Our service menu will be listed here once published.
            </p>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#D6E3F0]">
            {settings.services.map((service, index) => (
              <li
                key={`${service.name}-${index}`}
                className="flex items-baseline justify-between gap-4 py-3 first:pt-1 last:pb-1"
              >
                <span className="text-sm font-semibold text-[#0F2137]">{service.name}</span>
                <span className="shrink-0 tabular-nums text-right">
                  <span className="font-display text-[15px] font-extrabold text-[#0B5CAD]">
                    {formatPrice(service.price)}
                  </span>
                  {service.unit && (
                    <span className="ml-1 text-xs font-medium text-[#647D99]">/ {service.unit}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        </section>
      </div>
      </div>

      <footer className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-[#D6E3F0] pt-6 text-center text-xs text-[#647D99] sm:flex-row sm:text-left">
        <div>
          <p className="font-semibold text-[#3B536E]">{settings.brand_name}</p>
          <p className="mt-0.5">Scan the shop counter QR code to earn stamps on your next visit.</p>
        </div>
        <button
          type="button"
          onClick={onOpenOwner}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6E3F0] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#647D99] transition hover:border-[#0B5CAD] hover:text-[#0B5CAD] cursor-pointer"
        >
          <Lock className="h-3 w-3" />
          <span>Owner Login</span>
        </button>
      </footer>
    </div>
  );
}
