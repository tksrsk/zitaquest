import React, { useEffect, useRef } from "react";
import { PatternAnchor } from "./mindPattern";

export const VICTORY_REVEAL_MS = 1800;

interface Props {
  anchor: PatternAnchor | null;
  card: React.RefObject<HTMLDivElement>;
}

export function VictoryReveal({ anchor, card }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const origin = useRef(anchor);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const sparks = Array.from({ length: 72 }, (_, index) => ({
      angle: index * 2.39996,
      distance: .18 + (index * .618) % .55,
      size: 1.5 + index % 5,
      color: ["#fff2ae", "#ffc052", "#79f6ff", "#ba92ff"][index % 4],
    }));
    const start = performance.now();
    let frame: number;
    const draw = (now: number) => {
      const elapsed = Math.max(0, now - start);
      const bounds = element.getBoundingClientRect();
      const destination = card.current?.getBoundingClientRect();
      const { width, height } = bounds;
      if (width <= 0 || height <= 0) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (element.width !== pixelWidth || element.height !== pixelHeight) {
        element.width = pixelWidth;
        element.height = pixelHeight;
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);

      const sourceX = (origin.current?.x ?? .5) * width;
      const sourceY = (origin.current?.y ?? .38) * height;
      const cardX = destination ? (destination.left + destination.width / 2) - bounds.left : width / 2;
      const cardY = destination ? (destination.top + destination.height / 2) - bounds.top : height * .78;
      const span = Math.hypot(width, height);
      const burst = Math.min(1, elapsed / 610);
      const gather = Math.max(0, Math.min(1, (elapsed - 390) / 810));
      const settle = 1 - Math.max(0, Math.min(1, (elapsed - 1180) / 620));

      context.globalCompositeOperation = "lighter";
      for (let ring = 0; ring < 3; ring++) {
        const progress = (elapsed - ring * 85) / 540;
        if (progress < 0 || progress >= 1) continue;
        const radius = 12 + span * .42 * (1 - (1 - progress) ** 3);
        context.globalAlpha = (1 - progress) ** 2;
        context.strokeStyle = ring === 1 ? "#9df7ff" : "#ffd376";
        context.lineWidth = 2 + 8 * (1 - progress);
        context.beginPath();
        context.arc(sourceX, sourceY, radius, 0, Math.PI * 2);
        context.stroke();
      }

      for (const spark of sparks) {
        const spread = span * spark.distance * .54 * (1 - (1 - burst) ** 3);
        const swirl = spark.angle + gather * 1.25;
        const x = sourceX + (cardX - sourceX) * gather + Math.cos(swirl) * spread * (1 - gather);
        const y = sourceY + (cardY - sourceY) * gather + Math.sin(swirl) * spread * (1 - gather);
        context.globalAlpha = Math.min(1, elapsed / 70) * settle;
        context.strokeStyle = spark.color;
        context.lineWidth = spark.size;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x - Math.cos(swirl) * spark.size * 3, y - Math.sin(swirl) * spark.size * 3);
        context.stroke();
      }

      const flare = (x: number, y: number, radius: number, intensity: number) => {
        const light = context.createRadialGradient(x, y, 0, x, y, radius);
        light.addColorStop(0, "#fff8db");
        light.addColorStop(.18, "#ffd47a");
        light.addColorStop(.55, "#c279ff66");
        light.addColorStop(1, "#b684ff00");
        context.globalAlpha = intensity;
        context.fillStyle = light;
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      };
      flare(sourceX, sourceY, Math.max(1, span * .26), .8 * (1 - burst) ** 2);
      flare(cardX, cardY, Math.max(1, span * .21), gather ** 3 * settle);
      if (elapsed < VICTORY_REVEAL_MS) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [card]);

  return <canvas className="room-victory-reveal" ref={canvas} aria-hidden="true" />;
}
