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
  brand_name: 'My Loyalty Card',
  tagline: 'Scan, collect stamps, earn rewards',
  hours: 'Mon–Sun, 8:00 AM – 8:00 PM',
  contact_number: '',
  address: '',
  services: [],
  sms_template: 'Hi {name}! {remaining} stamps left until {next_reward} at {brand_name}.',
  updated_at: new Date().toISOString(),
};
