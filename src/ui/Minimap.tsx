import { useEffect, useRef } from 'react';
import { MinimapBlip } from '../game/types';
import { ROAD_COORDS } from '../game/world/cityData';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  blips: MinimapBlip[];
  wantedStars: number;
}

const MAP_SIZE = 164;
const WORLD_RANGE = 115; // meters visible from center to edge

export function Minimap({
  playerX,
  playerZ,
  playerHeading,
  blips,
  wantedStars,
}: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = MAP_SIZE;
    const h = MAP_SIZE;
    const cx = w / 2;
    const cy = h / 2;
    const scale = cx / WORLD_RANGE;

    const toScreenX = (wx: number) => cx + (wx - playerX) * scale;
    const toScreenY = (wz: number) => cy + (wz - playerZ) * scale;

    // 1. Ocean background
    ctx.fillStyle = '#0c3547';
    ctx.fillRect(0, 0, w, h);

    // 2. Island urban landmass (-136..120, -134..134)
    const landX = toScreenX(-136);
    const landY = toScreenY(-134);
    ctx.fillStyle = '#1b2332';
    ctx.fillRect(landX, landY, 256 * scale, 268 * scale);

    // 3. Golden Beach strip (x = 120..150)
    ctx.fillStyle = '#8b7355';
    ctx.fillRect(toScreenX(118), toScreenY(-134), 32 * scale, 268 * scale);

    // 4. Coral Heights Park green patch (-82..-46, -68..-44)
    ctx.fillStyle = '#1f4d36';
    ctx.fillRect(toScreenX(-82), toScreenY(-68), 36 * scale, 24 * scale);

    // 5. Road grid avenues
    ctx.strokeStyle = '#3b475c';
    ctx.lineWidth = Math.max(4, 14 * scale);
    ctx.lineCap = 'square';
    for (const rx of ROAD_COORDS) {
      const sx = toScreenX(rx);
      ctx.beginPath();
      ctx.moveTo(sx, toScreenY(-112));
      ctx.lineTo(sx, toScreenY(112));
      ctx.stroke();
    }
    for (const rz of ROAD_COORDS) {
      const sy = toScreenY(rz);
      ctx.beginPath();
      ctx.moveTo(toScreenX(-112), sy);
      ctx.lineTo(toScreenX(112), sy);
      ctx.stroke();
    }

    // Center road lane hairlines
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.35)';
    ctx.lineWidth = 1;
    for (const rx of ROAD_COORDS) {
      const sx = toScreenX(rx);
      ctx.beginPath();
      ctx.moveTo(sx, toScreenY(-112));
      ctx.lineTo(sx, toScreenY(112));
      ctx.stroke();
    }
    for (const rz of ROAD_COORDS) {
      const sy = toScreenY(rz);
      ctx.beginPath();
      ctx.moveTo(toScreenX(-112), sy);
      ctx.lineTo(toScreenX(112), sy);
      ctx.stroke();
    }

    // 6. Blips (clamped neatly inside radar edge if off-screen for mission markers)
    for (let i = 0; i < blips.length; i++) {
      const b = blips[i];
      let bx = toScreenX(b.x);
      let by = toScreenY(b.z);

      if (b.kind === 'mission') {
        const dx = bx - cx;
        const dy = by - cy;
        const maxR = cx - 9;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          bx = cx + (dx / dist) * maxR;
          by = cy + (dy / dist) * maxR;
        }
        // Gold diamond waypoint
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#090b12';
        ctx.lineWidth = 2;
        ctx.fillRect(-5, -5, 10, 10);
        ctx.strokeRect(-5, -5, 10, 10);
        ctx.restore();
      } else if (b.kind === 'police') {
        if (bx >= 2 && bx <= w - 2 && by >= 2 && by <= h - 2) {
          ctx.fillStyle = '#ef4444';
          ctx.strokeStyle = '#60a5fa';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (b.kind === 'vehicle') {
        if (bx >= 4 && bx <= w - 4 && by >= 4 && by <= h - 4) {
          ctx.fillStyle = '#38bdf8';
          ctx.strokeStyle = '#090b12';
          ctx.lineWidth = 1.5;
          ctx.fillRect(bx - 3, by - 3, 6, 6);
          ctx.strokeRect(bx - 3, by - 3, 6, 6);
        }
      } else if (b.kind === 'collectible') {
        if (bx >= 5 && bx <= w - 5 && by >= 5 && by <= h - 5) {
          // Crisp teal-and-gold Vice Token medallion blip (distinct from mission diamond, blue car, red police)
          ctx.save();
          ctx.translate(bx, by);
          ctx.fillStyle = '#2dd4bf';
          ctx.strokeStyle = '#090b12';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (b.kind === 'activity') {
        if (bx >= 6 && bx <= w - 6 && by >= 6 && by <= h - 6) {
          ctx.save();
          ctx.translate(bx, by);
          const isSpeedTrap = b.activityType === 'speed_trap';
          const medalRing =
            b.medal === 'gold'
              ? '#fbbf24'
              : b.medal === 'silver'
                ? '#e2e8f0'
                : b.medal === 'bronze'
                  ? '#d97706'
                  : '#090b12';

          if (isSpeedTrap) {
            // Cyan upward speed-gate chevron marker
            ctx.fillStyle = '#22d3ee';
            ctx.strokeStyle = medalRing;
            ctx.lineWidth = b.medal && b.medal !== 'none' ? 2 : 1.5;
            ctx.beginPath();
            ctx.moveTo(0, -5.2);
            ctx.lineTo(4.6, 3.6);
            ctx.lineTo(0, 1.4);
            ctx.lineTo(-4.6, 3.6);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else {
            // Magenta slanted drift-zone parallelogram/icon
            ctx.fillStyle = '#e879f9';
            ctx.strokeStyle = medalRing;
            ctx.lineWidth = b.medal && b.medal !== 'none' ? 2 : 1.5;
            ctx.beginPath();
            ctx.moveTo(-2.5, -4.4);
            ctx.lineTo(4.8, -4.4);
            ctx.lineTo(2.5, 4.4);
            ctx.lineTo(-4.8, 4.4);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }
      } else if (b.kind === 'event') {
        if (b.eventCategory === 'street_race') {
          if (b.markerRole === 'race_rival') {
            if (bx >= 3 && bx <= w - 3 && by >= 3 && by <= h - 3) {
              ctx.fillStyle = b.color || '#f43f5e';
              ctx.strokeStyle = '#090b12';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
          } else {
            const dx = bx - cx;
            const dy = by - cy;
            const maxR = cx - 8;
            const dist = Math.hypot(dx, dy);
            if (dist > maxR && dist > 0.001) {
              bx = cx + (dx / dist) * maxR;
              by = cy + (dy / dist) * maxR;
            }
            ctx.save();
            ctx.translate(bx, by);
            if (b.markerRole === 'race_checkpoint') {
              ctx.fillStyle = '#22d3ee';
              ctx.strokeStyle = '#090b12';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = '#f8fafc';
              ctx.beginPath();
              ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
              ctx.fill();
            } else if (b.markerRole === 'race_finish') {
              ctx.rotate(Math.PI / 4);
              ctx.fillStyle = '#10b981';
              ctx.strokeStyle = '#090b12';
              ctx.lineWidth = 1.8;
              ctx.fillRect(-4.6, -4.6, 9.2, 9.2);
              ctx.strokeRect(-4.6, -4.6, 9.2, 9.2);
              ctx.fillStyle = '#f8fafc';
              ctx.fillRect(-2, -2, 2, 2);
              ctx.fillRect(0, 0, 2, 2);
            } else {
              // race_start: distinct cyan diamond with checkered center
              ctx.rotate(Math.PI / 4);
              ctx.fillStyle = '#22d3ee';
              ctx.strokeStyle = '#090b12';
              ctx.lineWidth = 1.8;
              ctx.fillRect(-4.6, -4.6, 9.2, 9.2);
              ctx.strokeRect(-4.6, -4.6, 9.2, 9.2);
              ctx.fillStyle = '#090b12';
              ctx.fillRect(-1.8, -1.8, 3.6, 3.6);
            }
            ctx.restore();
          }
          continue;
        }

        if (b.eventCategory === 'civilian_assistance') {
          const clampToEdge =
            b.markerRole === 'assistance_dropoff' ||
            b.markerRole === 'assistance_escort_dest' ||
            b.markerRole === 'assistance_npc' ||
            b.markerRole === 'assistance_escort_veh';
          if (clampToEdge) {
            const dx = bx - cx;
            const dy = by - cy;
            const maxR = cx - 8;
            const dist = Math.hypot(dx, dy);
            if (dist > maxR && dist > 0.001) {
              bx = cx + (dx / dist) * maxR;
              by = cy + (dy / dist) * maxR;
            }
          } else {
            const dx = bx - cx;
            const dy = by - cy;
            const maxR = cx - 8;
            const dist = Math.hypot(dx, dy);
            if (dist > maxR && dist > 0.001) {
              bx = cx + (dx / dist) * maxR;
              by = cy + (dy / dist) * maxR;
            }
          }

          ctx.save();
          ctx.translate(bx, by);
          if (b.markerRole === 'assistance_pickup') {
            // Teal square parcel crate with amber strap
            ctx.fillStyle = '#2dd4bf';
            ctx.strokeStyle = '#090b12';
            ctx.lineWidth = 1.6;
            ctx.fillRect(-4.4, -4.4, 8.8, 8.8);
            ctx.strokeRect(-4.4, -4.4, 8.8, 8.8);
            ctx.fillStyle = '#f59e0b';
            ctx.fillRect(-4.0, -1.0, 8.0, 2.0);
          } else if (b.markerRole === 'assistance_dropoff') {
            // Emerald diamond dropoff / safe zone
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = b.color || '#10b981';
            ctx.strokeStyle = '#090b12';
            ctx.lineWidth = 1.8;
            ctx.fillRect(-4.6, -4.6, 9.2, 9.2);
            ctx.strokeRect(-4.6, -4.6, 9.2, 9.2);
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(-1.7, -1.7, 3.4, 3.4);
          } else if (b.markerRole === 'assistance_escort_veh') {
            // Sky-blue escorted vehicle shield marker
            ctx.fillStyle = '#38bdf8';
            ctx.strokeStyle = '#090b12';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(0, -5.0);
            ctx.lineTo(4.4, -1.8);
            ctx.lineTo(3.2, 4.4);
            ctx.lineTo(-3.2, 4.4);
            ctx.lineTo(-4.4, -1.8);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (b.markerRole === 'assistance_escort_dest') {
            // Emerald/sky checkered escort destination diamond
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = '#10b981';
            ctx.strokeStyle = '#090b12';
            ctx.lineWidth = 1.8;
            ctx.fillRect(-4.6, -4.6, 9.2, 9.2);
            ctx.strokeRect(-4.6, -4.6, 9.2, 9.2);
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(-2, -2, 4, 4);
          } else {
            // assistance_start / assistance_npc: emerald circle with cross (+)
            ctx.fillStyle = b.color || '#34d399';
            ctx.strokeStyle = '#090b12';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(0, 0, 4.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#090b12';
            ctx.fillRect(-0.9, -2.7, 1.8, 5.4);
            ctx.fillRect(-2.7, -0.9, 5.4, 1.8);
          }
          ctx.restore();
          continue;
        }

        if (b.eventCategory === 'police_encounter' || b.markerRole === 'police_checkpoint') {
          const dx = bx - cx;
          const dy = by - cy;
          const maxR = cx - 8;
          const dist = Math.hypot(dx, dy);
          if (dist > maxR && dist > 0.001) {
            bx = cx + (dx / dist) * maxR;
            by = cy + (dy / dist) * maxR;
          }
          // Distinct VCPD routine-check blue/red split shield badge (clamped to radar edge)
          ctx.save();
          ctx.translate(bx, by);
          ctx.fillStyle = '#2563eb';
          ctx.strokeStyle = '#090b12';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, -5.2);
          ctx.lineTo(4.6, -2.4);
          ctx.lineTo(3.8, 2.8);
          ctx.lineTo(0, 5.4);
          ctx.lineTo(-3.8, 2.8);
          ctx.lineTo(-4.6, -2.4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Red half accent stripe + crisp white center dot
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.moveTo(0, -4.4);
          ctx.lineTo(3.8, -2.0);
          ctx.lineTo(3.1, 2.2);
          ctx.lineTo(0, 4.4);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }

        const dx = bx - cx;
        const dy = by - cy;
        const maxR = cx - 8;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR && dist > 0.001) {
          bx = cx + (dx / dist) * maxR;
          by = cy + (dy / dist) * maxR;
        }
        // Distinct safety-orange warning triangle with dark border & exclamation dot
        ctx.save();
        ctx.translate(bx, by);
        ctx.fillStyle = b.color || '#f97316';
        ctx.strokeStyle = '#090b12';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -5.6);
        ctx.lineTo(5.2, 4.2);
        ctx.lineTo(-5.2, 4.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#090b12';
        ctx.fillRect(-0.8, -2.2, 1.6, 3.3);
        ctx.fillRect(-0.8, 1.8, 1.6, 1.3);
        ctx.restore();
      }
    }

    // 7. Player directional chevron at center (heading 0 = -Z = up on screen)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-playerHeading);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#090b12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.8, 6);
    ctx.lineTo(0, 3.2);
    ctx.lineTo(-5.8, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 8. North cardinal indicator
    ctx.fillStyle = 'rgba(9, 11, 18, 0.85)';
    ctx.fillRect(cx - 8, 2, 16, 13);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', cx, 9);
  }, [playerX, playerZ, playerHeading, blips, wantedStars]);

  return (
    <div
      className="relative overflow-hidden border-2 shadow-xl"
      style={{
        width: MAP_SIZE,
        height: MAP_SIZE,
        borderColor: wantedStars > 0 ? '#ef4444' : 'rgba(245, 158, 11, 0.55)',
        backgroundColor: '#0c111d',
      }}
    >
      <canvas ref={canvasRef} width={MAP_SIZE} height={MAP_SIZE} className="block" />
    </div>
  );
}
