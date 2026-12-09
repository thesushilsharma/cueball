"use client";

import { RotateCcw, Trophy, Volume2, VolumeX } from "lucide-react";
import type {
  Application,
  Container,
  Graphics,
  Text as PixiText,
} from "pixi.js";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyCueImpulse,
  type Ball,
  computeCueTrajectory,
  createEightBallRack,
  getActiveBallCount,
  getCueBall,
  getObjectBalls,
  getShotPowerFromPull,
  getSystemEnergy,
  MAX_PULL_LENGTH,
  MAX_SHOT_POWER,
  MIN_SHOT_POWER,
  POCKET_RADIUS,
  pocketSettledBalls,
  pockets,
  SIMULATION_HZ,
  stepSimulation,
  table,
  type Vector,
} from "@/lib/physics";
import { billiardAudio } from "@/lib/sound";

type AssignedGroup = "solid" | "stripe";
type GameStatus = "aiming" | "rolling" | "won";
type Player = 1 | 2;

type GameSnapshot = {
  activeBalls: number;
  currentPlayer: Player;
  energy: number;
  groups: Record<Player, AssignedGroup | null>;
  isFoul: boolean;
  message: string;
  pocketed: number[];
  remaining: Record<Player, number | null>;
  shotPower: number | null;
  status: GameStatus;
  winner: Player | null;
};

type ImpactRipple = {
  alpha: number;
  radius: number;
  x: number;
  y: number;
};

type PixiLayers = {
  aim: Graphics;
  aimLabels: Container;
  ballLabels: Map<number, PixiText>;
  balls: Graphics;
  colors: GameColors;
  impacts: Graphics;
  labels: Container;
  powerLabel: PixiText;
  table: Graphics;
};

type GameColors = {
  cushion: number;
  felt: number;
  guide: number;
  pocket: number;
  pocketRim: number;
  railDark: number;
  railLight: number;
};

const BALL_SWATCHES: Record<number, string> = {
  1: "#f5c542",
  2: "#2c5ef5",
  3: "#d14545",
  4: "#6f4bb8",
  5: "#e4772e",
  6: "#208a74",
  7: "#6a2d22",
  8: "#101418",
  9: "#f5c542",
  10: "#2c5ef5",
  11: "#d14545",
  12: "#6f4bb8",
  13: "#e4772e",
  14: "#208a74",
  15: "#6a2d22",
};

const initialSnapshot: GameSnapshot = {
  activeBalls: 0,
  currentPlayer: 1,
  energy: 0,
  groups: { 1: null, 2: null },
  isFoul: false,
  message: "Drag from the cue ball to aim, pull back for power, and release.",
  pocketed: [],
  remaining: { 1: null, 2: null },
  shotPower: null,
  status: "aiming",
  winner: null,
};

function computeRemainingByPlayer(
  balls: Ball[],
  groups: Record<Player, AssignedGroup | null>,
): Record<Player, number | null> {
  const objectBalls = getObjectBalls(balls);

  const countFor = (group: AssignedGroup | null) => {
    if (!group) return null;
    return objectBalls.filter((ball) => ball.group === group && !ball.pocketed)
      .length;
  };

  return {
    1: countFor(groups[1]),
    2: countFor(groups[2]),
  };
}

function getPocketedNumbers(balls: Ball[]): number[] {
  return getObjectBalls(balls)
    .filter((ball) => ball.pocketed)
    .map((ball) => ball.number ?? ball.id)
    .sort((a, b) => a - b);
}

export function GameTable() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const layersRef = useRef<PixiLayers | null>(null);
  const ballsRef = useRef<Ball[]>(createEightBallRack());
  const aimingRef = useRef(false);
  const aimPointRef = useRef<Vector | null>(null);
  const currentPlayerRef = useRef<Player>(1);
  const groupsRef = useRef<Record<Player, AssignedGroup | null>>({
    1: null,
    2: null,
  });
  const pocketedThisTurnRef = useRef<Ball[]>([]);
  const scratchedThisTurnRef = useRef(false);
  const statusRef = useRef<GameStatus>("aiming");
  const impactsRef = useRef<ImpactRipple[]>([]);
  const dirtyRef = useRef(true);
  const lastHudCommitRef = useRef(0);

  const [snapshot, setSnapshot] = useState<GameSnapshot>(initialSnapshot);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setMuted(billiardAudio.isMuted());
  }, []);

  const resetGame = useCallback(() => {
    ballsRef.current = createEightBallRack();
    currentPlayerRef.current = 1;
    groupsRef.current = { 1: null, 2: null };
    pocketedThisTurnRef.current = [];
    scratchedThisTurnRef.current = false;
    impactsRef.current = [];
    statusRef.current = "aiming";
    aimingRef.current = false;
    aimPointRef.current = null;
    dirtyRef.current = true;
    setSnapshot(initialSnapshot);
    drawDynamicLayers(layersRef.current, ballsRef.current, null, null, []);
  }, []);

  const syncAimPower = useCallback((aimPoint: Vector | null) => {
    const cueBall = getCueBall(ballsRef.current);

    if (!aimPoint || !cueBall) {
      setSnapshot((current) =>
        current.shotPower === null ? current : { ...current, shotPower: null },
      );
      return;
    }

    const pull = {
      x: cueBall.position.x - aimPoint.x,
      y: cueBall.position.y - aimPoint.y,
    };
    const rawPower = getShotPowerFromPull(pull);
    const nextPower = rawPower < MIN_SHOT_POWER ? 0 : Math.round(rawPower);

    setSnapshot((current) =>
      current.shotPower === nextPower
        ? current
        : { ...current, shotPower: nextPower },
    );
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const hostElement = host;
    let isMounted = true;
    let accumulator = 0;
    let resizeObserver: ResizeObserver | undefined;
    let removeListeners: (() => void) | undefined;

    async function mountPixi() {
      const { Application, Container, Graphics, Text } = await import(
        "pixi.js"
      );

      if (!isMounted || appRef.current) {
        return;
      }

      const app = new Application();
      await app.init({
        antialias: true,
        autoDensity: true,
        backgroundAlpha: 0,
        height: table.height,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        width: table.width,
      });

      if (!isMounted) {
        app.destroy(true);
        return;
      }

      app.canvas.className = "block h-full w-full touch-none cursor-crosshair";
      hostElement.appendChild(app.canvas);

      const fitTableView = () => {
        const width = hostElement.clientWidth;
        const height = hostElement.clientHeight;
        if (width === 0 || height === 0) return;

        app.renderer.resize(width, height);
        app.canvas.style.width = "100%";
        app.canvas.style.height = "100%";

        const scale = Math.min(width / table.width, height / table.height);
        app.stage.scale.set(scale);
        app.stage.position.set(
          (width - table.width * scale) / 2,
          (height - table.height * scale) / 2,
        );
      };

      fitTableView();
      resizeObserver = new ResizeObserver(fitTableView);
      resizeObserver.observe(hostElement);

      const labelsContainer = new Container();
      const ballLabels = new Map<number, PixiText>();

      // Pool 1..15 ball label Text instances once (eliminates per-frame text creation).
      for (const ball of ballsRef.current) {
        if (!ball.number) continue;
        const label = new Text({
          style: {
            align: "center",
            fill: ball.group === "black" ? "#101418" : "#1f2937",
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: 8.5,
            fontWeight: "700",
          },
          text: String(ball.number),
        });
        label.anchor.set(0.5);
        ballLabels.set(ball.number, label);
        labelsContainer.addChild(label);
      }

      const aimLabelsContainer = new Container();
      const powerLabel = new Text({
        style: {
          fill: "#f8fafc",
          fontFamily: "ui-monospace, Consolas, monospace",
          fontSize: 10.5,
          fontWeight: "700",
        },
        text: "0%",
      });
      powerLabel.anchor.set(0.5);
      powerLabel.visible = false;
      aimLabelsContainer.addChild(powerLabel);

      const layers: PixiLayers = {
        aim: new Graphics(),
        aimLabels: aimLabelsContainer,
        ballLabels,
        balls: new Graphics(),
        colors: getGameColors(),
        impacts: new Graphics(),
        labels: labelsContainer,
        powerLabel,
        table: new Graphics(),
      };

      app.stage.addChild(layers.table);
      app.stage.addChild(layers.impacts);
      app.stage.addChild(layers.balls);
      app.stage.addChild(layers.labels);
      app.stage.addChild(layers.aim);
      app.stage.addChild(layers.aimLabels);

      // Draw static table geometry once.
      drawTable(layers.table, layers.colors);
      drawDynamicLayers(layers, ballsRef.current, null, null, []);
      dirtyRef.current = false;

      const getTablePoint = (event: PointerEvent): Vector => {
        const rect = app.canvas.getBoundingClientRect();
        return {
          x: ((event.clientX - rect.left) / rect.width) * table.width,
          y: ((event.clientY - rect.top) / rect.height) * table.height,
        };
      };

      const cancelAim = () => {
        if (!aimingRef.current) return;
        aimingRef.current = false;
        aimPointRef.current = null;
        dirtyRef.current = true;
        setSnapshot((current) => ({ ...current, shotPower: null }));
        drawDynamicLayers(
          layers,
          ballsRef.current,
          null,
          null,
          impactsRef.current,
        );
      };

      const handlePointerDown = (event: PointerEvent) => {
        billiardAudio.unlock();
        const cueBall = getCueBall(ballsRef.current);
        const point = getTablePoint(event);

        if (
          statusRef.current !== "aiming" ||
          !cueBall ||
          Math.hypot(
            point.x - cueBall.position.x,
            point.y - cueBall.position.y,
          ) > 56
        ) {
          return;
        }

        try {
          app.canvas.setPointerCapture(event.pointerId);
        } catch {
          // Ignore environments without synthetic pointer capture support.
        }

        aimingRef.current = true;
        aimPointRef.current = point;
        syncAimPower(point);
        dirtyRef.current = true;

        drawDynamicLayers(
          layers,
          ballsRef.current,
          point,
          getShotPowerFromPull({
            x: cueBall.position.x - point.x,
            y: cueBall.position.y - point.y,
          }),
          impactsRef.current,
        );
      };

      const handlePointerMove = (event: PointerEvent) => {
        if (!aimingRef.current) return;

        const point = getTablePoint(event);
        const cueBall = getCueBall(ballsRef.current);
        aimPointRef.current = point;
        syncAimPower(point);
        dirtyRef.current = true;

        drawDynamicLayers(
          layers,
          ballsRef.current,
          point,
          cueBall
            ? getShotPowerFromPull({
                x: cueBall.position.x - point.x,
                y: cueBall.position.y - point.y,
              })
            : null,
          impactsRef.current,
        );
      };

      const handlePointerUp = (event: PointerEvent) => {
        if (!aimingRef.current) return;

        try {
          if (app.canvas.hasPointerCapture(event.pointerId)) {
            app.canvas.releasePointerCapture(event.pointerId);
          }
        } catch {
          // Safe fallback if pointer already released.
        }

        const cueBall = getCueBall(ballsRef.current);
        const aimPoint = aimPointRef.current;
        if (!cueBall || !aimPoint) return;

        const pull = {
          x: cueBall.position.x - aimPoint.x,
          y: cueBall.position.y - aimPoint.y,
        };
        const power = getShotPowerFromPull(pull);

        aimingRef.current = false;
        aimPointRef.current = null;
        dirtyRef.current = true;

        if (power < MIN_SHOT_POWER) {
          setSnapshot((current) => ({ ...current, shotPower: null }));
          drawDynamicLayers(
            layers,
            ballsRef.current,
            null,
            null,
            impactsRef.current,
          );
          return;
        }

        pocketedThisTurnRef.current = [];
        scratchedThisTurnRef.current = false;
        applyCueImpulse(ballsRef.current, pull, power);
        billiardAudio.playCueStrike(power / MAX_SHOT_POWER);
        statusRef.current = "rolling";
        lastHudCommitRef.current = performance.now();

        setSnapshot((current) => ({
          ...current,
          isFoul: false,
          message: `Player ${currentPlayerRef.current} struck at ${Math.round(
            power,
          )}% power.`,
          shotPower: null,
          status: "rolling",
        }));
      };

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          cancelAim();
        }
      };

      app.canvas.addEventListener("pointerdown", handlePointerDown);
      app.canvas.addEventListener("pointermove", handlePointerMove);
      app.canvas.addEventListener("pointerup", handlePointerUp);
      app.canvas.addEventListener("pointercancel", handlePointerUp);
      window.addEventListener("keydown", handleKeyDown);

      app.ticker.add((ticker) => {
        const elapsed = Math.min(ticker.deltaMS, 80) / 1000;
        accumulator += elapsed;

        if (statusRef.current === "rolling") {
          let hadCollision = false;

          while (accumulator >= 1 / SIMULATION_HZ) {
            const collisions = stepSimulation(ballsRef.current, 0.992);
            if (collisions > 0) {
              hadCollision = true;
            }

            // Detect cue-ball scratch right before pocketSettledBalls repositions cue ball.
            const cueBall = getCueBall(ballsRef.current);
            if (
              cueBall &&
              !cueBall.pocketed &&
              pockets.some(
                (pocket) =>
                  Math.hypot(
                    cueBall.position.x - pocket.x,
                    cueBall.position.y - pocket.y,
                  ) < POCKET_RADIUS,
              )
            ) {
              scratchedThisTurnRef.current = true;
              billiardAudio.playPocketDrop(true);
            }

            const newlyPocketed = pocketSettledBalls(ballsRef.current);
            if (newlyPocketed.length > 0) {
              pocketedThisTurnRef.current.push(...newlyPocketed);
              billiardAudio.playPocketDrop(false);
            }

            accumulator -= 1 / SIMULATION_HZ;
          }

          if (hadCollision) {
            billiardAudio.playBallClack(0.65);
            const cue = getCueBall(ballsRef.current);
            if (cue && impactsRef.current.length < 8) {
              impactsRef.current.push({
                alpha: 0.65,
                radius: cue.radius * 1.1,
                x: cue.position.x,
                y: cue.position.y,
              });
            }
          }

          if (impactsRef.current.length > 0) {
            impactsRef.current = impactsRef.current
              .map((ripple) => ({
                ...ripple,
                alpha: ripple.alpha - elapsed * 2.4,
                radius: ripple.radius + elapsed * 36,
              }))
              .filter((ripple) => ripple.alpha > 0.02);
          }

          dirtyRef.current = true;

          const activeBalls = getActiveBallCount(ballsRef.current);
          if (activeBalls === 0) {
            settleTurn();
          } else {
            const now = performance.now();
            if (now - lastHudCommitRef.current >= 90) {
              lastHudCommitRef.current = now;
              const energy = Math.round(getSystemEnergy(ballsRef.current));
              setSnapshot((current) => ({
                ...current,
                activeBalls,
                energy,
                pocketed: getPocketedNumbers(ballsRef.current),
                remaining: computeRemainingByPlayer(
                  ballsRef.current,
                  groupsRef.current,
                ),
              }));
            }
          }
        } else {
          accumulator = 0;
        }

        if (dirtyRef.current) {
          drawDynamicLayers(
            layers,
            ballsRef.current,
            aimPointRef.current,
            null,
            impactsRef.current,
          );
          if (
            statusRef.current !== "rolling" &&
            impactsRef.current.length === 0
          ) {
            dirtyRef.current = false;
          }
        }
      });

      appRef.current = app;
      layersRef.current = layers;

      function settleTurn() {
        const pocketed = pocketedThisTurnRef.current;
        const currentPlayer = currentPlayerRef.current;
        const opponent: Player = currentPlayer === 1 ? 2 : 1;
        const scratched = scratchedThisTurnRef.current;
        const objectPockets = pocketed.filter((ball) => ball.group !== "cue");
        const blackBall = objectPockets.find((ball) => ball.group === "black");
        const previousGroup = groupsRef.current[currentPlayer];
        const remainingBeforeBlack =
          previousGroup === null
            ? 7
            : getObjectBalls(ballsRef.current).filter(
                (ball) => ball.group === previousGroup && !ball.pocketed,
              ).length;

        // 8-ball resolution: legal clear wins, early or scratch-8 loses to opponent.
        if (blackBall) {
          const legalEightBallWin =
            !scratched && previousGroup !== null && remainingBeforeBlack === 0;
          const winner: Player = legalEightBallWin ? currentPlayer : opponent;

          statusRef.current = "won";
          dirtyRef.current = true;
          billiardAudio.playWinChime();

          setSnapshot({
            activeBalls: 0,
            currentPlayer: winner,
            energy: 0,
            groups: { ...groupsRef.current },
            isFoul: !legalEightBallWin,
            message: legalEightBallWin
              ? `Player ${currentPlayer} cleared their group and sank the 8-ball.`
              : `Player ${currentPlayer} sank the 8-ball ${
                  scratched ? "on a scratch" : "early"
                }. Player ${opponent} takes the rack.`,
            pocketed: getPocketedNumbers(ballsRef.current),
            remaining: computeRemainingByPlayer(
              ballsRef.current,
              groupsRef.current,
            ),
            shotPower: null,
            status: "won",
            winner,
          });
          return;
        }

        let message = objectPockets.length
          ? `Player ${currentPlayer} pocketed ${objectPockets
              .map((ball) => `#${ball.number}`)
              .join(", ")}.`
          : `No ball pocketed. Turn passes to Player ${opponent}.`;

        if (!scratched && !groupsRef.current[1] && !groupsRef.current[2]) {
          const claimed = objectPockets.find(
            (ball) => ball.group === "solid" || ball.group === "stripe",
          )?.group;

          if (claimed === "solid" || claimed === "stripe") {
            groupsRef.current[currentPlayer] = claimed;
            groupsRef.current[opponent] =
              claimed === "solid" ? "stripe" : "solid";
            message = `Player ${currentPlayer} claimed ${claimed}s.`;
          }
        }

        const playerGroup = groupsRef.current[currentPlayer];
        const madeOwnBall =
          !scratched &&
          playerGroup !== null &&
          objectPockets.some((ball) => ball.group === playerGroup);

        if (scratched) {
          currentPlayerRef.current = opponent;
          message = `Scratch — cue ball spotted. Player ${opponent} to shoot.`;
        } else if (!madeOwnBall) {
          currentPlayerRef.current = opponent;
        }

        pocketedThisTurnRef.current = [];
        scratchedThisTurnRef.current = false;
        statusRef.current = "aiming";
        dirtyRef.current = true;

        setSnapshot({
          activeBalls: 0,
          currentPlayer: currentPlayerRef.current,
          energy: 0,
          groups: { ...groupsRef.current },
          isFoul: scratched,
          message,
          pocketed: getPocketedNumbers(ballsRef.current),
          remaining: computeRemainingByPlayer(
            ballsRef.current,
            groupsRef.current,
          ),
          shotPower: null,
          status: "aiming",
          winner: null,
        });
      }

      removeListeners = () => {
        app.canvas.removeEventListener("pointerdown", handlePointerDown);
        app.canvas.removeEventListener("pointermove", handlePointerMove);
        app.canvas.removeEventListener("pointerup", handlePointerUp);
        app.canvas.removeEventListener("pointercancel", handlePointerUp);
        window.removeEventListener("keydown", handleKeyDown);
      };
    }

    mountPixi();

    return () => {
      isMounted = false;
      resizeObserver?.disconnect();
      removeListeners?.();
      appRef.current?.destroy(true);
      appRef.current = null;
      layersRef.current = null;
      hostElement.textContent = "";
    };
  }, [syncAimPower]);

  const handleToggleAudio = () => {
    billiardAudio.unlock();
    const nextMuted = billiardAudio.toggleMute();
    setMuted(nextMuted);
    if (!nextMuted) {
      billiardAudio.playCueStrike(0.5);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18.5rem] lg:items-start">
      {/* Baize Table Surface */}
      <div className="rounded-xl bg-table-frame p-2.5 shadow-[0_18px_46px_-22px_oklch(0.19_0.015_248_/_0.45)] ring-1 ring-black/25 sm:p-3.5">
        <div
          ref={hostRef}
          aria-label="Playable Cueball PixiJS 8-ball game table"
          className="aspect-[3/2] w-full overflow-hidden rounded-lg bg-[var(--game-table-shadow)]"
          role="img"
        />
      </div>

      {/* Tactile Match Scorecard & Shot HUD */}
      <aside className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_10px_28px_-18px_rgba(15,20,25,0.16)]">
        {/* Player Matchup Header */}
        <div className="grid grid-cols-2 divide-x divide-border border-border border-b">
          {([1, 2] as const).map((player) => {
            const isCurrent = snapshot.currentPlayer === player;
            const isWinner = snapshot.winner === player;
            const group = snapshot.groups[player];
            const remaining = snapshot.remaining[player];

            return (
              <div
                key={player}
                className={`relative px-4 py-3.5 transition-colors ${
                  isCurrent && snapshot.status !== "won"
                    ? "bg-muted/60"
                    : isWinner
                      ? "bg-primary/8"
                      : "bg-card"
                }`}
              >
                {isCurrent && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-0.5 bg-primary"
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[11px] uppercase tracking-wider text-foreground">
                    Player {player}
                  </span>
                  {isWinner ? (
                    <Trophy
                      className="size-3.5 text-primary"
                      aria-label="Winner"
                    />
                  ) : isCurrent ? (
                    <span
                      className="size-2 rounded-full bg-primary"
                      title="Active turn"
                    />
                  ) : null}
                </div>
                <p className="mt-1 font-medium text-xs text-foreground capitalize">
                  {group ? `${group}s` : "Open table"}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                  {remaining === null
                    ? "Any object ball"
                    : remaining === 0
                      ? "Shoot 8-ball"
                      : `${remaining} left`}
                </p>
              </div>
            );
          })}
        </div>

        {/* Turn Status Message + Power Readout */}
        <div className="space-y-4 px-4 py-4">
          <div
            className={`rounded-lg border px-3 py-2.5 text-xs leading-5 ${
              snapshot.status === "won"
                ? "border-primary/30 bg-primary/8 text-foreground"
                : snapshot.isFoul
                  ? "border-destructive/35 bg-destructive/8 text-foreground"
                  : "border-border bg-muted/45 text-foreground/90"
            }`}
          >
            {snapshot.message}
          </div>

          <PowerMeter shotPower={snapshot.shotPower} status={snapshot.status} />
        </div>

        {/* Pocketed Balls Rack */}
        <div className="border-border border-t px-4 py-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-muted-foreground">
              Pocketed balls
            </span>
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {snapshot.pocketed.length}/15
            </span>
          </div>

          <div className="mt-2.5 flex min-h-7 flex-wrap gap-1.5">
            {snapshot.pocketed.length ? (
              snapshot.pocketed.map((num) => (
                <BallBadge key={num} number={num} />
              ))
            ) : (
              <span className="font-mono text-xs text-muted-foreground">
                No balls pocketed yet
              </span>
            )}
          </div>
        </div>

        {/* Actions Footer */}
        <div className="flex items-center gap-2 border-border border-t px-4 py-3.5">
          <button
            className={`interactive-press inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg font-medium text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 ${
              snapshot.status === "won"
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "bg-foreground text-background hover:opacity-90"
            }`}
            onClick={resetGame}
            type="button"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>
              {snapshot.status === "won" ? "Play new rack" : "New rack"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleAudio}
            aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            aria-pressed={!muted}
            title={muted ? "Enable sound" : "Mute sound"}
            className="interactive-press inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            {muted ? (
              <VolumeX className="size-4" aria-hidden="true" />
            ) : (
              <Volume2 className="size-4 text-foreground" aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>
    </div>
  );
}

function BallBadge({ number }: { number: number }) {
  const color = BALL_SWATCHES[number] ?? "#101418";
  const isStripe = number >= 9 && number <= 15;
  const isLightSolid = number === 1;

  if (isStripe) {
    return (
      <span
        title={`Ball ${number} stripe`}
        className="relative inline-flex size-6 items-center justify-center overflow-hidden rounded-full border border-border bg-card font-mono font-bold text-[10px] text-foreground shadow-2xs"
      >
        <span
          aria-hidden="true"
          className="absolute inset-x-0 h-3"
          style={{ backgroundColor: color }}
        />
        <span className="relative z-10 grid size-3.5 place-items-center rounded-full bg-card text-[9px] leading-none">
          {number}
        </span>
      </span>
    );
  }

  return (
    <span
      title={`Ball ${number}`}
      className="inline-flex size-6 items-center justify-center rounded-full font-mono font-bold text-[10px] shadow-2xs"
      style={{
        backgroundColor: color,
        color: isLightSolid ? "#0f1419" : "#ffffff",
      }}
    >
      {number}
    </span>
  );
}

function PowerMeter({
  shotPower,
  status,
}: {
  shotPower: number | null;
  status: GameStatus;
}) {
  const isAiming = status === "aiming";
  const power = shotPower ?? 0;
  const isReady = power >= MIN_SHOT_POWER;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium text-xs text-muted-foreground">
          Shot power
        </span>
        <span
          className={`font-mono font-semibold text-xs tabular-nums ${
            isAiming && isReady ? "text-foreground" : "text-muted-foreground"
          }`}
        >
          {isAiming && shotPower !== null ? `${power}%` : "—"}
        </span>
      </div>
      <meter
        aria-label="Shot power"
        className="power-meter mt-2 block h-2 w-full overflow-hidden rounded-full"
        max={MAX_SHOT_POWER}
        min={0}
        value={isAiming ? power : 0}
      />
      <p className="mt-1.5 text-[11px] text-muted-foreground">
        {status === "rolling"
          ? "Balls in motion…"
          : status === "won"
            ? "Rack complete"
            : shotPower === null
              ? "Click & drag back from cue ball"
              : isReady
                ? "Release to shoot · Esc cancels"
                : "Pull back further to strike"}
      </p>
    </div>
  );
}

function drawDynamicLayers(
  layers: PixiLayers | null,
  balls: Ball[],
  aimPoint: Vector | null,
  shotPower: number | null,
  impacts: ImpactRipple[],
) {
  if (!layers) return;

  drawImpacts(layers.impacts, impacts);
  drawBalls(layers.balls, layers.ballLabels, balls);
  drawAim(layers, balls, aimPoint, shotPower);
}

function drawImpacts(graphics: Graphics, impacts: ImpactRipple[]) {
  graphics.clear();
  for (const ripple of impacts) {
    graphics
      .circle(ripple.x, ripple.y, ripple.radius)
      .stroke({ alpha: ripple.alpha, color: 0xebd08c, width: 1.5 });
  }
}

function drawTable(graphics: Graphics, colors: GameColors) {
  const { height, rail, width } = table;
  const playWidth = width - rail * 2;
  const playHeight = height - rail * 2;

  graphics.clear();

  // Outer smoked walnut rail + warm bevel.
  graphics.roundRect(0, 0, width, height, 20).fill(colors.railDark);
  graphics
    .roundRect(10, 10, width - 20, height - 20, 16)
    .fill({ alpha: 0.45, color: colors.railLight });
  graphics.roundRect(16, 16, width - 32, height - 32, 14).fill(colors.railDark);

  // Cushion inner trim & baize cloth.
  graphics
    .roundRect(rail - 5, rail - 5, playWidth + 10, playHeight + 10, 11)
    .fill(colors.cushion);
  graphics
    .roundRect(rail, rail, playWidth, playHeight, 8)
    .fill(colors.felt)
    .stroke({ alpha: 0.35, color: 0x062419, width: 2 });

  // Head string & foot spot baize markings.
  graphics
    .moveTo(154, rail + 4)
    .lineTo(154, height - rail - 4)
    .stroke({ alpha: 0.14, color: 0xffffff, width: 1 });
  graphics
    .circle(154, height * 0.5, 2.5)
    .fill({ alpha: 0.28, color: 0xffffff });
  graphics
    .circle(452, height * 0.5, 2.5)
    .fill({ alpha: 0.24, color: 0xffffff });

  // Brass diamond sights along rails.
  for (let i = 1; i <= 7; i += 1) {
    if (i === 4) continue;
    const x = rail + (playWidth * i) / 8;
    drawDiamond(graphics, x, rail * 0.46, colors.guide);
    drawDiamond(graphics, x, height - rail * 0.46, colors.guide);
  }
  for (let i = 1; i <= 3; i += 1) {
    const y = rail + (playHeight * i) / 4;
    drawDiamond(graphics, rail * 0.46, y, colors.guide);
    drawDiamond(graphics, width - rail * 0.46, y, colors.guide);
  }

  // Six leather pockets.
  for (const pocket of pockets) {
    graphics
      .circle(pocket.x + 1.5, pocket.y + 2, POCKET_RADIUS + 8)
      .fill({ alpha: 0.35, color: 0x000000 });
    graphics
      .circle(pocket.x, pocket.y, POCKET_RADIUS + 5)
      .fill(colors.pocketRim);
    graphics.circle(pocket.x, pocket.y, POCKET_RADIUS).fill(colors.pocket);
    graphics
      .circle(pocket.x - 3, pocket.y - 4, POCKET_RADIUS * 0.28)
      .fill({ alpha: 0.12, color: 0xffffff });
  }
}

function drawDiamond(graphics: Graphics, x: number, y: number, color: number) {
  graphics
    .poly([x, y - 3, x + 2.5, y, x, y + 3, x - 2.5, y])
    .fill({ alpha: 0.78, color });
}

function drawAim(
  layers: PixiLayers,
  balls: Ball[],
  aimPoint: Vector | null,
  shotPower: number | null,
) {
  const { aim: graphics, colors, powerLabel } = layers;
  const cueBall = getCueBall(balls);

  graphics.clear();

  if (!cueBall || cueBall.pocketed || !aimPoint) {
    powerLabel.visible = false;
    return;
  }

  const pull = {
    x: cueBall.position.x - aimPoint.x,
    y: cueBall.position.y - aimPoint.y,
  };
  const pullLength = Math.hypot(pull.x, pull.y);

  if (pullLength < 4) {
    powerLabel.visible = false;
    return;
  }

  const power = shotPower ?? getShotPowerFromPull(pull);
  const powerRatio = Math.min(power / MAX_SHOT_POWER, 1);
  const powerColor = getPowerColor(powerRatio);
  const nx = pull.x / pullLength;
  const ny = pull.y / pullLength;
  const cuePullBack = Math.min(84, pullLength * 0.68);
  const trajectory = computeCueTrajectory(cueBall, pull, balls);

  // Subtle pull radius guide.
  graphics
    .circle(cueBall.position.x, cueBall.position.y, MAX_PULL_LENGTH)
    .stroke({ alpha: 0.16, color: colors.guide, width: 1 });

  // Draw pull vector tether.
  graphics
    .moveTo(aimPoint.x, aimPoint.y)
    .lineTo(cueBall.position.x, cueBall.position.y)
    .stroke({
      alpha: 0.3 + powerRatio * 0.4,
      color: powerColor,
      width: 1.5 + powerRatio * 2.5,
    });

  // Compact power pill above cue ball using pooled powerLabel.
  const meterWidth = 64;
  const meterHeight = 6;
  const meterX = cueBall.position.x - meterWidth / 2;
  const meterY = cueBall.position.y - cueBall.radius - 24;

  graphics
    .roundRect(meterX, meterY, meterWidth, meterHeight, 3)
    .fill({ alpha: 0.45, color: 0x0a0d10 });
  graphics
    .roundRect(meterX, meterY, meterWidth * powerRatio, meterHeight, 3)
    .fill({ alpha: 0.95, color: powerColor });

  powerLabel.text = `${Math.round(power)}%`;
  powerLabel.position.set(cueBall.position.x, meterY - 10);
  powerLabel.visible = true;

  // Target object ball projected deflection.
  if (trajectory.objectBallPath && trajectory.hitBall) {
    const objectColor = toPixiColor(trajectory.hitBall.color);

    for (
      let index = 0;
      index < trajectory.objectBallPath.points.length - 1;
      index += 1
    ) {
      const from = trajectory.objectBallPath.points[index];
      const to = trajectory.objectBallPath.points[index + 1];
      const fade = Math.max(0.26, 0.78 - index * 0.1);

      graphics
        .moveTo(from.x, from.y)
        .lineTo(to.x, to.y)
        .stroke({
          alpha: fade,
          color: objectColor,
          width: index === 0 ? 2.5 : 2,
        });
    }

    for (const bounce of trajectory.objectBallPath.bouncePoints) {
      graphics
        .circle(bounce.x, bounce.y, 3.5)
        .fill({ alpha: 0.8, color: objectColor })
        .stroke({ alpha: 0.45, color: 0xffffff, width: 1 });
    }

    graphics
      .circle(
        trajectory.hitBall.position.x,
        trajectory.hitBall.position.y,
        trajectory.hitBall.radius + 3,
      )
      .stroke({ alpha: 0.65, color: objectColor, width: 1.5 });
  }

  // Cue ball trajectory lines & rail bounces.
  for (let index = 0; index < trajectory.points.length - 1; index += 1) {
    const from = trajectory.points[index];
    const to = trajectory.points[index + 1];
    const fade = Math.max(0.2, 0.72 - index * 0.09);

    graphics
      .moveTo(from.x, from.y)
      .lineTo(to.x, to.y)
      .stroke({
        alpha: fade,
        color: colors.guide,
        width: index === 0 ? 2.5 : 2,
      });
  }

  for (const bounce of trajectory.bouncePoints) {
    graphics
      .circle(bounce.x, bounce.y, 4)
      .fill({ alpha: 0.85, color: colors.guide })
      .stroke({ alpha: 0.45, color: 0xffffff, width: 1 });
  }

  // Ghost cue ball contact outline.
  if (trajectory.ballContact) {
    const contact = trajectory.ballContact;
    graphics
      .circle(contact.x, contact.y, cueBall.radius)
      .stroke({ alpha: 0.6, color: colors.guide, width: 1.5 });
    graphics
      .circle(contact.x, contact.y, 3)
      .fill({ alpha: 0.95, color: colors.guide });
  }

  // Two-piece tapered cue stick: chalk tip -> ferrule -> maple shaft -> walnut butt.
  const tipDist = 17 + cuePullBack * 0.25;
  const ferruleDist = tipDist + 5;
  const shaftEndDist = tipDist + 88;
  const buttEndDist = tipDist + 148;

  const tipX = cueBall.position.x - nx * tipDist;
  const tipY = cueBall.position.y - ny * tipDist;
  const ferruleX = cueBall.position.x - nx * ferruleDist;
  const ferruleY = cueBall.position.y - ny * ferruleDist;
  const shaftEndX = cueBall.position.x - nx * shaftEndDist;
  const shaftEndY = cueBall.position.y - ny * shaftEndDist;
  const buttEndX = cueBall.position.x - nx * buttEndDist;
  const buttEndY = cueBall.position.y - ny * buttEndDist;

  graphics
    .moveTo(buttEndX, buttEndY)
    .lineTo(shaftEndX, shaftEndY)
    .stroke({ cap: "round", color: 0x3b2113, width: 7.5 });
  graphics
    .moveTo(shaftEndX, shaftEndY)
    .lineTo(ferruleX, ferruleY)
    .stroke({ cap: "round", color: 0xe6cfa8, width: 5 });
  graphics
    .moveTo(ferruleX, ferruleY)
    .lineTo(tipX, tipY)
    .stroke({ cap: "butt", color: 0xf4f4f0, width: 4.5 });
  graphics.circle(tipX, tipY, 2.2).fill(0x2c5ef5);

  graphics
    .circle(aimPoint.x, aimPoint.y, 6)
    .fill({ alpha: 0.72, color: colors.guide });
}

function drawBalls(
  graphics: Graphics,
  ballLabels: Map<number, PixiText>,
  balls: Ball[],
) {
  graphics.clear();

  for (const ball of balls) {
    const label = ball.number ? ballLabels.get(ball.number) : undefined;
    if (ball.pocketed) {
      if (label) label.visible = false;
      continue;
    }

    // Grounded baize shadow.
    graphics
      .ellipse(
        ball.position.x + 2.2,
        ball.position.y + 3.2,
        ball.radius * 0.98,
        ball.radius * 0.88,
      )
      .fill({ alpha: 0.34, color: 0x050e0a });

    drawBallShape(graphics, ball);

    if (label) {
      label.visible = true;
      label.position.set(ball.position.x, ball.position.y + 0.5);
    }
  }
}

function drawBallShape(graphics: Graphics, ball: Ball) {
  const { x, y } = ball.position;
  const color = toPixiColor(ball.color);

  if (ball.group === "stripe") {
    // Ivory sphere with chord-fitted horizontal stripe band.
    graphics.circle(x, y, ball.radius).fill(0xf8fafc);
    const bandHalfHeight = ball.radius * 0.44;
    const bandHalfWidth = Math.sqrt(
      Math.max(0, ball.radius * ball.radius - bandHalfHeight * bandHalfHeight),
    );
    graphics
      .roundRect(
        x - bandHalfWidth,
        y - bandHalfHeight,
        bandHalfWidth * 2,
        bandHalfHeight * 2,
        3,
      )
      .fill(color);
  } else {
    graphics.circle(x, y, ball.radius).fill(color);
  }

  // Soft sphere depth rim & top-left specular highlight.
  graphics.circle(x, y, ball.radius).stroke({
    alpha: ball.group === "cue" ? 0.25 : 0.22,
    color: 0x0a0e12,
    width: 0.9,
  });

  graphics
    .circle(x - ball.radius * 0.3, y - ball.radius * 0.34, ball.radius * 0.24)
    .fill({ alpha: ball.group === "cue" ? 0.85 : 0.48, color: 0xffffff });

  if (ball.number) {
    graphics.circle(x, y, ball.radius * 0.45).fill(0xf8fafc);
  }
}

function toPixiColor(color: string) {
  return Number.parseInt(color.replace("#", ""), 16);
}

function getPowerColor(ratio: number) {
  if (ratio < 0.45) {
    return 0x3ecf8e;
  }

  if (ratio < 0.75) {
    return 0xf5c542;
  }

  return 0xf06449;
}

function getGameColors(): GameColors {
  const styles = getComputedStyle(document.documentElement);

  return {
    cushion: cssColorToPixi(styles.getPropertyValue("--game-cushion")),
    felt: cssColorToPixi(styles.getPropertyValue("--game-felt")),
    guide: cssColorToPixi(styles.getPropertyValue("--game-guide")),
    pocket: cssColorToPixi(styles.getPropertyValue("--game-pocket")),
    pocketRim: cssColorToPixi(styles.getPropertyValue("--game-pocket-rim")),
    railDark: cssColorToPixi(styles.getPropertyValue("--game-rail-dark")),
    railLight: cssColorToPixi(styles.getPropertyValue("--game-rail-light")),
  };
}

function cssColorToPixi(value: string): number {
  const trimmed = value.trim();

  if (trimmed.startsWith("#")) {
    return Number.parseInt(trimmed.slice(1), 16);
  }

  const oklchMatch = trimmed.match(
    /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?(?:\s*\/\s*[\d.%]+)?\s*\)$/i,
  );
  if (oklchMatch) {
    const rawL = Number.parseFloat(oklchMatch[1]);
    const lightness = oklchMatch[2] === "%" ? rawL / 100 : rawL;
    const chroma = Number.parseFloat(oklchMatch[3]);
    const hueRad = (Number.parseFloat(oklchMatch[4]) * Math.PI) / 180;
    const a = chroma * Math.cos(hueRad);
    const b = chroma * Math.sin(hueRad);

    const l_ = lightness + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = lightness - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = lightness - 0.0894841775 * a - 1.291485548 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const rLin = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

    const toByte = (c: number) => {
      const clamped = Math.min(Math.max(c, 0), 1);
      const gamma =
        clamped <= 0.0031308
          ? 12.92 * clamped
          : 1.055 * clamped ** (1 / 2.4) - 0.055;
      return Math.round(Math.min(Math.max(gamma, 0), 1) * 255);
    };

    return (toByte(rLin) << 16) | (toByte(gLin) << 8) | toByte(bLin);
  }

  const rgbMatch = trimmed.match(
    /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i,
  );
  if (rgbMatch) {
    const r = Math.round(Number.parseFloat(rgbMatch[1])) & 255;
    const g = Math.round(Number.parseFloat(rgbMatch[2])) & 255;
    const b = Math.round(Number.parseFloat(rgbMatch[3])) & 255;
    return (r << 16) | (g << 8) | b;
  }

  return 0x155c45;
}
