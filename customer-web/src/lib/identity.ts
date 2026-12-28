const DEVICE_ID_KEY = 'loyalty_device_id';
const PROFILE_KEY = 'loyalty_customer_profile';
const ACTIVE_CLAIM_KEY = 'loyalty_active_claim';

export interface SavedCustomerProfile {
  full_name: string;
  phone: string;
}

export interface ActivePendingClaim {
  claim_id: string;
  token: string;
  full_name: string;
  phone: string;
  started_at: number;
}

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing)) {
      return existing;
    }
    const created = generateUuidV4();
    window.localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return generateUuidV4();
  }
}

export function getSavedProfile(): SavedCustomerProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return { full_name: '', phone: '' };
    const parsed = JSON.parse(raw) as Partial<SavedCustomerProfile>;
    return {
      full_name: typeof parsed.full_name === 'string' ? parsed.full_name : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
    };
  } catch {
    return { full_name: '', phone: '' };
  }
}

export function saveProfile(profile: SavedCustomerProfile): void {
  try {
    window.localStorage.setItem(
      PROFILE_KEY,
      JSON.stringify({
        full_name: profile.full_name.trim(),
        phone: normalizePhone(profile.phone),
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getActivePendingClaim(token: string): ActivePendingClaim | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_CLAIM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActivePendingClaim;
    if (
      parsed.token === token &&
      parsed.claim_id &&
      typeof parsed.started_at === 'number' &&
      Date.now() - parsed.started_at < 5 * 60 * 1000
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveActivePendingClaim(claim: ActivePendingClaim): void {
  try {
    window.localStorage.setItem(ACTIVE_CLAIM_KEY, JSON.stringify(claim));
  } catch {
    // Ignore storage errors
  }
}

export function clearActivePendingClaim(): void {
  try {
    window.localStorage.removeItem(ACTIVE_CLAIM_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Normalize Philippine mobile numbers:
 * - Strips spaces, dashes, parentheses, and dots
 * - Converts +639... or 639... to 09...
 * - Converts bare 10-digit 9... to 09...
 */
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

export function formatPhoneDisplay(phone: string): string {
  const norm = normalizePhone(phone);
  if (/^09\d{9}$/.test(norm)) {
    return `${norm.slice(0, 4)} ${norm.slice(4, 7)} ${norm.slice(7)}`;
  }
  return phone;
}

export function formatDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return 'Just now';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return 'Just now';
  return new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatPrice(price: string | number): string {
  if (typeof price === 'number' && Number.isFinite(price)) {
    return `₱${price.toLocaleString('en-PH', { minimumFractionDigits: price % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
  }
  const str = String(price ?? '').trim();
  if (!str) return '';
  if (/^\d+(\.\d{1,2})?$/.test(str)) {
    const num = Number(str);
    return `₱${num.toLocaleString('en-PH', { minimumFractionDigits: num % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
  }
  return str;
}

export function sanitizeFilename(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'loyalty-card';
}
