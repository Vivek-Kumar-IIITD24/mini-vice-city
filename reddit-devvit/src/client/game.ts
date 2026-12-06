import { fetchDailyChallenge } from './apiClient';
import { returnToSplashEntrypoint } from './devvitBridge';
import {
  createCoastalScene,
  type DrivingInputState,
} from './scene/coastalScene';

const canvasEl = document.getElementById('game-canvas');
const hudRouteEl = document.getElementById('hud-route');
const hudCarEl = document.getElementById('hud-car');
const speedValueEl = document.getElementById('speed-value');
const distanceValueEl = document.getElementById('distance-value');
const webglBannerEl = document.getElementById('webgl-banner');

const resetButton = document.getElementById('reset-button');
const backButton = document.getElementById('back-button');
const btnLeft = document.getElementById('btn-left');
const btnRight = document.getElementById('btn-right');
const btnBrake = document.getElementById('btn-brake');
const btnGas = document.getElementById('btn-gas');

const keyboardInput: DrivingInputState = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
};

const touchInput: DrivingInputState = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  handbrake: false,
};

let sceneController: ReturnType<typeof createCoastalScene> | null = null;

function syncCombinedInput(): void {
  sceneController?.setInput({
    throttle: keyboardInput.throttle || touchInput.throttle,
    brake: keyboardInput.brake || touchInput.brake,
    left: keyboardInput.left || touchInput.left,
    right: keyboardInput.right || touchInput.right,
    handbrake: keyboardInput.handbrake || touchInput.handbrake,
  });
}

function showWebGlBanner(message: string): void {
  if (!webglBannerEl) return;
  webglBannerEl.textContent = message;
  webglBannerEl.classList.remove('hidden');
}

if (canvasEl instanceof HTMLCanvasElement) {
  sceneController = createCoastalScene({
    canvas: canvasEl,
    mode: 'playable',
    accentHex: '#dc2626',
    onTelemetry(telemetry) {
      if (speedValueEl) {
        speedValueEl.textContent = String(telemetry.speedKmh);
      }
      if (distanceValueEl) {
        distanceValueEl.textContent = `${(telemetry.distanceM / 1000).toFixed(2)} km`;
      }
    },
    onWebGlError(message) {
      showWebGlBanner(message);
    },
  });
}

function setKeyFlag(code: string, pressed: boolean): boolean {
  switch (code) {
    case 'KeyW':
    case 'ArrowUp':
      keyboardInput.throttle = pressed;
      return true;
    case 'KeyS':
    case 'ArrowDown':
      keyboardInput.brake = pressed;
      return true;
    case 'KeyA':
    case 'ArrowLeft':
      keyboardInput.left = pressed;
      return true;
    case 'KeyD':
    case 'ArrowRight':
      keyboardInput.right = pressed;
      return true;
    case 'Space':
      keyboardInput.handbrake = pressed;
      return true;
    default:
      return false;
  }
}

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyR' && !event.repeat) {
    sceneController?.resetVehicle();
    return;
  }
  if (setKeyFlag(event.code, true)) {
    event.preventDefault();
    syncCombinedInput();
  }
});

window.addEventListener('keyup', (event) => {
  if (setKeyFlag(event.code, false)) {
    event.preventDefault();
    syncCombinedInput();
  }
});

window.addEventListener('blur', () => {
  keyboardInput.throttle = false;
  keyboardInput.brake = false;
  keyboardInput.left = false;
  keyboardInput.right = false;
  keyboardInput.handbrake = false;
  touchInput.throttle = false;
  touchInput.brake = false;
  touchInput.left = false;
  touchInput.right = false;
  touchInput.handbrake = false;
  syncCombinedInput();
});

function bindTouchControl(
  element: HTMLElement | null,
  field: keyof DrivingInputState
): void {
  if (!element) return;

  const setPressed = (pressed: boolean): void => {
    touchInput[field] = pressed;
    element.classList.toggle('is-active', pressed);
    syncCombinedInput();
  };

  element.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      // Ignore capture errors on synthetic events.
    }
    setPressed(true);
  });

  element.addEventListener('pointerup', () => setPressed(false));
  element.addEventListener('pointercancel', () => setPressed(false));
  element.addEventListener('lostpointercapture', () => setPressed(false));
}

bindTouchControl(btnLeft, 'left');
bindTouchControl(btnRight, 'right');
bindTouchControl(btnBrake, 'brake');
bindTouchControl(btnGas, 'throttle');

resetButton?.addEventListener('click', () => {
  resetButton.blur();
  sceneController?.resetVehicle();
});

backButton?.addEventListener('click', (event) => {
  returnToSplashEntrypoint(event);
});

const fetchController = new AbortController();

async function loadBriefingHeader(): Promise<void> {
  const result = await fetchDailyChallenge(fetchController.signal);
  if (!result.ok) {
    if (hudRouteEl) {
      hudRouteEl.textContent = 'Coastal Prototype · Offline Preview';
    }
    return;
  }
  if (hudRouteEl) {
    hudRouteEl.textContent = `${result.data.routeLabel} · ${result.data.dayKey} UTC`;
  }
  if (hudCarEl) {
    hudCarEl.textContent = result.data.vehicle.name;
  }
}

window.addEventListener('beforeunload', () => {
  fetchController.abort();
  sceneController?.dispose();
});

void loadBriefingHeader();
