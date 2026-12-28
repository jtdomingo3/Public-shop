import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_SHOP_SETTINGS,
  isSupabaseConfigured,
  supabase,
  type RewardItem,
  type ShopSettings,
} from './lib/supabase';
import { HomeView } from './components/HomeView';
import { ClaimView } from './components/ClaimView';

function parseRoute() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  const isClaim = path === '/claim';
  const token = (params.get('t') || '').trim();
  return { isClaim, token };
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
        document.title = merged.brand_name ? `${merged.brand_name} — Loyalty Card` : 'Digital Loyalty Card';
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
    void loadShopData();
  }, [loadShopData]);

  const navigateHome = () => {
    window.history.pushState({}, '', '/');
    setRoute(parseRoute());
  };

  if (route.isClaim) {
    return (
      <main className="min-h-dvh">
        <ClaimView
          token={route.token}
          settings={settings}
          rewards={rewards}
          onGoHome={navigateHome}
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
      />
    </main>
  );
}
