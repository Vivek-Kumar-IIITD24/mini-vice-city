import * as devvitClient from '@devvit/web/client';

type DevvitWebViewClient = {
  getWebViewMode?: () => 'inline' | 'expanded';
  requestExpandedMode?: (event: MouseEvent, entry: string) => void;
  exitExpandedMode?: (event: MouseEvent) => void;
};

const webViewApi: DevvitWebViewClient = devvitClient;

export function isDevvitRuntime(): boolean {
  return typeof globalThis !== 'undefined' && 'devvit' in globalThis;
}

export function openGameEntrypoint(event: MouseEvent): void {
  if (
    isDevvitRuntime() &&
    typeof webViewApi.getWebViewMode === 'function' &&
    typeof webViewApi.requestExpandedMode === 'function'
  ) {
    try {
      if (webViewApi.getWebViewMode() !== 'expanded') {
        webViewApi.requestExpandedMode(event, 'game');
        return;
      }
    } catch {
      // Fall through to local navigation if Devvit webview transition is unavailable.
    }
  }
  window.location.assign('./game.html');
}

export function returnToSplashEntrypoint(event: MouseEvent): void {
  if (
    isDevvitRuntime() &&
    typeof webViewApi.getWebViewMode === 'function' &&
    typeof webViewApi.exitExpandedMode === 'function'
  ) {
    try {
      if (webViewApi.getWebViewMode() === 'expanded') {
        webViewApi.exitExpandedMode(event);
        return;
      }
    } catch {
      // Fall through to local navigation if Devvit webview transition is unavailable.
    }
  }
  window.location.assign('./splash.html');
}
