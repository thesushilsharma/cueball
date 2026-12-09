"use client";

import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";

type GameRulesDrawerProps = {
  rules: readonly string[];
};

export function GameRulesDrawer({ rules }: GameRulesDrawerProps) {
  return (
    <Drawer direction="right">
      <DrawerTrigger asChild>
        <Button
          className="interactive-press h-8 gap-1.5 rounded-lg border-border bg-card px-3 font-medium text-xs normal-case tracking-normal hover:bg-muted"
          size="sm"
          variant="outline"
        >
          <BookOpen
            className="size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          Rules
        </Button>
      </DrawerTrigger>
      <DrawerContent className="h-full max-h-dvh border-border bg-card">
        <DrawerHeader className="border-border border-b px-5 py-4">
          <DrawerTitle className="font-heading text-xl font-semibold">
            8-Ball Rules
          </DrawerTitle>
          <DrawerDescription className="text-xs text-muted-foreground">
            Pass-and-play match rules for the 120 Hz table.
          </DrawerDescription>
        </DrawerHeader>

        <ol className="flex-1 divide-y divide-border overflow-y-auto px-5 py-2 text-sm leading-6">
          {rules.map((rule, index) => (
            <li className="flex gap-3.5 py-4" key={rule}>
              <span className="mt-0.5 font-mono font-semibold text-primary text-xs tabular-nums">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="text-foreground/85">{rule}</span>
            </li>
          ))}
        </ol>

        <DrawerFooter className="border-border border-t px-5 py-4">
          <DrawerClose asChild>
            <Button
              className="interactive-press w-full rounded-lg border-border font-medium text-xs normal-case tracking-normal"
              variant="outline"
            >
              Close reference
            </Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
