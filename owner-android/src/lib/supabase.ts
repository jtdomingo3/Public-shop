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

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabasePublishableKey || 'placeholder-key',
  {
    auth: {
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
  brand_name: 'My Loyalty Card',
  tagline: 'Scan, collect stamps, earn rewards',
  hours: 'Mon–Sun, 8:00 AM – 8:00 PM',
  contact_number: '',
  address: '',
  services: [],
  sms_template: 'Hi {name}! {remaining} stamps na lang, may {next_reward} ka na sa {brand_name}. See you soon!',
  updated_at: new Date().toISOString(),
};
