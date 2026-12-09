import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { SimulationDemo } from "@/components/simulation-demo";
import { GithubLight } from "@/components/ui/svgs/githubLight";

const specs = [
  { label: "Time step", value: "120 Hz fixed (8.33 ms)" },
  { label: "Solver", value: "Impulse-resolved elastic" },
  { label: "Rail response", value: "0.84 restitution · Tunable drag" },
];

export default function Home() {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto flex min-h-dvh w-full max-w-[1260px] flex-col px-5 py-4 sm:px-8 lg:px-10">
        {/* Minimal Utility Header */}
        <header className="flex items-center justify-between border-border border-b pb-4">
          <div className="flex items-center gap-3">
            <div className="grid size-8 place-items-center rounded-lg border border-border bg-card">
              <svg
                viewBox="0 0 24 24"
                className="size-4 text-foreground"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="8.5"
                  stroke="currentColor"
                  strokeWidth="1.75"
                />
                <circle cx="9.5" cy="9.5" r="2.2" fill="currentColor" />
              </svg>
            </div>
            <div className="flex items-baseline gap-2.5">
              <span className="font-semibold text-sm tracking-tight">
                Cueball
              </span>
              <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
                Deterministic Pool Engine
              </span>
            </div>
          </div>

          <a
            href="https://github.com/thesushilsharma/cueball"
            target="_blank"
            rel="noreferrer"
            className="interactive-press inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-card px-3 font-medium text-xs text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
            aria-label="View Cueball repository on GitHub"
          >
            <GithubLight className="size-3.5" aria-hidden="true" />
            <span>Source</span>
          </a>
        </header>

        {/* Main Editorial Split Stage */}
        <main className="grid flex-1 items-center gap-8 py-8 lg:grid-cols-[minmax(0,390px)_minmax(0,1fr)] lg:gap-12 lg:py-10">
          <div className="flex flex-col">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              Fixed-Timestep Billiards Lab
            </p>

            <h1 className="mt-3 font-heading text-4xl leading-[1.06] tracking-[-0.02em] text-foreground sm:text-[2.85rem]">
              Deterministic pool physics on crisp baize.
            </h1>

            <p className="mt-4 max-w-[38ch] text-[0.95rem] leading-[1.6] text-muted-foreground">
              Simulation runs decoupled from frame rate inside a 120 Hz impulse
              loop, paired with a hardware-accelerated PixiJS 8-ball table.
            </p>

            {/* Single Cobalt Primary Action + Quiet Secondary Telemetry */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/game"
                className="interactive-press inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 font-semibold text-sm text-primary-foreground shadow-[0_6px_18px_-6px_rgba(44,94,245,0.55)] transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
              >
                <span>Play 8-Ball</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>

              <span className="inline-flex h-11 items-center rounded-lg border border-border bg-card px-3.5 font-mono text-xs text-muted-foreground">
                2-Player Pass &amp; Play
              </span>
            </div>

            {/* Quiet Hairline Spec Ledger — Refactoring UI restraint */}
            <dl className="mt-9 divide-y divide-border border-y border-border">
              {specs.map((spec) => (
                <div
                  key={spec.label}
                  className="flex items-baseline justify-between gap-4 py-2.5 text-xs"
                >
                  <dt className="text-muted-foreground">{spec.label}</dt>
                  <dd className="font-mono font-medium text-foreground tabular-nums">
                    {spec.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div id="simulation" className="min-w-0">
            <SimulationDemo />
          </div>
        </main>

        {/* Minimal Footer Colophon */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-border border-t pt-4 pb-2 text-xs text-muted-foreground">
          <span>Decoupled simulation core and PixiJS v8 renderer.</span>
          <span className="font-mono">Next.js 16 · PixiJS · TypeScript</span>
        </footer>
      </div>
    </div>
  );
}
