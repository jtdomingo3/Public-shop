export interface NativePermissionStatus {
  notifications: boolean;
  sms: boolean;
  storage: boolean;
  androidSdk: number;
  usesMediaStore: boolean;
}

export function isNativeBridgeAvailable(): boolean {
  return false;
}

export async function openNativeAppSettings(): Promise<boolean> {
  return false;
}

export async function sendNativeSms(
  _phone: string,
  _message: string,
): Promise<{ ok: boolean; needsPermission?: boolean; error?: string }> {
  return { ok: false, error: 'Direct SIM SMS is only available in the Android app.' };
}
