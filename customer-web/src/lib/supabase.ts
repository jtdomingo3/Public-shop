import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const publicSiteUrl = (
  (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.trim() ||
  (typeof window !== 'undefined' ? window.location.origin : '')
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
      persistSession: false,
      autoRefreshToken: false,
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

export interface SubmitClaimResponse {
  ok: boolean;
  claim_id?: string;
  status?: 'pending' | 'approved' | 'rejected';
  error?: string;
}

export interface CheckClaimStatusResponse {
  ok: boolean;
  status?: 'pending' | 'approved' | 'rejected';
  stamps_awarded?: number;
  total_stamps?: number;
  full_name?: string;
  error?: string;
}

export interface CheckCustomerStatusResponse {
  found: boolean;
  display_name?: string;
  total_stamps?: number;
  last_visit_at?: string | null;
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
