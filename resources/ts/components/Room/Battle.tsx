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
const launcher = { x: 200, y: 417 };


export function Battle({ room, playerId, onMove, disabled, anchor, cameraLive }: Props) {
  const battle = room.battle!;
  const solo = room.players.length === 1;
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Point | null>(null);
  const projectile = useRef<{ aim: number; flight: number; started: number } | null>(null);
  const state = useRef({ battle, version: room.version });
  const sequence = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [fallback, setFallback] = useState(false);
  const interactive = Boolean(onMove);
  const located = Boolean(cameraLive && anchor && anchor.x >= 0 && anchor.x <= 1 && anchor.y >= 0 && anchor.y <= 1);
  const visible = !interactive || located;
  const monster = located && anchor ? { x: anchor.x * width, y: Math.max(.07, Math.min(.72, anchor.y - .085)) * height } : { x: 200, y: 227 };
  const renderState = useRef({ monster, visible, fallback });
  renderState.current = { monster, visible, fallback };
  state.current = { battle, version: room.version };
  const target = room.players.find(player => player.id === battle.target);
  const actor = room.players.find(player => player.id === battle.actor);
  const canShoot = interactive && located && !disabled && battle.status === "active";

  useEffect(() => {
    drag.current = null;
    setDragging(false);
  }, [battle.status]);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    let frame: number;
    let lastVersion = state.current.version;
    let impactAt = -1000;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = (now: number) => {
      const { battle: current, version } = state.current;
      const { monster, visible, fallback } = renderState.current;
      if (version !== lastVersion) {
        lastVersion = version;
        if (["hit", "rescue", "interrupt", "blocked"].includes(current.event)) impactAt = now;
      }
      const time = reduced ? 0 : now;
      const y = monster.y + Math.sin(time / 460) * 5;
      context.clearRect(0, 0, width, height);
      const ellipse = (x: number, cy: number, rx: number, ry: number, color: string | CanvasGradient) => {
        context.fillStyle = color;
        context.beginPath();
        context.ellipse(x, cy, rx, ry, 0, 0, 2 * Math.PI);
        context.fill();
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
        if (current.hp > 3) {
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
          const aim = (launcher.x - point.x) / Math.max(18, point.y - launcher.y);
          for (let j = 1; j <= 8; j++) ellipse(launcher.x + aim * j * 23, launcher.y - j * 23, 2, 2, "#c2fff2");
        }
        context.shadowColor = "#8af5f0";
        context.shadowBlur = 17;
        ellipse(point.x, point.y, 13, 13, "#9ff7f1");
        context.shadowBlur = 0;
        const shot = projectile.current;
        if (shot) {
          const progress = (now - shot.started) / 230;
          if (progress <= 1.15) {
            ellipse(launcher.x + shot.aim * shot.flight * progress, launcher.y - shot.flight * progress, 7, 7, "#c1ffed");
          }
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [interactive]);

  const move = (payload: object) => onMove?.({ checkpoint: room.completed, attempt: battle.attempt, ...payload });
  const flight = Math.max(30, launcher.y - monster.y);
  const shoot = (direction: number) => {
    if (!canShoot) return;
    projectile.current = { aim: direction, flight, started: performance.now() };
    const error = (launcher.x + direction * flight - monster.x) / 190;
    move({ move: "shoot", aim: Math.max(-4, Math.min(4, error)), shot: Date.now() + "-" + sequence.current++ });
  };
  const pointAt = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * width / rect.width, y: (event.clientY - rect.top) * height / rect.height };
  };

  return (
    <div className={"room-battle" + (target?.id === playerId ? " room-battle-targeted" : "")}>
      {visible && !fallback && <Guardian x={monster.x / width} y={monster.y / height}
        shield={battle.hp > 3} attacking={target !== undefined} onUnavailable={() => setFallback(true)} />}
      <canvas className="room-battle-controls" ref={canvas} width={width} height={height} tabIndex={onMove ? 0 : undefined}
        aria-label={onMove ? "光弾。下に引いて離すか、Enterで撃つ" : "守護者"}
        onKeyDown={event => {
          if (onMove && (event.key === " " || event.key === "Enter")) {
            event.preventDefault();
            if (!event.repeat) shoot((monster.x - launcher.x) / flight);
          }
        }}
        onPointerDown={event => {
          const p = pointAt(event);
          if (!canShoot || Math.hypot(p.x - launcher.x, p.y - launcher.y) > 55) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = p;
          setDragging(true);
        }}
        onPointerMove={event => { if (drag.current) drag.current = pointAt(event); }}
        onPointerCancel={() => { drag.current = null; setDragging(false); }}
        onPointerUp={event => {
          if (!drag.current) return;
          drag.current = null;
          setDragging(false);
          const p = pointAt(event);
          const pull = p.y - launcher.y;
          if (pull >= 18) shoot(Math.max(-4, Math.min(4, (launcher.x - p.x) / pull)));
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
        {battle.status === "lost" ? "守護者の攻撃を受けた！"
          : interactive && !located ? "見つけた図柄をカメラに映して、守護者を表示しよう。"
          : target && solo ? "狙われている！ 光弾を当てて攻撃を止めよう。"
          : target ? (target.id === playerId ? "狙われている！ 仲間の援護を待とう。" : target.name + " が狙われている！ 光弾で援護しよう。")
          : battle.event === "rescue" ? actor?.name + " が仲間を援護した！"
          : battle.event === "interrupt" ? "守護者の攻撃を止めた！"
          : battle.event === "hurt" ? actor?.name + " が攻撃を受けた！"
          : battle.event === "blocked" ? "盾にはじかれた！ 別の仲間が撃とう。"
          : battle.event === "miss" ? "光弾が外れた！"
          : battle.hp > 3 ? (solo ? "金色の盾に光弾を当てて壊そう。" : "金色の盾は交互に光弾を当てると壊れる。")
          : solo ? "盾が壊れた！ 守護者に光弾を当てよう。" : "盾が壊れた！ みんなで光弾を当てよう。"}
      </div>
      {battle.status === "lost" && onMove && <button className="room-battle-retry" type="button" onClick={() => move({ move: "retry" })} disabled={disabled}>もう一度</button>}
      {battle.status === "active" && onMove && located && <p className="room-battle-guide">{dragging ? "離すと発射" : "光の玉を下に引いて離す"}</p>}
    </div>
  );
}
