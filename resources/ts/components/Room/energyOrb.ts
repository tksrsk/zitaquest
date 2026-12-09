export function drawEnergyOrb(context: CanvasRenderingContext2D, time: number, x: number, cy: number, radius: number, hostile: boolean) {
  const glow = context.createRadialGradient(x, cy, 0, x, cy, radius);
  glow.addColorStop(0, hostile ? "#fff5d4" : "#f0fffe");
  glow.addColorStop(.23, hostile ? "#ffd18d" : "#a2fff0");
  glow.addColorStop(.49, hostile ? "#fa426e" : "#22cdeb");
  glow.addColorStop(.77, hostile ? "#a61e6777" : "#2048de77");
  glow.addColorStop(1, hostile ? "#8b125700" : "#174cd100");
  context.fillStyle = glow;
  context.beginPath();
  context.arc(x, cy, radius, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = hostile ? "#ffd3a4a0" : "#c6fff8aa";
  context.lineWidth = Math.max(1, radius * .035);
  for (let ring = 0; ring < 3; ring++) {
    const rotation = time / (hostile ? 100 : 190) + ring * Math.PI / 3;
    context.beginPath();
    context.ellipse(x, cy, radius * .7, radius * .34, rotation, ring, ring + Math.PI * 1.16);
    context.stroke();
  }
}
