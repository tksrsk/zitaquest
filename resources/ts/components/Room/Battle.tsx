import React, { useEffect, useRef, useState } from "react";
import { Guardian } from "./Guardian";
import { PatternAnchor } from "./mindPattern";
import { RoomState } from "../../service/Room";

interface Props {
  room: RoomState;
  playerId?: number;
  onMove?: (payload: object) => void;
  disabled?: boolean;
  anchor?: PatternAnchor | null;
  cameraLive?: boolean;
}

interface Point { x: number; y: number }

const width = 400;
const height = 520;
const chargeStepMs = 450;
const maxChargeMs = chargeStepMs * 2;
const minPull = 18;
const enemyFlightMs = 1200;
const enemyShotMs = enemyFlightMs + 310;
const launcher = { x: 200, y: 417 };


export function Battle({ room, playerId, onMove, disabled, anchor, cameraLive }: Props) {
  const battle = room.battle!;
  const solo = room.players.length === 1;
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Point | null>(null);
  const chargeStarted = useRef<number | null>(null);
  const chargeKey = useRef<string | null>(null);
  const projectile = useRef<{ aim: number; flight: number; vertical: number; started: number; power: number } | null>(null);
  const state = useRef({ battle, version: room.version });
  const sequence = useRef(0);
  const dodge = useRef<{ deadline: number; bearing: number; sent: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [fallback, setFallback] = useState(false);
  const interactive = Boolean(onMove);
  const located = Boolean(cameraLive && anchor && anchor.x >= 0 && anchor.x <= 1 && anchor.y >= 0 && anchor.y <= 1);
  const visible = !interactive || located;
  const monster = located && anchor ? { x: anchor.x * width, y: anchor.y * height } : { x: 200, y: 227 };
  const size = located && anchor ? Math.max(.12, Math.min(.85, anchor.size)) : undefined;
  const renderState = useRef({ monster, size, visible, fallback });
  renderState.current = { monster, size, visible, fallback };
  const displayed = useRef({ x: monster.x / width, y: monster.y / height, size });
  const guardianElement = useRef<HTMLDivElement>(null);
  const shotBearing = ["hit", "miss", "rescue", "interrupt", "blocked", "charge-hit"].includes(battle.event)
    ? battle.shotBearing : undefined;
  state.current = { battle, version: room.version };
  const target = room.players.find(player => player.id === battle.target);
  const actor = room.players.find(player => player.id === battle.actor);
  const canShoot = interactive && located && !disabled && battle.status === "active";

  function cancelCharge() {
    drag.current = null;
    chargeStarted.current = null;
    chargeKey.current = null;
    setDragging(false);
  }

  useEffect(() => {
    if (!located || battle.status !== "active") cancelCharge();
  }, [battle.status, located]);

  useEffect(() => {
    if (!onMove || battle.status !== "active" || !battle.fired || battle.target !== playerId) {
      dodge.current = null;
      return;
    }
    if (!located || !anchor) return;
    const previous = dodge.current;
    if (!previous || previous.deadline !== battle.nextAt) {
      dodge.current = { deadline: battle.nextAt, bearing: anchor.bearing, sent: false };
      return;
    }
    const difference = anchor.bearing - previous.bearing;
    const angle = Math.atan2(Math.sin(difference), Math.cos(difference));
    if (!disabled && !previous.sent && Math.abs(angle) >= .12) {
      previous.sent = true;
      onMove({ move: "dodge", checkpoint: room.completed, attempt: battle.attempt, deadline: battle.nextAt, angle });
    }
  }, [onMove, battle.status, battle.fired, battle.target, battle.nextAt, battle.attempt, playerId, located, anchor, disabled, room.completed]);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    let frame: number;
    let lastVersion = state.current.version;
    let impactAt = -1000;
    let enemyShotAt = -Infinity;
    let lastEnemyShotDeadline: number | undefined;
    let impactDeadline: number | undefined;
    let hurtAt = -Infinity;
    let enemySource = { x: width / 2, y: height * .38 };
    let targeted = false;
    let dodgeSide = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lastFrame = performance.now();
    let wasVisible = false;
    const draw = (now: number) => {
      const { battle: current, version } = state.current;
      const { monster: destination, size, visible, fallback } = renderState.current;
      const blend = wasVisible ? 1 - Math.exp(-(now - lastFrame) / 95) : 1;
      lastFrame = now;
      wasVisible = visible;
      const position = displayed.current;
      position.x += (destination.x / width - position.x) * blend;
      position.y += (destination.y / height - position.y) * blend;
      position.size = size === undefined ? undefined : (position.size ?? size) + (size - (position.size ?? size)) * blend;
      const element = guardianElement.current;
      if (element) {
        element.style.left = position.x * 100 + "%";
        element.style.top = position.y * 100 + "%";
        element.style.width = position.size === undefined ? "" : position.size * 100 + "%";
      }
      const monster = { x: position.x * width, y: position.y * height };
      if (version !== lastVersion) {
        lastVersion = version;
        if (["hit", "rescue", "interrupt", "blocked", "charge-hit"].includes(current.event)) impactAt = now;
        if (current.event === "hurt" && current.actor === playerId && current.nextAt !== impactDeadline) {
          impactDeadline = current.nextAt;
          hurtAt = now;
        }
        if (current.event === "dodge" && current.actor === playerId) {
          dodgeSide = current.dodgeSide ?? 1;
        }
      }
      const time = reduced ? 0 : now;
      const y = monster.y + Math.sin(time / 460) * 5;
      if (current.fired && current.nextAt !== lastEnemyShotDeadline) {
        lastEnemyShotDeadline = current.nextAt;
        enemyShotAt = now;
        targeted = playerId !== undefined && current.target === playerId;
        dodgeSide = 0;
        enemySource = { x: monster.x, y };
      }
      context.clearRect(0, 0, width, height);
      const ellipse = (x: number, cy: number, rx: number, ry: number, color: string | CanvasGradient) => {
        context.fillStyle = color;
        context.beginPath();
        context.ellipse(x, cy, rx, ry, 0, 0, 2 * Math.PI);
        context.fill();
      };

      const energyOrb = (x: number, cy: number, radius: number, hostile: boolean) => {
        const glow = context.createRadialGradient(x, cy, 0, x, cy, radius);
        glow.addColorStop(0, hostile ? "#fff5d4" : "#f0fffe");
        glow.addColorStop(.23, hostile ? "#ffd18d" : "#a2fff0");
        glow.addColorStop(.49, hostile ? "#fa426e" : "#22cdeb");
        glow.addColorStop(.77, hostile ? "#a61e6777" : "#2048de77");
        glow.addColorStop(1, hostile ? "#8b125700" : "#174cd100");
        ellipse(x, cy, radius, radius, glow);
        context.strokeStyle = hostile ? "#ffd3a4a0" : "#c6fff8aa";
        context.lineWidth = Math.max(1, radius * .035);
        for (let ring = 0; ring < 3; ring++) {
          const rotation = time / (hostile ? 100 : 190) + ring * Math.PI / 3;
          context.beginPath();
          context.ellipse(x, cy, radius * .7, radius * .34, rotation, ring, ring + Math.PI * 1.16);
          context.stroke();
        }
      };

      if (visible && fallback && current.hp > 0) {
        const glow = context.createRadialGradient(monster.x, y, 12, monster.x, y, 91);
        glow.addColorStop(0, current.target === null ? "#c6a1fa88" : "#ff6c8177");
        glow.addColorStop(1, "#4f279500");
        ellipse(monster.x, y, 91, 91, "#39235655");
        ellipse(monster.x, y, 91, 91, glow);
        ellipse(monster.x, y, 50, 48, "#3d285c");
        ellipse(monster.x - 37, y + 8, 18, 20, "#5b3975");
        ellipse(monster.x + 37, y + 8, 18, 20, "#5b3975");
        ellipse(monster.x, y, 19, 17, current.target === null ? "#d6b5ff" : "#ff93a8");
        ellipse(monster.x, y, 6, 11, "#2b123d");
        if ((current.shieldHp ?? current.hp - 3) > 0) {
          context.fillStyle = "#8acbff45";
          context.strokeStyle = "#ffd48a";
          context.lineWidth = 2.5;
          context.beginPath();
          context.moveTo(monster.x, y - 65);
          context.lineTo(monster.x + 48, y - 45);
          context.quadraticCurveTo(monster.x + 48, y + 38, monster.x, y + 67);
          context.quadraticCurveTo(monster.x - 48, y + 38, monster.x - 48, y - 45);
          context.closePath();
          context.fill();
          context.stroke();
        }
      }

      if (visible && current.target !== null && !current.fired) {
        const radius = reduced ? 13 : 12 + 4 * Math.sin(now / 90);
        energyOrb(monster.x, y, radius * 2, true);
      }

      const enemyShot = now - enemyShotAt;
      if (enemyShot < enemyShotMs) {
        const progress = Math.min(1, enemyShot / enemyFlightMs);
        if (visible) {
          const burst = reduced ? 18 : 20 + progress * 52;
          context.globalAlpha = 1 - enemyShot / enemyShotMs;
          context.strokeStyle = "#ff6686";
          context.lineWidth = 5;
          context.beginPath();
          context.ellipse(monster.x, y, burst, burst * .72, 0, 0, Math.PI * 2);
          context.stroke();
          context.globalAlpha = 1;
        }
        if (targeted && !reduced && progress < 1 && now - hurtAt > 310) {
          const approach = progress * progress;
          const radius = 15 + Math.hypot(width, height) * .7 * approach * approach;
          const endX = width * (.5 - dodgeSide * 1.15);
          const boltX = enemySource.x + (endX - enemySource.x) * approach;
          const boltY = enemySource.y + (height * .53 - enemySource.y) * approach;
          energyOrb(boltX, boltY, radius, true);
        }
      }
      const sinceHit = now - hurtAt;
      if (sinceHit < 310) {
        context.fillStyle = "rgba(255, 60, 104, " + .28 * (1 - sinceHit / 310) + ")";
        context.fillRect(0, 0, width, height);
      }

      if (visible && !reduced && now - impactAt < 420) {
        const progress = (now - impactAt) / 420;
        context.globalAlpha = 1 - progress;
        const color = current.event === "blocked" ? "#ffd48a" : "#a9fff1";
        for (let i = 0; i < 13; i++) {
          const angle = i * 2.39996;
          const distance = 27 + progress * (35 + i % 5 * 8);
          ellipse(monster.x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, 2.5, 2.5, color);
        }
        context.globalAlpha = 1;
      }

      if (interactive && visible && current.status === "active") {
        const point = drag.current ?? launcher;
        if (drag.current) {
          context.strokeStyle = "#f8d78b";
          context.lineWidth = 2;
          context.beginPath();
          context.moveTo(launcher.x - 25, launcher.y - 8);
          context.lineTo(point.x, point.y);
          context.lineTo(launcher.x + 25, launcher.y - 8);
          context.stroke();
          const aim = (launcher.x - point.x) / Math.max(minPull, point.y - launcher.y);
          for (let j = 1; j <= 8; j++) ellipse(launcher.x + aim * j * 23, launcher.y + Math.sign(monster.y - launcher.y) * j * 23, 2, 2, "#c2fff2");
        }
        const charge = chargeStarted.current === null ? 0 : Math.min(1, (now - chargeStarted.current) / maxChargeMs);
        energyOrb(point.x, point.y, 22 + charge * 14, false);
        if (charge > 0) {
          context.lineWidth = 3;
          context.strokeStyle = charge === 1 ? "#fff2ad" : "#a2fff0";
          context.beginPath();
          context.arc(point.x, point.y, 23 + charge * 12, -Math.PI / 2, -Math.PI / 2 + charge * Math.PI * 2);
          context.stroke();
          if (charge >= .5) {
            context.fillStyle = "#fff2ad";
            context.font = "bold 15px sans-serif";
            context.textAlign = "center";
            context.fillText(charge === 1 ? "×3" : "×2", point.x, point.y - 40);
          }
        }
        const shot = projectile.current;
        if (shot) {
          const progress = (now - shot.started) / 230;
          if (progress <= 1.15) {
            for (let i = 5; i >= 0; i--) {
              const trail = Math.max(0, progress - i * .048);
              context.globalAlpha = 1 - i / 6;
              energyOrb(launcher.x + shot.aim * shot.flight * trail, launcher.y + shot.vertical * trail, (21 - i * 2 + (shot.power - 1) * 7) * (1 - .42 * trail), false);
            }
            context.globalAlpha = 1;
          }
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [interactive, playerId]);

  const move = (payload: object) => onMove?.({ checkpoint: room.completed, attempt: battle.attempt, ...payload });
  const shoot = (direction?: number) => {
    const started = chargeStarted.current;
    cancelCharge();
    if (!canShoot) return;
    const now = performance.now();
    const chargeMs = started === null ? 0 : Math.min(maxChargeMs, Math.floor(now - started));
    const power = 1 + Math.floor(chargeMs / chargeStepMs);
    const targetX = displayed.current.x * width;
    const vertical = displayed.current.y * height - launcher.y;
    const flight = Math.max(30, Math.abs(vertical));
    direction = direction ?? (targetX - launcher.x) / flight;
    projectile.current = { aim: direction, flight, vertical, started: now, power };
    const error = (launcher.x + direction * flight - targetX) / 190;
    move({ move: "shoot", chargeMs, bearing: anchor?.bearing, aim: Math.max(-4, Math.min(4, error)), shot: Date.now() + "-" + sequence.current++ });
  };
  const pointAt = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * width / rect.width, y: (event.clientY - rect.top) * height / rect.height };
  };

  return (
    <div className={"room-battle" + (target && target.id === playerId ? " room-battle-targeted" : "")}>
      {visible && !fallback && <Guardian element={guardianElement} rotation={located ? anchor?.rotation : undefined} bearing={shotBearing}
        shield={(battle.shieldHp ?? battle.hp - 3) > 0} attacking={target !== undefined && !battle.fired} onUnavailable={() => setFallback(true)} />}
      <canvas className="room-battle-controls" ref={canvas} width={width} height={height} tabIndex={onMove ? 0 : undefined}
        aria-label={onMove ? "光弾。下に引いてタメるか、Enterを押し続け、離して発射" : "守護者"}
        onKeyDown={event => {
          if (onMove && (event.key === " " || event.key === "Enter")) {
            event.preventDefault();
            if (!event.repeat && canShoot && !drag.current && chargeKey.current === null) {
              chargeKey.current = event.key;
              chargeStarted.current = performance.now();
              setDragging(true);
            }
          }
        }}
        onKeyUp={event => {
          if (event.key === chargeKey.current) {
            event.preventDefault();
            shoot();
          }
        }}
        onBlur={cancelCharge}
        onPointerDown={event => {
          const p = pointAt(event);
          if (!canShoot || !event.isPrimary || chargeKey.current !== null || Math.hypot(p.x - launcher.x, p.y - launcher.y) > 55) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = p;
          setDragging(true);
        }}
        onPointerMove={event => {
          if (!event.isPrimary || !drag.current) return;
          const point = pointAt(event);
          drag.current = point;
          if (point.y - launcher.y >= minPull) chargeStarted.current ??= performance.now();
          else chargeStarted.current = null;
        }}
        onLostPointerCapture={() => { if (drag.current) cancelCharge(); }}
        onPointerCancel={event => { if (event.isPrimary) cancelCharge(); }}
        onPointerUp={event => {
          if (!event.isPrimary || !drag.current) return;
          const p = pointAt(event);
          const pull = p.y - launcher.y;
          if (pull >= minPull) shoot(Math.max(-4, Math.min(4, (launcher.x - p.x) / pull)));
          else cancelCharge();
        }} />
      <div className="room-battle-hud">
        <strong>守護者</strong>
        <progress max={6} value={battle.hp} aria-label="守護者の体力" />
        <div className="room-battle-hearts">
          {room.players.map(player => (
            <span key={player.id}>{player.name} <b aria-label={"体力 " + battle.players[player.id] + " / 3"}>
              {"♥".repeat(battle.players[player.id]) + "♡".repeat(3 - battle.players[player.id])}
            </b></span>
          ))}
        </div>
      </div>
      <div className="room-battle-message" role="status">
        {target && !battle.fired && battle.status === "active" && battle.chargeRequired !== undefined && (
          <div>攻撃阻止 {battle.chargeHits ?? 0} / {battle.chargeRequired}</div>
        )}
        {battle.status === "lost" ? "守護者の攻撃を受けた！"
          : battle.fired && target ? (target.id === playerId ? "いまだ！ スマホを横にずらして回避！" : target.name + " に光弾が飛んでいる！")
          : interactive && !located ? "見つけた図柄をカメラに映して、守護者を表示しよう。"
          : target && solo ? "狙われている！ 発射に備えよう。"
          : target ? (target.id === playerId ? "狙われている！ 発射に備えよう。" : target.name + " が狙われている！ 光弾で援護しよう。")
          : battle.event === "rescue" ? actor?.name + " が仲間を援護した！"
          : battle.event === "interrupt" ? "守護者の攻撃を止めた！"
          : battle.event === "dodge" ? (actor?.id === playerId ? "攻撃をかわした！" : actor?.name + " が攻撃をかわした！")
          : battle.event === "hurt" ? actor?.name + " が攻撃を受けた！"
          : battle.event === "blocked" ? "盾にはじかれた！ 別の仲間が撃とう。"
          : battle.event === "miss" ? "光弾が外れた！"
          : (battle.shieldHp ?? battle.hp - 3) > 0 ? (solo ? "金色の盾に光弾を当てて壊そう。" : "金色の盾は交互に光弾を当てると壊れる。")
          : solo ? "盾が壊れた！ 守護者に光弾を当てよう。" : "盾が壊れた！ みんなで光弾を当てよう。"}
      </div>
      {battle.status === "lost" && onMove && <button className="room-battle-retry" type="button" onClick={() => move({ move: "retry" })} disabled={disabled}>もう一度</button>}
      {battle.status === "active" && onMove && located && <p className="room-battle-guide">{dragging ? "引いたままタメる・離すと発射" : "光の玉を下に引いてタメる"}</p>}
    </div>
  );
}
