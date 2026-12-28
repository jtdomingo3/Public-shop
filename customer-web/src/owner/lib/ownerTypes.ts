export {
  ownerSupabase,
  ownerSupabase as supabase,
  isSupabaseConfigured,
  publicSiteUrl,
  getRememberDevice,
  setRememberDevice,
  getSavedOwnerEmail,
  saveOwnerEmail,
  DEFAULT_SHOP_SETTINGS,
  type ServiceItem,
  type ShopSettings,
  type RewardItem,
} from '../../lib/supabase';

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

export const SAMPLE_LAUNDRY_REWARDS = [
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

export const DUMMY_CUSTOMERS = [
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
