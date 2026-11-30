import { useEffect, useState } from 'react';
import { CameraViewMode, HudSnapshot, WeatherType } from '../game/types';
import { describeVehicleCondition } from '../game/vehicles/vehicleCondition';
import { getCollectibleProgress } from '../game/collectibles/collectibleData';
import { formatActivityMedalLabel } from '../game/activities/streetActivityData';
import { formatRaceClock, formatStreetRaceOrdinal } from '../game/events/streetRaceData';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onOpenGarage: () => void;
}

const CAMERA_LABELS: Record<CameraViewMode, string> = {
  [CameraViewMode.Chase]: 'CHASE CAM',
  [CameraViewMode.Close]: 'CLOSE CAM',
  [CameraViewMode.Hood]: 'HOOD CAM',
};

const WEATHER_LABELS: Record<WeatherType, string> = {
  [WeatherType.Clear]: 'CLEAR',
  [WeatherType.Cloudy]: 'CLOUDY',
  [WeatherType.Rain]: 'RAIN',
};

export function GameHud({
  hud,
  muted,
  onToggleMute,
  onPause,
  onOpenGarage,
}: GameHudProps) {
  // Trailing health ghost bar
  const [ghostHealth, setGhostHealth] = useState(hud.health);

  useEffect(() => {
    if (hud.health >= ghostHealth) {
      setGhostHealth(hud.health);
      return;
    }
    const timer = window.setTimeout(() => {
      setGhostHealth(hud.health);
    }, 320);
    return () => clearTimeout(timer);
  }, [hud.health, ghostHealth]);

  const hpPercent = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const ghostPercent = Math.max(0, Math.min(100, (ghostHealth / hud.maxHealth) * 100));
  const tokenProgress = getCollectibleProgress(hud.collectedCollectibleIds);
  const districtTokens = tokenProgress.byDistrict[hud.district];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Subtle red peripheral vignette at critical HP */}
      {hpPercent <= 30 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 110px rgba(220, 38, 38, 0.45)',
          }}
        />
      )}

      {/* TOP-LEFT: Active Mission & Active Dynamic Event Objective Strips */}
      <div className="fixed top-5 left-5 flex flex-col gap-2 max-w-sm">
        {hud.missionTitle && hud.missionObjective && (
          <div
            className="border-l-[3px] border-amber-400 px-3.5 py-2.5"
            style={{ backgroundColor: 'rgba(9, 12, 22, 0.84)' }}
          >
            <div className="flex items-center justify-between gap-4">
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-amber-400">
                {hud.missionTitle}
              </span>
              <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums text-stone-200">
                {hud.missionProgressText && <span>{hud.missionProgressText}</span>}
                {hud.missionTimerSec !== null && (
                  <span className={hud.missionTimerSec < 15 ? 'text-rose-400' : 'text-teal-300'}>
                    {Math.ceil(hud.missionTimerSec)}s
                  </span>
                )}
              </div>
            </div>
            <p className="mt-1 text-xs text-stone-100 leading-snug">{hud.missionObjective}</p>
          </div>
        )}

        {hud.activeDynamicEvent && (() => {
          const ev = hud.activeDynamicEvent;
          const sr = ev.streetRace;
          if (sr) {
            const posColor =
              sr.placement === 1
                ? 'text-amber-300'
                : sr.placement <= 3
                  ? 'text-emerald-300'
                  : 'text-rose-400';
            return (
              <div
                className="border-l-[3px] border-cyan-400 px-3.5 py-2.5 min-w-[260px]"
                style={{ backgroundColor: 'rgba(9, 12, 22, 0.88)' }}
                aria-label={`Street Race: ${ev.name}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-cyan-300">
                    STREET RACE · {ev.name}
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums text-stone-200">
                    {formatRaceClock(sr.raceElapsedSec)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-4 text-xs font-display font-black uppercase tracking-[0.12em] tabular-nums">
                  <span className={posColor}>
                    POS {formatStreetRaceOrdinal(sr.placement)}/{sr.totalRacers}
                  </span>
                  <span className="text-cyan-200">
                    CP {sr.checkpointIndex}/{sr.totalCheckpoints}
                  </span>
                </div>
                {ev.objectiveText && (
                  <p className="mt-1 text-[11px] text-stone-200 leading-snug">
                    {ev.objectiveText}
                  </p>
                )}
              </div>
            );
          }

          const ca = ev.civilianAssistance;
          if (ca) {
            const styleMeta =
              ca.style === 'rescue'
                ? {
                    border: 'border-emerald-400',
                    headingColor: 'text-emerald-300',
                    headingLabel: 'CIVILIAN RESCUE',
                    badgeColor: 'text-emerald-200 border-emerald-500/40 bg-emerald-950/60',
                  }
                : ca.style === 'delivery'
                  ? {
                      border: 'border-teal-400',
                      headingColor: 'text-teal-300',
                      headingLabel: 'COURIER DELIVERY',
                      badgeColor: 'text-teal-200 border-teal-500/40 bg-teal-950/60',
                    }
                  : {
                      border: 'border-sky-400',
                      headingColor: 'text-sky-300',
                      headingLabel: 'CIVILIAN ESCORT',
                      badgeColor: 'text-sky-200 border-sky-500/40 bg-sky-950/60',
                    };

            return (
              <div
                className={`border-l-[3px] ${styleMeta.border} px-3.5 py-2.5 min-w-[290px] max-w-[390px]`}
                style={{ backgroundColor: 'rgba(9, 12, 22, 0.88)' }}
                aria-label={`${styleMeta.headingLabel}: ${ev.name}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`font-display text-[10px] font-bold uppercase tracking-[0.16em] truncate ${styleMeta.headingColor}`}
                  >
                    {styleMeta.headingLabel} · {ev.name}
                  </span>
                  {ev.remainingSec !== null && (
                    <span
                      className={`shrink-0 text-[11px] font-semibold tabular-nums ${
                        ev.remainingSec < 25 ? 'text-rose-400' : 'text-stone-200'
                      }`}
                    >
                      {ev.remainingSec}s
                    </span>
                  )}
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2.5 text-[11px] font-display font-bold uppercase tracking-[0.08em] tabular-nums">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-stone-100 truncate">{ca.destinationLabel}</span>
                    <span className="shrink-0 text-stone-300">· {ca.distanceToTargetM}m</span>
                  </div>
                  {ca.style === 'delivery' && (
                    <span
                      className={`shrink-0 whitespace-nowrap px-1.5 py-0.5 border text-[10px] ${styleMeta.badgeColor}`}
                    >
                      {ca.packageCollected ? 'PARCEL CARRIED' : 'COLLECT PARCEL'}
                    </span>
                  )}
                  {ca.style === 'escort' && (
                    <span className="shrink-0 whitespace-nowrap text-sky-200">
                      {ca.distanceToPartnerM !== null ? `${ca.distanceToPartnerM}m · ` : ''}
                      {ca.escortWaypointTotal > 0
                        ? `WP ${Math.min(ca.escortWaypointIndex + 1, ca.escortWaypointTotal)}/${ca.escortWaypointTotal}`
                        : 'ESCORT'}
                    </span>
                  )}
                  {ca.style === 'rescue' && ca.distanceToPartnerM !== null && (
                    <span className="shrink-0 whitespace-nowrap text-emerald-200">
                      NPC {ca.distanceToPartnerM}m
                    </span>
                  )}
                </div>

                {ca.graceRemainingSec !== null && (
                  <div className="mt-1.5 px-2 py-1 border border-rose-500/60 bg-rose-950/60 text-[10px] font-display font-bold uppercase tracking-[0.12em] text-rose-300 tabular-nums">
                    {ca.style === 'escort' && ca.maxPartnerDistanceM !== null
                      ? `STAY WITHIN ${ca.maxPartnerDistanceM}M · ${ca.graceRemainingSec}s`
                      : `RETURN TO CIVILIAN · ${ca.graceRemainingSec}s`}
                  </div>
                )}

                {ev.objectiveText && (
                  <p className="mt-1 text-[11px] text-stone-200 leading-snug">
                    {ev.objectiveText}
                  </p>
                )}
              </div>
            );
          }

          const pe = ev.policeEncounter;
          if (pe) {
            const isRoutine = pe.style === 'suspicious_activity';
            const isHighIntensity = pe.stage === 'high_intensity';
            const borderClass = isRoutine
              ? 'border-sky-400'
              : isHighIntensity
                ? 'border-rose-500'
                : 'border-blue-400';
            const titleLabel = isRoutine
              ? 'VCPD ROUTINE CHECK'
              : isHighIntensity
                ? 'HIGH-INTENSITY PURSUIT'
                : 'VCPD DISPATCH';
            const titleColor = isRoutine
              ? 'text-sky-300'
              : isHighIntensity
                ? 'text-rose-400'
                : 'text-blue-300';

            return (
              <div
                className={`border-l-[3px] ${borderClass} px-3.5 py-2.5 min-w-[290px] max-w-[390px]`}
                style={{
                  backgroundColor: 'rgba(9, 12, 22, 0.9)',
                  boxShadow: isHighIntensity
                    ? 'inset 2px 0 0 rgba(59, 130, 246, 0.7)'
                    : undefined,
                }}
                aria-label={`${titleLabel}: ${ev.name}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`inline-block w-2 h-2 shrink-0 ${
                        isHighIntensity ? 'bg-rose-500' : 'bg-blue-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className={`font-display text-[10px] font-bold uppercase tracking-[0.16em] truncate ${titleColor}`}
                    >
                      {titleLabel}
                    </span>
                  </div>
                  {isRoutine ? (
                    <span className="shrink-0 text-[11px] font-semibold tabular-nums text-sky-200">
                      {pe.inspectionRemainingSec !== null
                        ? `${pe.inspectionRemainingSec.toFixed(1)}s`
                        : ''}
                    </span>
                  ) : (
                    <div className="flex items-center gap-2 shrink-0 text-[10px] font-display font-bold uppercase tracking-[0.12em] tabular-nums">
                      <span className="text-amber-300">{pe.wantedStars}★</span>
                      <span className="text-blue-200">
                        UNITS {pe.activePoliceUnits}/{pe.maxPoliceUnits}
                      </span>
                    </div>
                  )}
                </div>

                {isRoutine && pe.inspectionProgress01 !== null && (
                  <div className="mt-1.5">
                    {pe.checkpointLabel && (
                      <div className="text-[10px] uppercase tracking-[0.1em] text-stone-300 mb-1">
                        {pe.checkpointLabel}
                      </div>
                    )}
                    <div className="w-full h-1.5 bg-stone-800/95 overflow-hidden">
                      <div
                        className="h-full bg-sky-400 transition-all duration-100"
                        style={{
                          width: `${Math.round(pe.inspectionProgress01 * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {isRoutine && pe.graceRemainingSec !== null && (
                  <div className="mt-1.5 px-2 py-1 border border-rose-500/60 bg-rose-950/60 text-[10px] font-display font-bold uppercase tracking-[0.12em] text-rose-300 tabular-nums">
                    HOLD POSITION — DO NOT FLEE ({pe.graceRemainingSec}s)
                  </div>
                )}

                {!isRoutine && (
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] font-display font-bold uppercase tracking-[0.12em]">
                    <span
                      className={
                        pe.escaping
                          ? 'text-sky-300'
                          : isHighIntensity
                            ? 'text-rose-300'
                            : 'text-blue-200'
                      }
                    >
                      {pe.escaping
                        ? 'BREAKING LINE OF SIGHT'
                        : isHighIntensity
                          ? 'EMERGENCY INTERCEPT ACTIVE'
                          : 'PATROL UNITS RESPONDING'}
                    </span>
                    {pe.escaping && (
                      <span className="tabular-nums text-sky-300">
                        {Math.round(pe.escapeRatio * 100)}%
                      </span>
                    )}
                  </div>
                )}

                {!isRoutine && pe.escaping && (
                  <div className="w-full h-1 bg-stone-800/95 mt-1 overflow-hidden">
                    <div
                      className="h-full bg-sky-400"
                      style={{ width: `${Math.round(pe.escapeRatio * 100)}%` }}
                    />
                  </div>
                )}

                {ev.objectiveText && (
                  <p className="mt-1 text-[11px] text-stone-100 leading-snug">
                    {ev.objectiveText}
                  </p>
                )}
              </div>
            );
          }

          return (
            <div
              className="border-l-[3px] border-orange-500 px-3.5 py-2"
              style={{ backgroundColor: 'rgba(9, 12, 22, 0.84)' }}
              aria-label={`Road Incident: ${ev.name}`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-orange-400">
                  ROAD INCIDENT · {ev.name}
                </span>
                {ev.remainingSec !== null && (
                  <span
                    className={`text-[11px] font-semibold tabular-nums ${
                      ev.remainingSec < 20 ? 'text-rose-400' : 'text-orange-200'
                    }`}
                  >
                    {ev.remainingSec}s
                  </span>
                )}
              </div>
              {ev.objectiveText && (
                <p className="mt-0.5 text-xs text-stone-100 leading-snug">{ev.objectiveText}</p>
              )}
            </div>
          );
        })()}
      </div>

      {/* STREET RACE COUNTDOWN BANNER (3 - 2 - 1 - GO!) */}
      {hud.activeDynamicEvent?.streetRace &&
        hud.activeDynamicEvent.streetRace.countdownValue !== null && (() => {
          const cd = hud.activeDynamicEvent.streetRace.countdownValue;
          const isGo = cd === 0;
          return (
            <div
              className="fixed top-[28%] left-1/2 -translate-x-1/2 px-6 py-2.5 text-center border-2"
              style={{
                backgroundColor: 'rgba(9, 12, 22, 0.92)',
                borderColor: isGo ? '#10b981' : '#22d3ee',
              }}
              aria-label={isGo ? 'Street race GO!' : `Street race countdown ${cd}`}
            >
              <div
                className={`font-display text-4xl font-black uppercase tracking-[0.2em] tabular-nums leading-none ${
                  isGo ? 'text-emerald-300' : cd === 1 ? 'text-amber-300' : 'text-cyan-300'
                }`}
              >
                {isGo ? 'GO!' : cd}
              </div>
              <div className="mt-1 text-[10px] font-display font-bold uppercase tracking-[0.2em] text-stone-300">
                {isGo ? 'RACE LIVE' : 'HOLD ON GRID'}
              </div>
            </div>
          );
        })()}

      {/* TOP-CENTER: Transient Mission / Discovery Notification */}
      {hud.notification && (
        <div
          key={hud.notification.id}
          className="fixed top-5 left-1/2 -translate-x-1/2 px-5 py-2.5 text-center border-b-2"
          style={{
            backgroundColor: 'rgba(9, 12, 22, 0.88)',
            borderColor:
              hud.notification.accent === 'rose'
                ? '#f43f5e'
                : hud.notification.accent === 'emerald'
                  ? '#10b981'
                  : hud.notification.accent === 'cyan'
                    ? '#2dd4bf'
                    : '#f59e0b',
          }}
        >
          <div className="font-display text-xs font-bold uppercase tracking-[0.2em] text-stone-50">
            {hud.notification.title}
          </div>
          {hud.notification.subtitle && (
            <div className="text-[11px] text-stone-300 mt-0.5">{hud.notification.subtitle}</div>
          )}
        </div>
      )}

      {/* TOP-RIGHT: Cash, Wanted Stars, Vitality Bar, Utility Icon Buttons */}
      <div className="fixed top-5 right-5 flex flex-col items-end gap-2">
        {/* Utility Buttons Row */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Garage and Missions"
            title="Garage & Missions"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenGarage();
            }}
            className="h-8 px-2.5 flex items-center gap-1.5 text-[10px] font-display font-bold uppercase tracking-[0.14em] text-stone-200 border border-stone-600/60 hover:border-amber-400 hover:text-amber-300 cursor-pointer"
            style={{ backgroundColor: 'rgba(9, 12, 22, 0.85)' }}
          >
            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current">
              <path d="M5 11l1.5-4.5h11L19 11v6h-2v-2H7v2H5v-6zm2.5 1a1.25 1.25 0 100 2.5 1.25 1.25 0 000-2.5zm9 0a1.25 1.25 0 100 2.5 1.25 1.25 0 000-2.5z" />
            </svg>
            <span>Menu</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute Audio [M]' : 'Mute Audio [M]'}
            title={muted ? 'Unmute [M]' : 'Mute [M]'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-8 h-8 flex items-center justify-center text-stone-200 border border-stone-600/60 hover:border-teal-400 hover:text-teal-300 cursor-pointer"
            style={{ backgroundColor: 'rgba(9, 12, 22, 0.85)' }}
          >
            {muted ? (
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current" strokeWidth="2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current" strokeWidth="2">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M15.54 8.46a5 5 0 010 7.07" />
                <path d="M19.07 4.93a10 10 0 010 14.14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game [Esc]"
            title="Pause [Esc]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-8 h-8 flex items-center justify-center text-stone-200 border border-stone-600/60 hover:border-amber-400 hover:text-amber-300 cursor-pointer"
            style={{ backgroundColor: 'rgba(9, 12, 22, 0.85)' }}
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current">
              <rect x="6" y="5" width="4" height="14" />
              <rect x="14" y="5" width="4" height="14" />
            </svg>
          </button>
        </div>

        {/* Money Readout */}
        <div
          className="font-display text-2xl font-black tabular-nums tracking-wider text-emerald-300 vice-stroke"
          aria-label={`Balance $${hud.money}`}
        >
          ${hud.money.toLocaleString()}
        </div>

        {/* Vice Tokens Readout (Total + Current District) */}
        <div
          className="flex items-center gap-2 px-2.5 py-1 border-r-2 border-teal-400 text-[11px] font-display font-bold uppercase tracking-[0.14em]"
          style={{ backgroundColor: 'rgba(9, 12, 22, 0.84)' }}
          aria-label={`Vice Tokens ${tokenProgress.collected} of ${tokenProgress.total}, ${districtTokens.label} ${districtTokens.collected} of ${districtTokens.total}`}
        >
          <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
            <path
              d="M12 2.2l2.95 5.98 6.6.96-4.78 4.65 1.13 6.57L12 17.25l-5.9 3.11 1.13-6.57L2.45 9.14l6.6-.96L12 2.2z"
              fill="#fbbf24"
              stroke="#2dd4bf"
              strokeWidth="1.6"
            />
          </svg>
          <span className="text-stone-300">TOKENS</span>
          <span className="tabular-nums text-amber-300">
            {tokenProgress.collected}/{tokenProgress.total}
          </span>
          <span className="text-stone-600" aria-hidden="true">
            |
          </span>
          <span
            className={`tabular-nums ${
              districtTokens.complete ? 'text-emerald-300' : 'text-teal-300'
            }`}
          >
            {districtTokens.collected}/{districtTokens.total}
          </span>
        </div>

        {/* Health Bar with Trailing Damage Ghost */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-display font-bold uppercase tracking-[0.16em] text-stone-300 hud-text-shadow">
            HP
          </span>
          <div className="relative w-32 h-2.5 bg-[#090d16]/90 border border-stone-600/70 overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-amber-300/70 transition-all duration-300"
              style={{ width: `${ghostPercent}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 transition-all duration-100"
              style={{
                width: `${hpPercent}%`,
                backgroundColor: hpPercent > 35 ? '#2dd4bf' : '#f43f5e',
              }}
            />
          </div>
          <span className="text-[11px] font-bold tabular-nums text-stone-200 hud-text-shadow w-7 text-right">
            {hud.health}
          </span>
        </div>

        {/* 5 Wanted Stars (Custom SVG Police Badges) */}
        <div className="flex flex-col items-end gap-1 mt-0.5" aria-label={`Wanted level ${hud.wantedStars} stars`}>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => {
              const active = star <= hud.wantedStars;
              return (
                <svg
                  key={star}
                  viewBox="0 0 24 24"
                  className="w-5 h-5"
                  style={{
                    filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.9))',
                  }}
                >
                  <path
                    d="M12 2.4l2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.25 6.19 20.3l1.11-6.47-4.7-4.58 6.5-.95L12 2.4z"
                    fill={active ? (hud.wantedEscaping ? '#38bdf8' : '#f59e0b') : 'rgba(15,23,42,0.75)'}
                    stroke={active ? '#090b12' : 'rgba(148,163,184,0.35)'}
                    strokeWidth="1.6"
                  />
                </svg>
              );
            })}
          </div>
          {hud.wantedStars > 0 && (
            <div className="w-32">
              <div className="text-[10px] font-display font-bold uppercase tracking-[0.15em] text-right hud-text-shadow text-amber-300">
                {hud.wantedEscaping ? 'EVADING VCPD' : 'POLICE PURSUIT'}
              </div>
              {hud.wantedEscaping && (
                <div className="w-full h-1 bg-stone-900/90 mt-0.5 overflow-hidden">
                  <div
                    className="h-full bg-sky-400"
                    style={{ width: `${Math.round(hud.wantedCooldownRatio * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM-LEFT: Minimap + District & Time/Weather Readout */}
      <div className="fixed bottom-5 left-5 flex flex-col gap-1.5">
        <Minimap
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          playerHeading={hud.playerHeading}
          blips={hud.blips}
          wantedStars={hud.wantedStars}
        />
        <div
          className="px-2.5 py-1.5 border-l-2 border-teal-400 flex flex-col"
          style={{ backgroundColor: 'rgba(9, 12, 22, 0.86)' }}
        >
          <span className="font-display text-xs font-bold uppercase tracking-[0.14em] text-stone-50">
            {hud.districtName}
          </span>
          <span className="text-[10px] tabular-nums uppercase tracking-[0.12em] text-stone-300">
            {hud.timeLabel} · {WEATHER_LABELS[hud.weather]}
          </span>
        </div>
      </div>

      {/* BOTTOM-CENTER: Contextual Interaction Prompt (Vehicle Entry or Roadside Incident) */}
      {hud.interactionPrompt && (
        <div
          className="fixed bottom-7 left-1/2 -translate-x-1/2 px-4 py-2 border border-amber-400/75 text-xs font-display font-bold uppercase tracking-[0.15em] text-amber-200"
          style={{ backgroundColor: 'rgba(9, 12, 22, 0.88)' }}
        >
          {hud.interactionPrompt}
        </div>
      )}

      {/* BOTTOM-CENTER: Compact Live Drift Zone Activity Readout (Only While Active in Vehicle) */}
      {hud.activeStreetActivity && !hud.interactionPrompt && (() => {
        const act = hud.activeStreetActivity;
        const medalLabel = formatActivityMedalLabel(act.currentMedal);
        const medalColor =
          act.currentMedal === 'gold'
            ? 'text-amber-300'
            : act.currentMedal === 'silver'
              ? 'text-slate-200'
              : act.currentMedal === 'bronze'
                ? 'text-orange-300'
                : 'text-stone-400';

        return (
          <div
            className="fixed bottom-6 left-1/2 -translate-x-1/2 min-w-[248px] px-4 py-2.5 border-t-2"
            style={{
              backgroundColor: 'rgba(9, 12, 22, 0.88)',
              borderColor: act.isDriftingNow ? '#e879f9' : '#22d3ee',
            }}
            aria-label={`${act.name} active score ${act.currentScore}`}
          >
            <div className="flex items-center justify-between gap-4">
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-fuchsia-300">
                DRIFT ZONE ACTIVE
              </span>
              <span className={`font-display text-[10px] font-bold uppercase tracking-[0.14em] ${medalColor}`}>
                {act.currentMedal === 'none' ? 'NO MEDAL' : medalLabel}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-200 truncate">
              {act.name}
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-4">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-2xl font-black tabular-nums text-stone-50 leading-none">
                  {act.currentScore}
                </span>
                <span className="text-[10px] font-display font-bold uppercase tracking-[0.14em] text-fuchsia-300">
                  PTS
                </span>
              </div>
              <div className="text-right text-[10px] uppercase tracking-[0.12em] tabular-nums">
                {act.nextThreshold !== null && act.nextMedalLabel ? (
                  <span className="text-cyan-300">
                    {act.nextMedalLabel}: {act.nextThreshold}
                  </span>
                ) : (
                  <span className="text-amber-300 font-bold">GOLD REACHED</span>
                )}
              </div>
            </div>
            {act.bestScore > 0 && (
              <div className="mt-1 pt-1 border-t border-stone-700/70 flex items-center justify-between text-[9px] uppercase tracking-[0.12em] text-stone-400 tabular-nums">
                <span>PERSONAL BEST</span>
                <span className="text-stone-200 font-semibold">
                  {act.bestScore} PTS
                  {act.bestMedal !== 'none' ? ` · ${formatActivityMedalLabel(act.bestMedal)}` : ''}
                </span>
              </div>
            )}
          </div>
        );
      })()}

      {/* BOTTOM-RIGHT: Vehicle Speedometer & Condition (Only Visible While Driving) */}
      {hud.inVehicle && (() => {
        const cond = Math.max(0, Math.min(100, Math.round(hud.vehicleCondition)));
        const condDesc = describeVehicleCondition(cond);
        const barColor =
          condDesc.tone === 'critical'
            ? '#f43f5e'
            : condDesc.tone === 'damaged'
              ? '#f59e0b'
              : '#2dd4bf';
        const textTone =
          condDesc.tone === 'critical'
            ? 'text-rose-400'
            : condDesc.tone === 'damaged'
              ? 'text-amber-300'
              : 'text-teal-300';

        return (
          <div
            className="fixed bottom-5 right-5 px-4 py-3 border-r-[3px] min-w-[208px]"
            style={{
              backgroundColor: 'rgba(9, 12, 22, 0.88)',
              borderColor: condDesc.isCritical ? '#f43f5e' : '#fbbf24',
            }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-4xl font-black tabular-nums text-stone-50 leading-none">
                  {hud.speedKmh}
                </span>
                <span className="text-[10px] font-display font-bold uppercase tracking-[0.14em] text-stone-400">
                  KM/H
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span className="px-2 py-0.5 text-xs font-display font-black tabular-nums bg-amber-500 text-stone-950">
                  {hud.gear}
                </span>
                {hud.handbrake && (
                  <span className="text-[9px] font-bold uppercase tracking-wider text-rose-400 mt-1">
                    DRIFT
                  </span>
                )}
              </div>
            </div>

            {/* Compact Vehicle Condition Indicator */}
            <div
              className="mt-2.5 pt-2 border-t border-stone-700/70"
              aria-label={`Vehicle condition ${cond}%`}
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-display font-bold uppercase tracking-[0.12em]">
                <span className={textTone}>
                  {hud.vehicleConditionLabel || condDesc.shortLabel}
                </span>
                <span className={`tabular-nums ${textTone}`}>{cond}%</span>
              </div>
              <div className="w-full h-1.5 bg-stone-800/95 mt-1 overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{ width: `${cond}%`, backgroundColor: barColor }}
                />
              </div>
              {condDesc.isCritical && (
                <div className="mt-1 text-[9px] font-display font-bold uppercase tracking-[0.12em] text-rose-400">
                  CRITICAL — REPAIR AT GARAGE
                </div>
              )}
            </div>

            <div className="mt-2 pt-1.5 border-t border-stone-700/70 flex items-center justify-between gap-3 text-[10px] uppercase tracking-[0.12em]">
              <span className="text-teal-300 font-semibold">{hud.vehicleName}</span>
              <span className="text-stone-400">[C] {CAMERA_LABELS[hud.cameraMode]}</span>
            </div>
            <div className="mt-1 text-[9px] uppercase tracking-[0.14em] text-stone-400">
              [F] Exit · [Space] Handbrake
            </div>
          </div>
        );
      })()}
    </div>
  );
}
