import type { RewardItem } from './ownerTypes';

export function normalizePhone(raw: string): string {
  const cleaned = raw.replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('+639')) {
    return `0${cleaned.slice(3)}`;
  }
  if (cleaned.startsWith('639')) {
    return `0${cleaned.slice(2)}`;
  }
  if (/^9\d{9}$/.test(cleaned)) {
    return `0${cleaned}`;
  }
  return cleaned;
}

export function isValidPhMobile(normalized: string): boolean {
  return /^09\d{9}$/.test(normalized);
}

export function formatPhoneDisplay(phone: string | null | undefined): string {
  if (!phone) return '—';
  const norm = normalizePhone(phone);
  if (/^09\d{9}$/.test(norm)) {
    return `${norm.slice(0, 4)} ${norm.slice(4, 7)} ${norm.slice(7)}`;
  }
  return phone;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function daysSince(iso: string | null | undefined): number {
  if (!iso) return Infinity;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return Infinity;
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}

export function relativeAge(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function getNextRewardInfo(balance: number, rewards: RewardItem[]) {
  const active = [...rewards]
    .filter((r) => r.is_active)
    .sort((a, b) => a.stamps_required - b.stamps_required);
  const next = active.find((r) => r.stamps_required > balance) || null;
  if (next) {
    return {
      nextReward: next,
      remaining: Math.max(0, next.stamps_required - balance),
      unlockedReward: active.filter((r) => r.stamps_required <= balance).pop() || null,
    };
  }
  return {
    nextReward: null,
    remaining: 0,
    unlockedReward: active[active.length - 1] || null,
  };
}

export function renderSmsMessage(
  template: string,
  params: {
    name: string;
    totalStamps: number;
    brandName: string;
    rewards: RewardItem[];
  },
): string {
  const { nextReward, remaining, unlockedReward } = getNextRewardInfo(params.totalStamps, params.rewards);
  const firstName = (params.name || 'Friend').trim().split(/\s+/)[0] || 'Friend';
  const rewardLabel = nextReward?.title || unlockedReward?.title || 'a free reward';
  return template
    .replaceAll('{name}', firstName)
    .replaceAll('{remaining}', String(remaining))
    .replaceAll('{next_reward}', rewardLabel)
    .replaceAll('{brand_name}', params.brandName)
    .replaceAll('{total_stamps}', String(params.totalStamps));
}

export function sanitizeFilename(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'poster';
}
