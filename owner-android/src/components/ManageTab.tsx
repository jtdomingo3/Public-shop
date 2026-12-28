import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Gift,
  Loader2,
  LogOut,
  Plus,
  Receipt,
  Save,
  ShieldBan,
  Store,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  getRememberDevice,
  saveOwnerEmail,
  setRememberDevice,
  type BlockedClientRow,
  type RewardItem,
  type ServiceItem,
  type ShopSettings,
} from '../lib/supabase';
import { formatDateTime, formatPhoneDisplay, renderSmsMessage } from '../lib/format';

const TEMPLATE_TOKENS = ['{name}', '{remaining}', '{next_reward}', '{brand_name}', '{total_stamps}'];

interface ManageTabProps {
  ownerEmail: string;
  settings: ShopSettings;
  rewards: RewardItem[];
  blockedClients: BlockedClientRow[];
  onSaveSettings: (patch: Partial<ShopSettings>) => Promise<boolean>;
  onOpenRewards: () => void;
  onUnblockClient: (id: string) => Promise<boolean>;
  onSignOut: () => Promise<void>;
}

export function ManageTab({
  ownerEmail,
  settings,
  rewards,
  blockedClients,
  onSaveSettings,
  onOpenRewards,
  onUnblockClient,
  onSignOut,
}: ManageTabProps) {
  // Shop profile state
  const [brandName, setBrandName] = useState(settings.brand_name);
  const [tagline, setTagline] = useState(settings.tagline);
  const [hours, setHours] = useState(settings.hours);
  const [contactNumber, setContactNumber] = useState(settings.contact_number);
  const [address, setAddress] = useState(settings.address);
  const [smsTemplate, setSmsTemplate] = useState(settings.sms_template);
  const [savingProfile, setSavingProfile] = useState(false);

  // Services state
  const [services, setServices] = useState<ServiceItem[]>(settings.services || []);
  const [savingServices, setSavingServices] = useState(false);

  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [rememberDevice, setRememberDeviceState] = useState(() => getRememberDevice());

  useEffect(() => {
    setBrandName(settings.brand_name);
    setTagline(settings.tagline);
    setHours(settings.hours);
    setContactNumber(settings.contact_number);
    setAddress(settings.address);
    setSmsTemplate(settings.sms_template);
    setServices(Array.isArray(settings.services) ? settings.services : []);
  }, [settings]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onSaveSettings({
        brand_name: brandName.trim() || 'My Loyalty Card',
        tagline: tagline.trim(),
        hours: hours.trim(),
        contact_number: contactNumber.trim(),
        address: address.trim(),
        sms_template: smsTemplate.trim(),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddServiceRow = () => {
    setServices((prev) => [...prev, { name: '', price: '', unit: '' }]);
  };

  const handleUpdateServiceRow = (idx: number, patch: Partial<ServiceItem>) => {
    setServices((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleMoveService = (idx: number, dir: -1 | 1) => {
    setServices((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleRemoveService = (idx: number) => {
    setServices((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveServices = async () => {
    setSavingServices(true);
    try {
      const cleaned = services
        .map((s) => ({
          name: s.name.trim(),
          price: String(s.price ?? '').trim(),
          unit: (s.unit || '').trim(),
        }))
        .filter((s) => s.name.length > 0);
      const ok = await onSaveSettings({ services: cleaned });
      if (ok) {
        setServices(cleaned);
      }
    } finally {
      setSavingServices(false);
    }
  };

  const handleUnblock = async (id: string) => {
    setUnblockingId(id);
    try {
      await onUnblockClient(id);
    } finally {
      setUnblockingId(null);
    }
  };

  const handleSignOutClick = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  const activeRewardCount = rewards.filter((r) => r.is_active).length;

  const previewText = renderSmsMessage(smsTemplate, {
    name: 'Maria Santos',
    totalStamps: 8,
    brandName: brandName || settings.brand_name,
    rewards,
  });

  return (
    <div className="space-y-4">
      {/* Shop Profile & SMS Template Editor */}
      <form onSubmit={handleSaveProfile} className="panel-card rounded-[24px] p-5 space-y-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E6F2ED] text-[#0F5A43]">
            <Store className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-base font-extrabold text-[#151916]">
              Shop Profile &amp; SMS Template
            </h2>
            <p className="text-xs text-[#6C766E]">Updates appear live on the customer site.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#475049]">Brand Name</label>
            <input
              type="text"
              required
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#475049]">Contact Number</label>
            <input
              type="tel"
              placeholder="0917 123 4567"
              value={contactNumber}
              onChange={(e) => setContactNumber(e.target.value)}
              className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-[#475049]">Tagline</label>
          <input
            type="text"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#475049]">Business Hours</label>
            <input
              type="text"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#475049]">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-[#475049]">SMS Follow-Up Template</label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {TEMPLATE_TOKENS.map((tok) => (
              <button
                key={tok}
                type="button"
                onClick={() => setSmsTemplate((prev) => `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}${tok}`)}
                className="rounded-lg border border-[#C2C8BE] bg-[#ECEEE9] px-2 py-1 font-mono text-[11px] font-bold text-[#0F5A43] hover:bg-[#E6F2ED] cursor-pointer"
              >
                {tok}
              </button>
            ))}
          </div>
          <textarea
            rows={3}
            value={smsTemplate}
            onChange={(e) => setSmsTemplate(e.target.value)}
            className="w-full resize-none rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-3.5 py-2.5 text-sm text-[#151916] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
          />
          <div className="mt-1.5 rounded-xl bg-[#F4F5F3] px-3 py-2 text-xs text-[#475049]">
            <span className="font-bold text-[#151916]">Preview:</span> {previewText}
          </div>
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
        >
          {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          <span>Save Shop Profile</span>
        </button>
      </form>

      {/* Services / Price List Editor */}
      <section className="panel-card rounded-[24px] p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECEEE9] text-[#475049]">
              <Receipt className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-base font-extrabold text-[#151916]">
                Services &amp; Price List
              </h2>
              <p className="text-xs text-[#6C766E]">Add, edit, reorder, or remove items.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAddServiceRow}
            className="btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </div>

        {services.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#C2C8BE] bg-[#F9FAF8] px-4 py-5 text-center text-xs text-[#6C766E]">
            No services added yet. Tap Add to list your prices.
          </p>
        ) : (
          <div className="space-y-2.5">
            {services.map((item, idx) => (
              <div key={idx} className="rounded-2xl border border-[#DDE1DA] bg-[#F9FAF8] p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.5fr_0.8fr_0.8fr]">
                  <input
                    type="text"
                    placeholder="Service name (e.g. Wash & Fold)"
                    value={item.name}
                    onChange={(e) => handleUpdateServiceRow(idx, { name: e.target.value })}
                    className="rounded-xl border border-[#C2C8BE] bg-white px-3 py-2 text-sm text-[#151916] focus:border-[#0F5A43] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Price (e.g. 150)"
                    value={String(item.price ?? '')}
                    onChange={(e) => handleUpdateServiceRow(idx, { price: e.target.value })}
                    className="rounded-xl border border-[#C2C8BE] bg-white px-3 py-2 text-sm text-[#151916] focus:border-[#0F5A43] focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Unit (e.g. 8kg load)"
                    value={item.unit || ''}
                    onChange={(e) => handleUpdateServiceRow(idx, { unit: e.target.value })}
                    className="rounded-xl border border-[#C2C8BE] bg-white px-3 py-2 text-sm text-[#151916] focus:border-[#0F5A43] focus:outline-none"
                  />
                </div>
                <div className="mt-2 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    aria-label="Move up"
                    disabled={idx === 0}
                    onClick={() => handleMoveService(idx, -1)}
                    className="rounded-lg border border-[#C2C8BE] bg-white p-1.5 text-[#475049] disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move down"
                    disabled={idx === services.length - 1}
                    onClick={() => handleMoveService(idx, 1)}
                    className="rounded-lg border border-[#C2C8BE] bg-white p-1.5 text-[#475049] disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete service"
                    onClick={() => handleRemoveService(idx)}
                    className="rounded-lg border border-red-200 bg-[#FEF3F2] p-1.5 text-[#B42318] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          disabled={savingServices}
          onClick={handleSaveServices}
          className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold cursor-pointer"
        >
          {savingServices ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          <span>Save Price List</span>
        </button>
      </section>

      {/* Rewards Shortcut Card (dedicated Rewards tab) */}
      <button
        type="button"
        onClick={onOpenRewards}
        className="panel-card flex w-full items-center justify-between gap-3 rounded-[24px] p-5 text-left transition hover:border-[#0F5A43] cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEF6E6] text-[#B54708]">
            <Gift className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-extrabold text-[#151916]">
              Reward Milestones
            </h2>
            <p className="text-xs text-[#6C766E]">
              {activeRewardCount} active {activeRewardCount === 1 ? 'reward' : 'rewards'} — tap to add or edit Free Wash, Discount, Free Fold &amp; more.
            </p>
          </div>
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-[#0F5A43]" />
      </button>

      {/* Blocked Clients */}
      <section className="panel-card rounded-[24px] p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEF3F2] text-[#B42318]">
            <ShieldBan className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-display text-base font-extrabold text-[#151916]">
              Blocked Clients
            </h2>
            <p className="tabular-nums text-xs text-[#6C766E]">
              {blockedClients.length} blocked {blockedClients.length === 1 ? 'entry' : 'entries'}
            </p>
          </div>
        </div>

        {blockedClients.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#C2C8BE] bg-[#F9FAF8] px-4 py-5 text-center text-xs text-[#6C766E]">
            No blocked phones or devices.
          </p>
        ) : (
          <ul className="divide-y divide-[#DDE1DA]">
            {blockedClients.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-bold text-[#151916]">
                    {b.phone ? formatPhoneDisplay(b.phone) : 'Device Only'}
                  </div>
                  {b.device_id && (
                    <div className="truncate font-mono text-[10.5px] text-[#6C766E]">
                      ID: {b.device_id}
                    </div>
                  )}
                  <div className="text-[11px] text-[#6C766E]">
                    {b.reason || 'Blocked from counter'} • {formatDateTime(b.created_at)}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={unblockingId !== null}
                  onClick={() => handleUnblock(b.id)}
                  className="btn-secondary inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                >
                  {unblockingId === b.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5 text-[#0F5A43]" />
                  )}
                  <span>Unblock</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Account & Sign Out */}
      <section className="panel-card space-y-3 rounded-[24px] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-[#6C766E] uppercase">
              Signed In As
            </p>
            <p className="truncate text-sm font-bold text-[#151916]">{ownerEmail}</p>
          </div>

          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOutClick}
            className="btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-[#B42318] cursor-pointer"
          >
            {signingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            <span>Sign Out</span>
          </button>
        </div>

        <label className="flex items-start gap-2.5 rounded-xl border border-[#DDE1DA] bg-[#F9FAF8] px-3 py-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={rememberDevice}
            onChange={(e) => {
              const next = e.target.checked;
              setRememberDeviceState(next);
              setRememberDevice(next, true);
              saveOwnerEmail(ownerEmail, next);
            }}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[#0F5A43]"
          />
          <span className="text-xs leading-snug text-[#475049]">
            <strong className="block font-bold text-[#151916]">Keep me signed in on this device</strong>
            Leave checked for login-once access. Uncheck to require sign-in next time you reopen the app.
          </span>
        </label>
      </section>
    </div>
  );
}
