import { formatMedalTime } from '../shared/dailyChallenge';
import type { ChallengeResponse } from '../shared/api';
import { fetchDailyChallenge } from './apiClient';
import { openGameEntrypoint } from './devvitBridge';
import { createCoastalScene } from './scene/coastalScene';

const canvasEl = document.getElementById('preview-canvas');
const loadingEl = document.getElementById('state-loading');
const errorEl = document.getElementById('state-error');
const errorMessageEl = document.getElementById('error-message');
const readyEl = document.getElementById('state-ready');
const retryButton = document.getElementById('retry-button');
const playButton = document.getElementById('play-button');

const dayLabelEl = document.getElementById('day-label');
const routeNameEl = document.getElementById('route-name');
const routeMetaEl = document.getElementById('route-meta');
const vehicleNameEl = document.getElementById('vehicle-name');
const vehicleMetaEl = document.getElementById('vehicle-meta');
const medalGoldEl = document.getElementById('medal-gold');
const medalSilverEl = document.getElementById('medal-silver');
const medalBronzeEl = document.getElementById('medal-bronze');
const previewNoteEl = document.getElementById('preview-note');

function setViewState(state: 'loading' | 'error' | 'ready'): void {
  loadingEl?.classList.toggle('hidden', state !== 'loading');
  errorEl?.classList.toggle('hidden', state !== 'error');
  readyEl?.classList.toggle('hidden', state !== 'ready');
}

function renderChallenge(data: ChallengeResponse): void {
  if (dayLabelEl) {
    const contextSuffix =
      data.redditContext.subredditName !== null
        ? ` · r/${data.redditContext.subredditName}`
        : '';
    dayLabelEl.textContent = `DAILY CHALLENGE · ${data.dayKey} UTC${contextSuffix}`;
  }
  if (routeNameEl) {
    routeNameEl.textContent = data.routeLabel;
  }
  if (routeMetaEl) {
    routeMetaEl.textContent = `${data.districtTheme} · ${data.weatherLabel} · ${data.lengthLabel}`;
  }
  if (vehicleNameEl) {
    vehicleNameEl.textContent = data.vehicle.name;
  }
  if (vehicleMetaEl) {
    vehicleMetaEl.textContent = `${data.vehicle.classLabel} · ${data.vehicle.colorName} · ${data.vehicle.topSpeedKmh} km/h`;
  }
  if (medalGoldEl) {
    medalGoldEl.textContent = formatMedalTime(data.medals.goldSec);
  }
  if (medalSilverEl) {
    medalSilverEl.textContent = formatMedalTime(data.medals.silverSec);
  }
  if (medalBronzeEl) {
    medalBronzeEl.textContent = formatMedalTime(data.medals.bronzeSec);
  }
  if (previewNoteEl) {
    previewNoteEl.textContent = data.dataNotice;
  }
}

let activeFetchController: AbortController | null = null;

async function loadChallenge(): Promise<void> {
  activeFetchController?.abort();
  activeFetchController = new AbortController();
  setViewState('loading');

  const result = await fetchDailyChallenge(activeFetchController.signal);
  if (!result.ok) {
    if (result.error === 'Request cancelled.') return;
    if (errorMessageEl) {
      errorMessageEl.textContent = result.error;
    }
    setViewState('error');
    return;
  }

  renderChallenge(result.data);
  setViewState('ready');
}

let sceneController: ReturnType<typeof createCoastalScene> | null = null;

if (canvasEl instanceof HTMLCanvasElement) {
  sceneController = createCoastalScene({
    canvas: canvasEl,
    mode: 'preview',
    accentHex: '#dc2626',
  });
}

retryButton?.addEventListener('click', () => {
  void loadChallenge();
});

playButton?.addEventListener('click', (event) => {
  openGameEntrypoint(event);
});

window.addEventListener('beforeunload', () => {
  activeFetchController?.abort();
  sceneController?.dispose();
});

void loadChallenge();
