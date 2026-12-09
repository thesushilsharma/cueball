import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { GameRulesDrawer } from "@/components/game-rules-drawer";
import { GameTable } from "@/components/game-table";

const rules = [
  "Drag back from the cue ball to aim and set shot power; press Esc or release gently to cancel.",
  "Pocket an object ball cleanly to claim solids (1–7) or stripes (9–15).",
  "Sinking a ball from your claimed group keeps your turn active; scratching passes the turn and spots the cue ball.",
  "Clear all seven balls in your group before pocketing the black 8-ball without scratching to win.",
] as const;

export default function GamePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="shrink-0 border-border border-b bg-card/85 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-[1260px] items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="interactive-press inline-flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 font-medium text-xs text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
            >
              <ArrowLeft
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Engine Lab</span>
            </Link>

            <div
              className="hidden h-4 w-px bg-border sm:block"
              aria-hidden="true"
            />

            <div className="hidden items-baseline gap-2 sm:flex">
              <h1 className="font-heading font-semibold text-base tracking-tight">
                8-Ball Table
              </h1>
              <span className="font-mono text-[11px] text-muted-foreground">
                120 Hz · PixiJS
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden font-mono text-[11px] text-muted-foreground md:inline">
              Drag cue ball to shoot · Esc to cancel
            </span>
            <GameRulesDrawer rules={rules} />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1260px] flex-1 flex-col px-4 py-5 sm:px-8 sm:py-6">
        <section className="min-w-0 flex-1" id="table">
          <GameTable />
        </section>
      </main>
    </div>
  );
}
