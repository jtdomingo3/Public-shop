import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  DEFAULT_SHOP_SETTINGS,
  isSupabaseConfigured,
  supabase,
  type RewardItem,
  type ShopSettings,
} from './lib/supabase';
import { HomeView } from './components/HomeView';
import { ClaimView } from './components/ClaimView';

const OwnerPortal = lazy(() => import('./owner/OwnerPortal'));

function parseRoute() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  return {
    isClaim: path === '/claim',
    isOwner: path === '/owner',
    token: (params.get('t') || '').trim(),
  };
}

export default function App() {
  const [route, setRoute] = useState(() => parseRoute());
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SHOP_SETTINGS);
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);

  useEffect(() => {
    const onPopState = () => setRoute(parseRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadShopData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setMetaError('App configuration is missing Supabase environment variables.');
      setLoadingMeta(false);
      return;
    }

    setLoadingMeta(true);
    setMetaError(null);

    try {
      const [settingsRes, rewardsRes] = await Promise.all([
        supabase.from('shop_settings').select('*').eq('id', 1).maybeSingle(),
        supabase
          .from('rewards')
          .select('*')
          .eq('is_active', true)
          .order('stamps_required', { ascending: true }),
      ]);

      if (settingsRes.error) {
        setMetaError('Could not load shop details right now.');
      } else if (settingsRes.data) {
        const raw = settingsRes.data as Partial<ShopSettings>;
        const merged: ShopSettings = {
          ...DEFAULT_SHOP_SETTINGS,
          ...raw,
          services: Array.isArray(raw.services) ? raw.services : [],
        };
        setSettings(merged);
        document.title = merged.brand_name
          ? `${merged.brand_name} — Loyalty Card`
          : 'Digital Loyalty Card';
      }

      if (!rewardsRes.error && Array.isArray(rewardsRes.data)) {
        setRewards(rewardsRes.data as RewardItem[]);
      }
    } catch {
      setMetaError('Network error while loading shop details.');
    } finally {
      setLoadingMeta(false);
    }
  }, []);

  useEffect(() => {
    if (route.isOwner) return;
    void loadShopData();
  }, [loadShopData, route.isOwner]);

  const navigateTo = (target: string) => {
    window.history.pushState({}, '', target);
    setRoute(parseRoute());
    window.scrollTo({ top: 0 });
  };

  // Dedicated Owner Web Portal (/owner) — never linked from /claim QR scans
  if (route.isOwner) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-dvh items-center justify-center bg-[#F0F6FC]">
            <Loader2 className="h-7 w-7 animate-spin text-[#0B5CAD]" />
          </div>
        }
      >
        <OwnerPortal onBackToSite={() => navigateTo('/')} />
      </Suspense>
    );
  }

  if (route.isClaim) {
    return (
      <main className="min-h-dvh">
        <ClaimView
          token={route.token}
          settings={settings}
          rewards={rewards}
          onGoHome={() => navigateTo('/')}
        />
      </main>
    );
  }

  return (
    <main className="min-h-dvh">
      <HomeView
        settings={settings}
        rewards={rewards}
        loadingMeta={loadingMeta}
        metaError={metaError}
        onOpenOwner={() => navigateTo('/owner')}
      />
    </main>
  );
}
