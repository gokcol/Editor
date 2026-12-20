import { invoke, isTauri } from '@tauri-apps/api/core';

export type AboutInfo = { platform: string; arch: string; reviewLabel?: string | null };

export function readAboutInfo() {
  return isTauri() ? invoke<AboutInfo>('app_support_info') : Promise.resolve(undefined);
}

export function aboutVersion(app: string, version: string, info?: AboutInfo) {
  return info ? `${app} ${version} · ${info.platform} · ${info.arch}` : `${app} ${version}`;
}

export async function openAboutFeedback(destination: 'github' | 'review') {
  if (isTauri()) await invoke('app_support_open', { destination });
  else if (destination === 'github') window.open('https://github.com/gokcol/Editor', '_blank', 'noopener,noreferrer');
}
