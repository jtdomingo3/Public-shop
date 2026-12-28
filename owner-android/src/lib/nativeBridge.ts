export interface NativePermissionStatus {
  notifications: boolean;
  sms: boolean;
  storage: boolean;
  androidSdk: number;
  usesMediaStore: boolean;
}

export interface NativeSaveResult {
  ok: boolean;
  displayPath?: string;
  needsPermission?: boolean;
  error?: string;
}

export interface NativeSmsResult {
  ok: boolean;
  needsPermission?: boolean;
  error?: string;
}

interface ChabzNativeApi {
  getPermissionStatus: () => Promise<NativePermissionStatus>;
  requestStartupPermissions: () => Promise<NativePermissionStatus>;
  requestPermission: (kind: 'notifications' | 'sms' | 'storage') => Promise<NativePermissionStatus>;
  openAppSettings: () => Promise<void>;
  showNotification: (opts: { title: string; body: string; id?: number }) => Promise<{ ok: boolean; error?: string }>;
  saveFile: (opts: {
    base64: string;
    filename: string;
    mimeType: string;
    folder?: string;
  }) => Promise<NativeSaveResult>;
  shareFile: (opts: {
    base64: string;
    filename: string;
    mimeType: string;
    title?: string;
  }) => Promise<{ ok: boolean }>;
  sendSms: (opts: { phone: string; message: string }) => Promise<NativeSmsResult>;
}

function getNativeApi(): ChabzNativeApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { ChabzNative?: ChabzNativeApi }).ChabzNative;
  return api && typeof api.getPermissionStatus === 'function' ? api : null;
}

export function isNativeBridgeAvailable(): boolean {
  return getNativeApi() !== null;
}

export async function getNativePermissionStatus(): Promise<NativePermissionStatus | null> {
  const api = getNativeApi();
  if (!api) return null;
  try {
    return await api.getPermissionStatus();
  } catch {
    return null;
  }
}

export async function requestNativeStartupPermissions(): Promise<NativePermissionStatus | null> {
  const api = getNativeApi();
  if (!api) return null;
  try {
    return await api.requestStartupPermissions();
  } catch {
    return null;
  }
}

export async function requestNativePermission(
  kind: 'notifications' | 'sms' | 'storage',
): Promise<NativePermissionStatus | null> {
  const api = getNativeApi();
  if (!api) return null;
  try {
    return await api.requestPermission(kind);
  } catch {
    return null;
  }
}

export async function openNativeAppSettings(): Promise<boolean> {
  const api = getNativeApi();
  if (!api) return false;
  try {
    await api.openAppSettings();
    return true;
  } catch {
    return false;
  }
}

function stableNotificationId(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 900000 + 1000;
}

export async function showNativeNotification(
  title: string,
  body: string,
  uniqueKey?: string,
): Promise<boolean> {
  const api = getNativeApi();
  if (!api) return false;
  try {
    const id = uniqueKey
      ? stableNotificationId(uniqueKey)
      : Math.floor(Date.now() % 900000) + 1000;
    const res = await api.showNotification({
      title,
      body,
      id,
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function saveNativeFile(opts: {
  base64: string;
  filename: string;
  mimeType: string;
  folder?: string;
}): Promise<NativeSaveResult> {
  const api = getNativeApi();
  if (!api) {
    return { ok: false, error: 'Native Android storage bridge not available.' };
  }
  try {
    return await api.saveFile(opts);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to save file on Android.',
    };
  }
}

export async function shareNativeFile(opts: {
  base64: string;
  filename: string;
  mimeType: string;
  title?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const api = getNativeApi();
  if (!api) {
    return { ok: false, error: 'Native Android share bridge not available.' };
  }
  try {
    const res = await api.shareFile(opts);
    return { ok: Boolean(res?.ok) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to open share sheet.',
    };
  }
}

export async function sendNativeSms(phone: string, message: string): Promise<NativeSmsResult> {
  const api = getNativeApi();
  if (!api) {
    return { ok: false, error: 'Direct SIM SMS is only available in the Android app.' };
  }
  try {
    return await api.sendSms({ phone, message });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not send SMS.',
    };
  }
}
