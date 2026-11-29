import { useState } from 'react';
import {
  GameSettings,
  HudSnapshot,
  VehicleUpgradeCategory,
} from '../game/types';
import { MISSIONS } from '../game/missions/missionData';
import { VEHICLE_CATALOG } from '../game/world/cityData';
import {
  calculateVehicleRepairCost,
  describeVehicleCondition,
  normalizeVehicleCondition,
} from '../game/vehicles/vehicleCondition';
import {
  UPGRADE_CATEGORIES,
  UPGRADE_CATEGORY_LABELS,
  getEffectiveVehicleMetrics,
  getNextUpgradeBonusSummary,
  getNextUpgradeCost,
  getUpgradeCumulativeSummary,
  getUpgradeStageLabel,
  normalizeVehicleUpgrades,
} from '../game/vehicles/vehicleUpgrades';
import {
  COLLECTIBLE_DISTRICT_ORDER,
  DISTRICT_COLLECTION_BONUS,
  getCollectibleProgress,
} from '../game/collectibles/collectibleData';
import {
  ACTIVITY_DISTRICT_LABELS,
  ACTIVITY_DISTRICT_ORDER,
  formatActivityMedalLabel,
  formatActivityScore,
  getStreetActivitiesByDistrict,
  getStreetActivityProgressSummary,
} from '../game/activities/streetActivityData';
import { SettingsModal } from './SettingsModal';

interface PauseMenuProps {
  hud: HudSnapshot;
  settings: GameSettings;
  initialTab?: 'pause' | 'missions' | 'garage' | 'settings';
  onResume: () => void;
  onRestartMission: () => void;
  onFreeRoam: () => void;
  onStartMission: (id: string) => void;
  onPurchaseOrSummon: (specId: string) => { ok: boolean; message: string };
  onRepairVehicle: (specId: string) => { ok: boolean; message: string };
  onPurchaseUpgrade: (
    specId: string,
    category: VehicleUpgradeCategory,
  ) => { ok: boolean; message: string };
  onTriggerPoliceChase: () => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onMainMenu: () => void;
}

const GARAGE_IDS = ['veloce_gt', 'solstice_royale', 'bayside_titan'] as const;

export function PauseMenu({
  hud,
  settings,
  initialTab = 'pause',
  onResume,
  onRestartMission,
  onFreeRoam,
  onStartMission,
  onPurchaseOrSummon,
  onRepairVehicle,
  onPurchaseUpgrade,
  onTriggerPoliceChase,
  onUpdateSettings,
  onMainMenu,
}: PauseMenuProps) {
  const [tab, setTab] = useState<'pause' | 'missions' | 'garage' | 'settings'>(initialTab);
  const [garageFeedback, setGarageFeedback] = useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const collectibleProgress = getCollectibleProgress(hud.collectedCollectibleIds);
  const activitySummary = getStreetActivityProgressSummary(hud.streetActivityRecords);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 8, 15, 0.82)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Game Paused"
    >
      <div
        className="w-full max-w-5xl border border-amber-500/45 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        style={{ backgroundColor: '#0c101c' }}
      >
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-stone-800 bg-[#090c16]">
          <div>
            <h2 className="font-display text-lg font-black uppercase tracking-[0.2em] text-stone-50">
              MINI VICE CITY
            </h2>
            <p className="text-[11px] uppercase tracking-[0.14em] text-stone-400">
              {hud.districtName} · Balance{' '}
              <span className="text-emerald-300 font-bold tabular-nums">
                ${hud.money.toLocaleString()}
              </span>{' '}
              · Vice Tokens{' '}
              <span className="text-amber-300 font-bold tabular-nums">
                {collectibleProgress.collected}/{collectibleProgress.total}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onResume}
            className="px-5 py-2 font-display text-xs font-bold uppercase tracking-[0.18em] bg-amber-500 text-stone-950 hover:bg-amber-400 cursor-pointer"
          >
            Resume [Esc]
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-4 border-b border-stone-800 bg-[#0a0e18]" role="tablist">
          {[
            { id: 'pause', label: 'Paused' },
            { id: 'missions', label: 'Missions' },
            { id: 'garage', label: 'Garage' },
            { id: 'settings', label: 'Settings' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`py-3 font-display text-xs font-bold uppercase tracking-[0.15em] border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-amber-400 text-amber-300 bg-[#121828]'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="p-6 overflow-y-auto">
          {tab === 'pause' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={onResume}
                  className="px-4 py-3 text-left font-display text-xs font-bold uppercase tracking-[0.16em] bg-amber-500 text-stone-950 hover:bg-amber-400 cursor-pointer"
                >
                  Resume Gameplay
                </button>
                <button
                  type="button"
                  onClick={onRestartMission}
                  className="px-4 py-3 text-left font-display text-xs font-semibold uppercase tracking-[0.16em] bg-[#131a2b] text-stone-100 border border-stone-700 hover:border-amber-400 cursor-pointer"
                >
                  Restart Current Mission
                </button>
                <button
                  type="button"
                  onClick={onFreeRoam}
                  className="px-4 py-3 text-left font-display text-xs font-semibold uppercase tracking-[0.16em] bg-[#131a2b] text-stone-100 border border-stone-700 hover:border-teal-400 cursor-pointer"
                >
                  Switch to Free Roam
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onTriggerPoliceChase();
                    onResume();
                  }}
                  className="px-4 py-3 text-left font-display text-xs font-semibold uppercase tracking-[0.16em] bg-[#1d1420] text-rose-200 border border-rose-500/40 hover:border-rose-400 cursor-pointer"
                >
                  Start VCPD Police Chase (2 Stars)
                </button>
                <button
                  type="button"
                  onClick={onMainMenu}
                  className="px-4 py-3 text-left font-display text-xs font-semibold uppercase tracking-[0.16em] bg-[#101420] text-stone-300 border border-stone-800 hover:border-stone-500 cursor-pointer mt-2"
                >
                  Return to Main Menu
                </button>
              </div>

              <div className="border border-stone-800 bg-[#090d16] p-4 flex flex-col justify-between">
                <div>
                  <h3 className="font-display text-xs font-bold uppercase tracking-[0.18em] text-teal-300 mb-3">
                    City Status
                  </h3>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-stone-400">Current District</span>
                      <span className="text-stone-100 font-semibold">{hud.districtName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-400">Time & Weather</span>
                      <span className="text-stone-100 font-semibold">{hud.timeLabel}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-400">Completed Missions</span>
                      <span className="text-amber-300 font-bold tabular-nums">
                        {hud.completedMissionIds.length} / {MISSIONS.length}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-400">Unlocked Vehicles</span>
                      <span className="text-teal-300 font-bold tabular-nums">
                        {hud.unlockedVehicleIds.length} / {GARAGE_IDS.length}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-400">Vice Tokens Collected</span>
                      <span className="text-amber-300 font-bold tabular-nums">
                        {collectibleProgress.collected} / {collectibleProgress.total}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-400">Street Activities</span>
                      <span className="text-cyan-300 font-bold tabular-nums">
                        {activitySummary.medaledCount} / {activitySummary.total}
                      </span>
                    </div>
                  </div>

                  {/* Per-District Collectible Exploration Progress */}
                  <div className="mt-4 pt-3 border-t border-stone-800">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">
                        District Exploration Tokens
                      </h4>
                      <span className="text-[10px] uppercase tracking-wider text-stone-400">
                        +${DISTRICT_COLLECTION_BONUS} / District
                      </span>
                    </div>
                    <div className="space-y-2">
                      {COLLECTIBLE_DISTRICT_ORDER.map((distId) => {
                        const dp = collectibleProgress.byDistrict[distId];
                        const pct = Math.round((dp.collected / Math.max(1, dp.total)) * 100);
                        return (
                          <div key={distId} className="text-[11px]">
                            <div className="flex items-center justify-between gap-2 mb-0.5">
                              <span
                                className={
                                  dp.complete
                                    ? 'text-emerald-300 font-semibold'
                                    : 'text-stone-200'
                                }
                              >
                                {dp.label}
                              </span>
                              <div className="flex items-center gap-2 tabular-nums">
                                <span
                                  className={
                                    dp.complete
                                      ? 'text-emerald-300 font-bold'
                                      : 'text-teal-300 font-semibold'
                                  }
                                >
                                  {dp.collected}/{dp.total}
                                </span>
                                {dp.complete && (
                                  <span className="text-[9px] font-display font-bold uppercase tracking-wider px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300">
                                    Done
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="h-1 bg-stone-800 overflow-hidden">
                              <div
                                className="h-full transition-all duration-150"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: dp.complete ? '#10b981' : '#2dd4bf',
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-stone-400 mt-4 pt-3 border-t border-stone-800 leading-relaxed">
                  Tip: Collect all 5 Vice Tokens in any district for a <strong className="text-emerald-300">+${DISTRICT_COLLECTION_BONUS}</strong> exploration bonus. Look for teal-gold blips on your minimap.
                </p>
              </div>

              {/* Compact 5-District Street Activities Records Breakdown */}
              <div className="md:col-span-2 border border-stone-800 bg-[#090d16] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="font-display text-xs font-bold uppercase tracking-[0.18em] text-cyan-300">
                      Street Activities ({activitySummary.medaledCount} / {activitySummary.total} Medaled)
                    </h3>
                  </div>
                  <div className="flex items-center gap-3 text-[10px] font-display font-bold uppercase tracking-[0.12em] tabular-nums">
                    <span className="text-orange-300">Bronze: {activitySummary.bronzeCount}</span>
                    <span className="text-slate-200">Silver: {activitySummary.silverCount}</span>
                    <span className="text-amber-300">Gold: {activitySummary.goldCount}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  {ACTIVITY_DISTRICT_ORDER.map((distId) => {
                    const distActs = getStreetActivitiesByDistrict(distId);
                    return (
                      <div
                        key={distId}
                        className="border border-stone-800/90 bg-[#0e1320] p-2.5 space-y-2"
                      >
                        <div className="font-display text-[10px] font-bold uppercase tracking-[0.14em] text-stone-200 border-b border-stone-800 pb-1">
                          {ACTIVITY_DISTRICT_LABELS[distId]}
                        </div>
                        {distActs.map((act) => {
                          const rec = hud.streetActivityRecords[act.id] ?? {
                            bestScore: 0,
                            bestMedal: 'none' as const,
                            attempts: 0,
                          };
                          const isSpeed = act.type === 'speed_trap';
                          const medalTone =
                            rec.bestMedal === 'gold'
                              ? 'text-amber-300'
                              : rec.bestMedal === 'silver'
                                ? 'text-slate-200'
                                : rec.bestMedal === 'bronze'
                                  ? 'text-orange-300'
                                  : 'text-stone-500';
                          return (
                            <div key={act.id} className="text-[10px] leading-snug">
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`font-display font-bold uppercase tracking-[0.1em] ${
                                    isSpeed ? 'text-cyan-300' : 'text-fuchsia-300'
                                  }`}
                                >
                                  {isSpeed ? 'Speed Trap' : 'Drift Zone'}
                                </span>
                                <span className={`font-display font-bold uppercase ${medalTone}`}>
                                  {rec.bestMedal === 'none'
                                    ? rec.attempts > 0
                                      ? 'No Medal'
                                      : 'Unplayed'
                                    : formatActivityMedalLabel(rec.bestMedal)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-stone-400 tabular-nums mt-0.5">
                                <span>Best</span>
                                <span className="text-stone-200 font-semibold">
                                  {rec.attempts > 0
                                    ? formatActivityScore(act.type, rec.bestScore)
                                    : '—'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'missions' && (
            <div className="space-y-3">
              {MISSIONS.map((m) => {
                const done = hud.completedMissionIds.includes(m.id);
                const active = hud.activeMissionId === m.id;
                return (
                  <div
                    key={m.id}
                    className={`p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      active
                        ? 'border-amber-400 bg-[#151c2e]'
                        : 'border-stone-800 bg-[#0e1320]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-display text-sm font-bold uppercase tracking-[0.14em] text-stone-100">
                          {m.title}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 bg-stone-800 text-stone-300">
                          {m.category}
                        </span>
                        {done && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300">
                            Completed
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-400 mt-1 max-w-lg">{m.brief}</p>
                      <div className="flex items-center gap-4 mt-2 text-[11px] font-semibold">
                        <span className="text-emerald-300 tabular-nums">
                          Reward: ${m.reward.toLocaleString()}
                        </span>
                        {m.timeLimitSec && (
                          <span className="text-amber-300 tabular-nums">
                            Time Limit: {m.timeLimitSec}s
                          </span>
                        )}
                        {m.unlockVehicleId && (
                          <span className="text-teal-300">
                            Unlocks: {VEHICLE_CATALOG[m.unlockVehicleId]?.name}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartMission(m.id)}
                      className="shrink-0 px-4 py-2 font-display text-xs font-bold uppercase tracking-[0.14em] bg-amber-500 text-stone-950 hover:bg-amber-400 cursor-pointer"
                    >
                      {active ? 'Restart' : 'Start'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'garage' && (
            <div className="space-y-4">
              {garageFeedback && (
                <div
                  className={`px-3.5 py-2 text-xs font-semibold border ${
                    garageFeedback.ok
                      ? 'bg-[#131e2c] border-teal-400/50 text-teal-200'
                      : 'bg-[#25131c] border-rose-400/50 text-rose-200'
                  }`}
                >
                  {garageFeedback.message}
                </div>
              )}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                {GARAGE_IDS.map((specId) => {
                  const spec = VEHICLE_CATALOG[specId];
                  const owned = hud.unlockedVehicleIds.includes(specId);
                  const canAfford = hud.money >= spec.price;
                  const condition = owned
                    ? normalizeVehicleCondition(hud.vehicleConditions[specId], 100)
                    : 100;
                  const upgrades = owned
                    ? normalizeVehicleUpgrades(hud.vehicleUpgrades[specId])
                    : { engine: 0, handling: 0, brakes: 0 };
                  const metrics = getEffectiveVehicleMetrics(spec, upgrades, condition);

                  const speedPct = Math.min(100, Math.round((metrics.effectiveTopSpeedKmh / 160) * 100));
                  const accelPct = Math.min(100, Math.round((metrics.effectiveAccel / 25) * 100));
                  const condDesc = describeVehicleCondition(condition);
                  const repairCost = calculateVehicleRepairCost(condition);
                  const canAffordRepair = hud.money >= repairCost;
                  const needsRepair = condition < 100;
                  const condColor =
                    condDesc.tone === 'critical'
                      ? '#f43f5e'
                      : condDesc.tone === 'damaged'
                        ? '#f59e0b'
                        : '#2dd4bf';

                  return (
                    <div
                      key={specId}
                      className="border border-stone-800 bg-[#0e1320] p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-display text-sm font-bold uppercase tracking-[0.12em] text-stone-50">
                            {spec.name}
                          </span>
                          <span
                            className="w-3.5 h-3.5 border border-stone-500"
                            style={{ backgroundColor: `#${spec.color.toString(16).padStart(6, '0')}` }}
                          />
                        </div>
                        <p className="text-[11px] text-stone-400 mt-0.5">{spec.subtitle}</p>

                        {/* Performance Preview (Stock vs Tuned vs Current Effective) */}
                        <div className="mt-2.5 space-y-1.5 text-[10px] uppercase tracking-wider text-stone-300">
                          <div>
                            <div className="flex justify-between mb-0.5">
                              <span>
                                {metrics.isDamagedDegraded
                                  ? 'Current Speed (Damaged)'
                                  : upgrades.engine > 0
                                    ? 'Tuned Top Speed'
                                    : 'Top Speed'}
                              </span>
                              <span className="tabular-nums font-semibold">
                                {metrics.effectiveTopSpeedKmh} km/h
                              </span>
                            </div>
                            <div className="h-1.5 bg-stone-800">
                              <div className="h-full bg-amber-400" style={{ width: `${speedPct}%` }} />
                            </div>
                            <div className="flex justify-between mt-0.5 text-[9px] text-stone-400">
                              <span>Stock {metrics.baseTopSpeedKmh} km/h</span>
                              {upgrades.engine > 0 && (
                                <span className="text-amber-300">
                                  Tuned {metrics.upgradedTopSpeedKmh} km/h
                                </span>
                              )}
                            </div>
                          </div>

                          <div>
                            <div className="flex justify-between mb-0.5">
                              <span>
                                {metrics.isDamagedDegraded ? 'Current Accel (Damaged)' : 'Acceleration'}
                              </span>
                              <span className="tabular-nums">{accelPct}%</span>
                            </div>
                            <div className="h-1.5 bg-stone-800">
                              <div className="h-full bg-teal-400" style={{ width: `${accelPct}%` }} />
                            </div>
                          </div>

                          {owned && (
                            <div className="pt-1.5 border-t border-stone-800/80">
                              <div className="flex justify-between mb-0.5">
                                <span>Condition · {condDesc.shortLabel}</span>
                                <span
                                  className="tabular-nums font-bold"
                                  style={{ color: condColor }}
                                >
                                  {condition}%
                                </span>
                              </div>
                              <div className="h-1.5 bg-stone-800">
                                <div
                                  className="h-full transition-all duration-150"
                                  style={{ width: `${condition}%`, backgroundColor: condColor }}
                                />
                              </div>
                              <div className="flex justify-between mt-1 text-[10px] text-stone-400">
                                <span>Repair Cost</span>
                                <span className="tabular-nums font-semibold text-stone-200">
                                  ${repairCost.toLocaleString()}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Performance Upgrades (Engine, Handling, Brakes) */}
                        {owned ? (
                          <div className="mt-2.5 pt-2 border-t border-stone-800/90 space-y-2">
                            {UPGRADE_CATEGORIES.map((category) => {
                              const level = upgrades[category];
                              const stageLabel = getUpgradeStageLabel(level);
                              const nextCost = getNextUpgradeCost(category, level);
                              const nextBonus = getNextUpgradeBonusSummary(category, level);
                              const activeSummary = getUpgradeCumulativeSummary(category, level);
                              const isMax = nextCost === null;
                              const canAffordUpg = !isMax && hud.money >= nextCost;
                              const catLabel = UPGRADE_CATEGORY_LABELS[category];

                              return (
                                <div
                                  key={category}
                                  className="bg-[#090d16] border border-stone-800/80 px-2.5 py-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-wider">
                                    <span className="font-display font-bold text-stone-200">
                                      {catLabel}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <span className="flex gap-0.5" aria-hidden="true">
                                        {[1, 2, 3].map((pip) => (
                                          <span
                                            key={pip}
                                            className={`w-2.5 h-1 ${
                                              pip <= level ? 'bg-amber-400' : 'bg-stone-700'
                                            }`}
                                          />
                                        ))}
                                      </span>
                                      <span
                                        className={`font-bold ${
                                          isMax
                                            ? 'text-emerald-300'
                                            : level > 0
                                              ? 'text-amber-300'
                                              : 'text-stone-400'
                                        }`}
                                      >
                                        {stageLabel}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="text-[9px] text-stone-400 mt-0.5 leading-snug">
                                    {isMax
                                      ? `Maxed (${activeSummary})`
                                      : `${nextBonus} · Now: ${activeSummary}`}
                                  </div>

                                  <button
                                    type="button"
                                    disabled={isMax || !canAffordUpg}
                                    aria-label={`Upgrade ${catLabel} ${spec.name}`}
                                    onClick={() => {
                                      const res = onPurchaseUpgrade(specId, category);
                                      setGarageFeedback(res);
                                    }}
                                    className={`mt-1.5 w-full py-1 px-2 font-display text-[10px] font-bold uppercase tracking-[0.12em] border transition-colors ${
                                      isMax
                                        ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/40 cursor-default'
                                        : canAffordUpg
                                          ? 'bg-amber-500/15 text-amber-200 border-amber-400/70 hover:bg-amber-400 hover:text-stone-950 cursor-pointer'
                                          : 'bg-stone-900 text-stone-500 border-stone-800 cursor-not-allowed'
                                    }`}
                                  >
                                    {isMax
                                      ? 'MAX LEVEL'
                                      : `UPGRADE ${catLabel.toUpperCase()} — $${nextCost.toLocaleString()}`}
                                  </button>

                                  {!isMax && !canAffordUpg && (
                                    <div className="mt-0.5 text-[9px] text-rose-400 font-semibold">
                                      Insufficient balance (need ${nextCost.toLocaleString()})
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="mt-2.5 pt-2 border-t border-stone-800/80 text-[10px] text-stone-400 leading-relaxed">
                            Purchase vehicle to unlock Engine, Handling & Brake tuning (Stock Stage 0).
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={!owned && !canAfford}
                          onClick={() => {
                            const res = onPurchaseOrSummon(specId);
                            setGarageFeedback(res);
                          }}
                          className={`w-full py-2 font-display text-xs font-bold uppercase tracking-[0.14em] cursor-pointer ${
                            owned
                              ? 'bg-teal-400 text-stone-950 hover:bg-teal-300'
                              : canAfford
                                ? 'bg-amber-500 text-stone-950 hover:bg-amber-400'
                                : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                          }`}
                        >
                          {owned ? 'Deliver Nearby' : `Buy $${spec.price.toLocaleString()}`}
                        </button>

                        {owned && (
                          <button
                            type="button"
                            disabled={!needsRepair}
                            aria-label={`Repair Vehicle ${spec.name}`}
                            onClick={() => {
                              const res = onRepairVehicle(specId);
                              setGarageFeedback(res);
                            }}
                            className={`w-full py-1.5 font-display text-[11px] font-bold uppercase tracking-[0.14em] border ${
                              !needsRepair
                                ? 'bg-stone-900 text-stone-500 border-stone-800 cursor-not-allowed'
                                : canAffordRepair
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-400/70 hover:bg-amber-500 hover:text-stone-950 cursor-pointer'
                                  : 'bg-[#1a1118] text-rose-300 border-rose-500/50 hover:border-rose-400 cursor-pointer'
                            }`}
                          >
                            {needsRepair
                              ? `Repair Vehicle ($${repairCost.toLocaleString()})`
                              : 'Repaired (100%)'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <SettingsModal
              settings={settings}
              onUpdate={onUpdateSettings}
              onClose={() => setTab('pause')}
              embedded
            />
          )}
        </div>
      </div>
    </div>
  );
}
