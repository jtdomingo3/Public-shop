import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const publicSiteUrl = (
  (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.trim() ||
  'https://example.com'
).replace(/\/+$/, '');

if (!isSupabaseConfigured) {
  console.error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY environment variables.',
  );
}

const REMEMBER_DEVICE_KEY = 'loyalty_owner_remember_device';
const SAVED_EMAIL_KEY = 'loyalty_owner_saved_email';

function clearSupabaseKeys(store: Storage): void {
  const keysToRemove: string[] = [];
  for (let i = 0; i < store.length; i += 1) {
    const k = store.key(i);
    if (k && k.startsWith('sb-')) {
      keysToRemove.push(k);
    }
  }
  for (const k of keysToRemove) {
    store.removeItem(k);
  }
}

export function getRememberDevice(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = window.localStorage.getItem(REMEMBER_DEVICE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setRememberDevice(remember: boolean, migrateExisting = false): void {
  if (typeof window === 'undefined') return;
  try {
    const target = remember ? window.localStorage : window.sessionStorage;
    const source = remember ? window.sessionStorage : window.localStorage;
    if (migrateExisting) {
      const keysToMove: string[] = [];
      for (let i = 0; i < source.length; i += 1) {
        const k = source.key(i);
        if (k && k.startsWith('sb-')) {
          keysToMove.push(k);
        }
      }
      for (const k of keysToMove) {
        const val = source.getItem(k);
        if (val !== null) target.setItem(k, val);
      }
    }
    window.localStorage.setItem(REMEMBER_DEVICE_KEY, String(remember));
    clearSupabaseKeys(source);
  } catch {
    // Ignore storage quota errors
  }
}

export function getSavedOwnerEmail(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(SAVED_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

export function saveOwnerEmail(email: string, remember: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (remember && email.trim()) {
      window.localStorage.setItem(SAVED_EMAIL_KEY, email.trim());
    } else {
      window.localStorage.removeItem(SAVED_EMAIL_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

const adaptiveAuthStorage: Storage = {
  get length() {
    if (typeof window === 'undefined') return 0;
    return (getRememberDevice() ? window.localStorage : window.sessionStorage).length;
  },
  clear() {
    if (typeof window === 'undefined') return;
    clearSupabaseKeys(window.localStorage);
    clearSupabaseKeys(window.sessionStorage);
  },
  getItem(key: string) {
    if (typeof window === 'undefined') return null;
    try {
      const store = getRememberDevice() ? window.localStorage : window.sessionStorage;
      return store.getItem(key);
    } catch {
      return null;
    }
  },
  key(index: number) {
    if (typeof window === 'undefined') return null;
    const store = getRememberDevice() ? window.localStorage : window.sessionStorage;
    return store.key(index);
  },
  removeItem(key: string) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  },
  setItem(key: string, value: string) {
    if (typeof window === 'undefined') return;
    try {
      const remember = getRememberDevice();
      const preferred = remember ? window.localStorage : window.sessionStorage;
      const other = remember ? window.sessionStorage : window.localStorage;
      other.removeItem(key);
      preferred.setItem(key, value);
    } catch {
      // Ignore storage errors
    }
  },
};

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabasePublishableKey || 'placeholder-key',
  {
    auth: {
      storage: adaptiveAuthStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  },
);

export interface ServiceItem {
  name: string;
  price: string | number;
  unit?: string;
}

export interface ShopSettings {
  id: number;
  brand_name: string;
  tagline: string;
  hours: string;
  contact_number: string;
  address: string;
  services: ServiceItem[];
  sms_template: string;
  updated_at: string;
}

export interface RewardItem {
  id: string;
  stamps_required: number;
  title: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface QrTokenRow {
  id: string;
  token_code: string;
  is_active: boolean;
  created_at: string;
}

export interface CustomerRow {
  id: string;
  phone: string;
  full_name: string;
  last_visit_at: string | null;
  last_nudged_at: string | null;
  created_at: string;
}

export interface CustomerWithBalance extends CustomerRow {
  balance: number;
}

export interface PendingClaimRow {
  id: string;
  token_id: string;
  phone: string;
  full_name: string;
  device_id: string;
  status: 'pending' | 'approved' | 'rejected';
  stamps_awarded: number;
  created_at: string;
}

export interface StampLedgerRow {
  id: string;
  customer_id: string;
  claim_id: string | null;
  delta: number;
  note: string | null;
  created_at: string;
}

export interface BlockedClientRow {
  id: string;
  phone: string | null;
  device_id: string | null;
  reason: string | null;
  created_at: string;
}

export interface ApproveClaimResponse {
  ok: boolean;
  customer_id?: string;
  total_stamps?: number;
  error?: string;
}

export interface RejectClaimResponse {
  ok: boolean;
  new_token?: string | null;
  error?: string;
}

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  id: 1,
  brand_name: 'CHABZ LAUNDRY SHOP',
  tagline: 'Fresh, clean laundry — earn stamps every visit!',
  hours: 'Mon–Sun, 8:00 AM – 8:00 PM',
  contact_number: '0926-725-6797',
  address: 'Brgy. Tiniguiban, Puerto Princesa City',
  services: [
    { name: 'Full Service (min 8kg)', price: 180, unit: '8kg load' },
    { name: 'Dry Service', price: 60, unit: 'load' },
    { name: 'Detergent', price: 20, unit: 'pc' },
    { name: 'Fabcon', price: 20, unit: 'pc' },
    { name: 'Bleach', price: 20, unit: 'pc' },
  ],
  sms_template: 'Hi {name}! {remaining} stamps na lang, may {next_reward} ka na sa {brand_name}. See you soon!',
  updated_at: new Date().toISOString(),
};

export const SAMPLE_LAUNDRY_REWARDS: Array<{
  stamps_required: number;
  title: string;
  description: string;
}> = [
  {
    stamps_required: 3,
    title: 'Free Fold',
    description: 'Complimentary neat folding on 1 regular load (up to 8kg)',
  },
  {
    stamps_required: 5,
    title: '₱50 Discount',
    description: '₱50 off your next Full Service wash load',
  },
  {
    stamps_required: 8,
    title: 'Free Dry / Spin',
    description: '1 free Dry Service or spin cycle on your visit',
  },
  {
    stamps_required: 10,
    title: 'Free Wash Load',
    description: '1 free Full Service wash (min 8kg load)',
  },
];

export const DUMMY_CUSTOMERS: Array<{
  phone: string;
  full_name: string;
  stamps: number;
  daysAgo: number;
  note: string;
}> = [
  {
    phone: '09000000001',
    full_name: 'Ana Reyes [DUMMY]',
    stamps: 8,
    daysAgo: 2,
    note: '[DUMMY] Keep-alive sample visit (2 away from Free Wash)',
  },
  {
    phone: '09000000002',
    full_name: 'Ben Cruz [DUMMY]',
    stamps: 2,
    daysAgo: 18,
    note: '[DUMMY] Keep-alive sample visit (inactive & 1 away from Free Fold)',
  },
  {
    phone: '09000000003',
    full_name: 'Clara Santos [DUMMY]',
    stamps: 5,
    daysAgo: 21,
    note: '[DUMMY] Keep-alive sample visit (₱50 Discount ready to redeem)',
  },
];

const DUMMY_PHONE_SET = new Set(DUMMY_CUSTOMERS.map((d) => d.phone));

export function isDummyCustomer(customer: Pick<CustomerRow, 'phone' | 'full_name'>): boolean {
  const digits = (customer.phone || '').replace(/\D/g, '');
  return DUMMY_PHONE_SET.has(digits) || /\[DUMMY\]/i.test(customer.full_name || '');
}
