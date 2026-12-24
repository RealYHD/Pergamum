import { browser } from 'wxt/browser';
export async function getSettings() {
  const s = await browser.storage.sync.get(['serverUrl','apiToken']);
  return { serverUrl: (s.serverUrl as string) || '', apiToken: (s.apiToken as string) || '' };
}
export async function saveSettings(serverUrl: string, apiToken: string) {
  await browser.storage.sync.set({ serverUrl, apiToken });
}
