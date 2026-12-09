"use client";

import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type Ball,
  createRack,
  getActiveBallCount,
  getSystemEnergy,
  pockets,
  SIMULATION_HZ,
  shots,
  stepSimulation,
  table,
} from "@/lib/physics";
import { billiardAudio } from "@/lib/sound";

type ImpactRing = {
  alpha: number;
  radius: number;
  x: number;
  y: number;
};

type TrailPoint = {
  x: number;
  y: number;
};

function drawSimulationTable(
  context: CanvasRenderingContext2D,
  balls: Ball[],
  trail: TrailPoint[],
  impacts: ImpactRing[],
) {
  const { height, rail, width } = table;
  const playWidth = width - rail * 2;
  const playHeight = height - rail * 2;

  context.clearRect(0, 0, width, height);

  // Outer smoked walnut frame.
  context.fillStyle = "#28150c";
  context.fillRect(0, 0, width, height);

  // Subtle walnut bevel highlight.
  const railGrad = context.createLinearGradient(0, 0, 0, height);
  railGrad.addColorStop(0, "rgba(182, 121, 74, 0.22)");
  railGrad.addColorStop(0.5, "rgba(182, 121, 74, 0.04)");
  railGrad.addColorStop(1, "rgba(0, 0, 0, 0.28)");
  context.fillStyle = railGrad;
  context.fillRect(0, 0, width, height);

  // Inner brass diamond sights along long and short rails.
  context.fillStyle = "#d9bf82";
  for (let i = 1; i <= 7; i += 1) {
    if (i === 4) continue;
    const x = rail + (playWidth * i) / 8;
    drawDiamondSight(context, x, rail * 0.48);
    drawDiamondSight(context, x, height - rail * 0.48);
  }
  for (let i = 1; i <= 3; i += 1) {
    const y = rail + (playHeight * i) / 4;
    drawDiamondSight(context, rail * 0.48, y);
    drawDiamondSight(context, width - rail * 0.48, y);
  }

  // Cushion shadow & spruce baize surface.
  context.fillStyle = "#0d4b37";
  context.beginPath();
  context.roundRect(rail - 5, rail - 5, playWidth + 10, playHeight + 10, 10);
  context.fill();

  const feltGrad = context.createRadialGradient(
    width * 0.5,
    height * 0.45,
    40,
    width * 0.5,
    height * 0.5,
    width * 0.6,
  );
  feltGrad.addColorStop(0, "#196c52");
  feltGrad.addColorStop(1, "#12503c");
  context.fillStyle = feltGrad;
  context.beginPath();
  context.roundRect(rail, rail, playWidth, playHeight, 8);
  context.fill();

  // Inner cushion lip hairline.
  context.strokeStyle = "rgba(8, 36, 26, 0.55)";
  context.lineWidth = 2;
  context.beginPath();
  context.roundRect(rail + 1, rail + 1, playWidth - 2, playHeight - 2, 7);
  context.stroke();

  // Baize markings: head string + foot spot.
  context.strokeStyle = "rgba(255, 255, 255, 0.1)";
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(rail + playWidth * 0.2, rail + 4);
  context.lineTo(rail + playWidth * 0.2, height - rail - 4);
  context.stroke();

  context.fillStyle = "rgba(255, 255, 255, 0.2)";
  context.beginPath();
  context.arc(rail + playWidth * 0.62, height * 0.5, 3, 0, Math.PI * 2);
  context.fill();

  // Six leather pockets.
  for (const pocket of pockets) {
    context.fillStyle = "#120d0a";
    context.beginPath();
    context.arc(pocket.x, pocket.y, 17, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = "#040404";
    context.beginPath();
    context.arc(pocket.x, pocket.y, 13.5, 0, Math.PI * 2);
    context.fill();
  }

  // Cue ball trail to visualize velocity & deflection.
  if (trail.length > 1) {
    for (let i = 1; i < trail.length; i += 1) {
      const alpha = (i / trail.length) * 0.22;
      context.strokeStyle = `rgba(248, 250, 252, ${alpha.toFixed(3)})`;
      context.lineWidth = 2 + (i / trail.length) * 2;
      context.lineCap = "round";
      context.beginPath();
      context.moveTo(trail[i - 1].x, trail[i - 1].y);
      context.lineTo(trail[i].x, trail[i].y);
      context.stroke();
    }
  }

  // Subtle collision ripples.
  for (const impact of impacts) {
    context.strokeStyle = `rgba(235, 208, 140, ${impact.alpha.toFixed(3)})`;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(impact.x, impact.y, impact.radius, 0, Math.PI * 2);
    context.stroke();
  }

  // Balls with grounded shadow & specular sheen.
  for (const ball of balls) {
    if (ball.pocketed) continue;

    // Grounded contact shadow.
    context.fillStyle = "rgba(7, 16, 12, 0.36)";
    context.beginPath();
    context.ellipse(
      ball.position.x + 2.5,
      ball.position.y + 4,
      ball.radius * 0.96,
      ball.radius * 0.88,
      0,
      0,
      Math.PI * 2,
    );
    context.fill();

    // Base sphere fill.
    context.fillStyle = ball.color;
    context.beginPath();
    context.arc(ball.position.x, ball.position.y, ball.radius, 0, Math.PI * 2);
    context.fill();

    // Subtle 3D shading overlay.
    const shadeGrad = context.createRadialGradient(
      ball.position.x - ball.radius * 0.35,
      ball.position.y - ball.radius * 0.38,
      ball.radius * 0.12,
      ball.position.x,
      ball.position.y,
      ball.radius,
    );
    shadeGrad.addColorStop(0, "rgba(255, 255, 255, 0.34)");
    shadeGrad.addColorStop(0.55, "rgba(255, 255, 255, 0)");
    shadeGrad.addColorStop(1, "rgba(0, 0, 0, 0.28)");
    context.fillStyle = shadeGrad;
    context.beginPath();
    context.arc(ball.position.x, ball.position.y, ball.radius, 0, Math.PI * 2);
    context.fill();

    // Rim outline.
    context.strokeStyle =
      ball.id === 0 ? "rgba(15, 20, 25, 0.22)" : "rgba(255, 255, 255, 0.25)";
    context.lineWidth = 1;
    context.beginPath();
    context.arc(ball.position.x, ball.position.y, ball.radius, 0, Math.PI * 2);
    context.stroke();

    // Crisp specular highlight dot.
    context.fillStyle = "rgba(255, 255, 255, 0.65)";
    context.beginPath();
    context.arc(
      ball.position.x - ball.radius * 0.34,
      ball.position.y - ball.radius * 0.34,
      ball.radius * 0.18,
      0,
      Math.PI * 2,
    );
    context.fill();
  }
}

function drawDiamondSight(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
) {
  context.beginPath();
  context.moveTo(x, y - 3);
  context.lineTo(x + 2.5, y);
  context.lineTo(x, y + 3);
  context.lineTo(x - 2.5, y);
  context.closePath();
  context.fill();
}

export function SimulationDemo() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballsRef = useRef<Ball[]>([]);
  const trailRef = useRef<TrailPoint[]>([]);
  const impactsRef = useRef<ImpactRing[]>([]);
  const collisionRef = useRef(0);
  const lastStatCommitRef = useRef(0);

  const [friction, setFriction] = useState(0.992);
  const [isRunning, setIsRunning] = useState(true);
  const [power, setPower] = useState(74);
  const [shotValue, setShotValue] = useState(shots[0].value);
  const [muted, setMuted] = useState(true);
  const [stats, setStats] = useState({
    activeBalls: 5,
    collisions: 0,
    energy: 0,
  });

  useEffect(() => {
    // Keep workbench silent until user opts into sound on landing preview.
    setMuted(billiardAudio.isMuted());
  }, []);

  const selectedShot = useMemo(
    () => shots.find((shot) => shot.value === shotValue) ?? shots[0],
    [shotValue],
  );

  const reset = useCallback(() => {
    collisionRef.current = 0;
    trailRef.current = [];
    impactsRef.current = [];
    const nextBalls = createRack(selectedShot, power);
    ballsRef.current = nextBalls;
    setStats({
      activeBalls: getActiveBallCount(nextBalls),
      collisions: 0,
      energy: Math.round(getSystemEnergy(nextBalls)),
    });
  }, [power, selectedShot]);

  useEffect(() => {
    reset();
  }, [reset]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");

    if (!canvas || !context) {
      return;
    }

    let animationFrame = 0;
    let previous = performance.now();
    let accumulator = 0;

    const render = (now: number) => {
      const elapsed = Math.min(now - previous, 80) / 1000;
      previous = now;
      accumulator += elapsed;

      if (isRunning) {
        while (accumulator >= 1 / SIMULATION_HZ) {
          const stepContacts = stepSimulation(ballsRef.current, friction);
          if (stepContacts > 0) {
            collisionRef.current += stepContacts;
            const cue = ballsRef.current[0];
            if (cue && impactsRef.current.length < 10) {
              impactsRef.current.push({
                alpha: 0.72,
                radius: cue.radius * 1.15,
                x: cue.position.x,
                y: cue.position.y,
              });
            }
            if (!muted) {
              billiardAudio.playBallClack(
                Math.min(0.85, 0.25 + stepContacts * 0.2),
              );
            }
          }

          const cue = ballsRef.current[0];
          if (cue && Math.hypot(cue.velocity.x, cue.velocity.y) > 12) {
            const prev = trailRef.current[trailRef.current.length - 1];
            if (
              !prev ||
              Math.hypot(cue.position.x - prev.x, cue.position.y - prev.y) > 6
            ) {
              trailRef.current.push({ x: cue.position.x, y: cue.position.y });
              if (trailRef.current.length > 22) {
                trailRef.current.shift();
              }
            }
          }

          accumulator -= 1 / SIMULATION_HZ;
        }

        // Fade visual ripples outside fixed step.
        impactsRef.current = impactsRef.current
          .map((item) => ({
            ...item,
            alpha: item.alpha - elapsed * 2.2,
            radius: item.radius + elapsed * 34,
          }))
          .filter((item) => item.alpha > 0.02);
      } else {
        accumulator = 0;
      }

      drawSimulationTable(
        context,
        ballsRef.current,
        trailRef.current,
        impactsRef.current,
      );

      // Throttle React HUD updates (~12 Hz) to eliminate 60Hz DOM re-renders.
      if (now - lastStatCommitRef.current >= 85) {
        lastStatCommitRef.current = now;
        const energy = Math.round(getSystemEnergy(ballsRef.current));
        const activeBalls = getActiveBallCount(ballsRef.current);
        const totalCollisions = collisionRef.current;

        setStats((current) => {
          if (
            current.activeBalls === activeBalls &&
            current.collisions === totalCollisions &&
            current.energy === energy
          ) {
            return current;
          }
          return { activeBalls, collisions: totalCollisions, energy };
        });
      }

      animationFrame = requestAnimationFrame(render);
    };

    animationFrame = requestAnimationFrame(render);

    return () => cancelAnimationFrame(animationFrame);
  }, [friction, isRunning, muted]);

  const handleToggleAudio = () => {
    billiardAudio.unlock();
    const nextMuted = billiardAudio.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted) {
      billiardAudio.playCueStrike(0.55);
    }
  };

  return (
    <section
      aria-label="Interactive physics workbench"
      className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_14px_38px_-18px_rgba(15,20,25,0.16)]"
    >
      {/* Top Workbench Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-border border-b px-4 py-3">
        <fieldset
          className="m-0 inline-flex rounded-lg border border-border bg-muted/80 p-0.5"
          aria-label="Shot presets"
        >
          {shots.map((shot) => {
            const active = shot.value === shotValue;
            return (
              <button
                key={shot.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setShotValue(shot.value);
                  setIsRunning(true);
                }}
                className={`interactive-press rounded-md px-3 py-1.5 font-medium text-xs transition-colors ${
                  active
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {shot.label}
              </button>
            );
          })}
        </fieldset>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsRunning((running) => !running)}
            className="interactive-press inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 font-medium text-background text-xs transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            {isRunning ? (
              <Pause className="size-3.5" aria-hidden="true" />
            ) : (
              <Play className="size-3.5" aria-hidden="true" />
            )}
            <span>{isRunning ? "Pause" : "Run"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              reset();
              setIsRunning(true);
            }}
            aria-label="Replay shot"
            title="Replay shot"
            className="interactive-press inline-flex size-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleToggleAudio}
            aria-label={muted ? "Unmute table audio" : "Mute table audio"}
            aria-pressed={!muted}
            title={muted ? "Enable audio" : "Mute audio"}
            className="interactive-press inline-flex size-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            {muted ? (
              <VolumeX className="size-3.5" aria-hidden="true" />
            ) : (
              <Volume2
                className="size-3.5 text-foreground"
                aria-hidden="true"
              />
            )}
          </button>
        </div>
      </div>

      {/* Tactile Table Viewport (true 3:2 aspect matching 780x520 physics) */}
      <div className="bg-table-frame p-2.5 sm:p-3.5">
        <div className="overflow-hidden rounded-lg ring-1 ring-black/40">
          <canvas
            ref={canvasRef}
            aria-label="Interactive billiards physics simulation"
            className="block aspect-[3/2] h-auto w-full"
            height={table.height}
            width={table.width}
          />
        </div>
      </div>

      {/* Bottom Parameter Sliders + Live Tabular Telemetry */}
      <div className="grid gap-4 border-border border-t px-4 py-3.5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
          <label className="grid gap-1.5">
            <span className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">
                Shot impulse
              </span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {power}%
              </span>
            </span>
            <input
              type="range"
              min={35}
              max={100}
              value={power}
              onChange={(event) => setPower(Number(event.target.value))}
              className="cue-range w-full"
            />
          </label>

          <label className="grid gap-1.5">
            <span className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">
                Cloth drag
              </span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {friction.toFixed(3)}
              </span>
            </span>
            <input
              type="range"
              min={0.982}
              max={0.998}
              step={0.001}
              value={friction}
              onChange={(event) => setFriction(Number(event.target.value))}
              className="cue-range w-full"
            />
          </label>
        </div>

        <dl className="flex items-center justify-between gap-5 border-border border-t pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Active
            </dt>
            <dd className="font-mono font-semibold text-sm text-foreground tabular-nums">
              {stats.activeBalls}/5
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Energy
            </dt>
            <dd className="font-mono font-semibold text-sm text-foreground tabular-nums">
              {stats.energy}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Contacts
            </dt>
            <dd className="font-mono font-semibold text-sm text-foreground tabular-nums">
              {stats.collisions}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
