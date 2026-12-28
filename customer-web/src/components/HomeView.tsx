import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  Gift,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  Receipt,
  Search,
  Sparkles,
  UserRound,
} from 'lucide-react';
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
}

export function HomeView({ settings, rewards, loadingMeta, metaError }: HomeViewProps) {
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
    <div className="mx-auto w-full max-w-2xl px-4 pt-5 pb-14 sm:px-6">
      {/* Shop Header Card */}
      <header className="relative overflow-hidden rounded-[26px] p-6 text-white shadow-sm" style={{ background: 'linear-gradient(140deg, #12664C 0%, #0D4B38 60%, #083326 100%)' }}>
        <div
          className="pointer-events-none absolute -top-12 -right-10 h-40 w-40 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(245, 176, 65, 0.28), transparent 70%)' }}
        />
        <div className="relative flex items-start gap-3.5">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
            style={{ background: 'rgba(245, 176, 65, 0.2)', border: '1px solid rgba(245, 176, 65, 0.4)' }}
          >
            <Award className="h-6 w-6 text-[#F5B041]" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-[#F5B041] uppercase">
              Digital Loyalty Card
            </p>
            <h1 className="mt-0.5 font-display text-[clamp(1.5rem,4vw,2rem)] leading-tight font-extrabold tracking-tight text-white">
              {loadingMeta ? 'Loading shop...' : settings.brand_name}
            </h1>
            {settings.tagline && (
              <p className="mt-1 text-sm leading-relaxed text-emerald-50/85">{settings.tagline}</p>
            )}
          </div>
        </div>

        {(settings.hours || settings.address || phoneDial) && (
          <div className="relative mt-5 space-y-2 border-t border-white/15 pt-4 text-[13px] text-emerald-50/90">
            {settings.hours && (
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#F5B041]" />
                <span>{settings.hours}</span>
              </div>
            )}
            {settings.address && (
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#F5B041]" />
                <span>{settings.address}</span>
              </div>
            )}
            {phoneDial && (
              <div className="flex flex-wrap gap-2 pt-2">
                <a
                  href={`tel:${phoneDial}`}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#093B2C] transition hover:bg-emerald-50"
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
      </header>

      {metaError && (
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-red-200 bg-[#FEF3F2] px-4 py-3 text-sm text-[#B42318]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{metaError}</span>
        </div>
      )}

      {/* Check My Stamps Section */}
      <section className="card-elevated mt-5 rounded-[24px] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6F2ED] text-[#0F5A43]">
            <Search className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-tight text-[#1B1917]">
              Check My Stamps
            </h2>
            <p className="text-xs text-[#786F64]">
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
              className="w-full rounded-xl border border-[#C9BFAE] bg-[#FCFBF8] px-4 py-3 text-[15px] font-medium text-[#1B1917] placeholder:text-[#A39A8E] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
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
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-[#FEF3F2] px-3.5 py-2.5 text-sm text-[#B42318]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{lookupError}</span>
          </div>
        )}

        {notFound && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#E2DACB] bg-[#F1ECE2]/65 p-4 text-sm text-[#514A42]">
            <UserRound className="mt-0.5 h-5 w-5 shrink-0 text-[#0F5A43]" />
            <div>
              <p className="font-semibold text-[#1B1917]">No loyalty card found for this number yet</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#786F64]">
                Scan the QR code at the counter on your next visit to collect your first stamp!
              </p>
            </div>
          </div>
        )}

        {customerStatus && (
          <div className="mt-5 animate-stamp-pop">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#E6F2ED] px-3.5 py-2 text-xs text-[#0F5A43]">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4" />
                Live Balance Found
              </span>
              {customerStatus.last_visit_at && (
                <span className="font-medium text-[#093B2C]/80">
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
      </section>

      {/* Rewards Roadmap */}
      <section className="card-elevated mt-5 rounded-[24px] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEF6E6] text-[#B87010]">
            <Gift className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-tight text-[#1B1917]">
              Rewards Roadmap
            </h2>
            <p className="text-xs text-[#786F64]">
              Collect stamps at the counter to unlock these perks.
            </p>
          </div>
        </div>

        {loadingMeta ? (
          <div className="mt-4 space-y-2.5">
            {[1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-[#F1ECE2]" />
            ))}
          </div>
        ) : sortedRewards.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#C9BFAE] bg-[#F7F4EE] px-4 py-6 text-center">
            <Gift className="mx-auto h-6 w-6 text-[#A39A8E]" />
            <p className="mt-2 text-sm font-semibold text-[#514A42]">Rewards coming soon</p>
            <p className="mt-0.5 text-xs text-[#786F64]">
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
                      ? { background: '#FEF6E6', borderColor: '#F5B041' }
                      : { background: '#FCFBF8', borderColor: '#E2DACB' }
                  }
                >
                  <div
                    className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl tabular-nums"
                    style={
                      unlocked
                        ? { background: '#D98A1C', color: '#FFFFFF' }
                        : { background: '#E6F2ED', color: '#0F5A43' }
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
                      <h3 className="font-display text-[15px] font-bold text-[#1B1917]">
                        {reward.title}
                      </h3>
                      {unlocked ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#0F5A43] px-2.5 py-0.5 text-[11px] font-bold text-white">
                          <CheckCircle2 className="h-3 w-3" />
                          Unlocked
                        </span>
                      ) : remaining !== null ? (
                        <span className="tabular-nums text-[11px] font-semibold text-[#786F64]">
                          {remaining} more
                        </span>
                      ) : null}
                    </div>
                    {reward.description && (
                      <p className="mt-0.5 text-xs leading-relaxed text-[#514A42]">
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
      <section className="card-elevated mt-5 rounded-[24px] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F1ECE2] text-[#514A42]">
            <Receipt className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-tight text-[#1B1917]">
              Services &amp; Price List
            </h2>
            <p className="text-xs text-[#786F64]">Current rates posted by the shop.</p>
          </div>
        </div>

        {loadingMeta ? (
          <div className="mt-4 space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-xl bg-[#F1ECE2]" />
            ))}
          </div>
        ) : !settings.services || settings.services.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#C9BFAE] bg-[#F7F4EE] px-4 py-6 text-center">
            <p className="text-sm font-semibold text-[#514A42]">Ask at the counter for today&apos;s rates</p>
            <p className="mt-0.5 text-xs text-[#786F64]">
              Our service menu will be listed here once published.
            </p>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[#E2DACB]">
            {settings.services.map((service, index) => (
              <li
                key={`${service.name}-${index}`}
                className="flex items-baseline justify-between gap-4 py-3 first:pt-1 last:pb-1"
              >
                <span className="text-sm font-semibold text-[#1B1917]">{service.name}</span>
                <span className="shrink-0 tabular-nums text-right">
                  <span className="font-display text-[15px] font-extrabold text-[#0F5A43]">
                    {formatPrice(service.price)}
                  </span>
                  {service.unit && (
                    <span className="ml-1 text-xs font-medium text-[#786F64]">/ {service.unit}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="mt-8 text-center text-xs text-[#786F64]">
        <p className="font-medium text-[#514A42]">{settings.brand_name}</p>
        <p className="mt-1">Scan the shop counter QR code to earn stamps on your next visit.</p>
      </footer>
    </div>
  );
}
