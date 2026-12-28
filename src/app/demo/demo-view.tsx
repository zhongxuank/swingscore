"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AccessStoreContext } from "@/components/use-access";
import { createDemoAccess, demoTokens, type DemoAccess, type DemoStep } from "@/data/demo-access";
import { LinkView } from "../l/[token]/link-view";

const STEPS: Array<{ step: DemoStep; title: string; hint: string }> = [
  {
    step: "judge",
    title: "Judge a heat",
    hint: "You judge the 8 leaders. Double-tap along a dancer's bar to score them out of 100 (further right is higher). Your top 5 get a Yes. Score all 8 across both heats, then tap Done."
  },
  {
    step: "chief",
    title: "Chief judge",
    hint: "Mira, Theo and Ines have already scored. Their marks and yours add up to one ranking per role. Pick how many go through, then tap Decide cut."
  },
  {
    step: "final",
    title: "Final",
    hint: "The dancers who went through are paired into couples by the draw. Double-tap to score each couple (no two the same) and tap Done to see the Relative Placement result."
  }
];

/** Wraps the pretend store so the step guide redraws after every change. */
function watched(store: DemoAccess, onChange: (call: string) => void): DemoAccess {
  return new Proxy(store, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (typeof value !== "function" || key === "progress" || key === "load" || key === "loadReview" || key === "loadRoundScores") return value;
      return async (...args: unknown[]) => {
        const result = await value.apply(target, args);
        onChange(String(key));
        return result;
      };
    }
  });
}

export function DemoView() {
  const [visit, setVisit] = useState(0);
  const [step, setStep] = useState<DemoStep>("judge");
  const [, setTick] = useState(0);
  // Bumped after the final is submitted, so the sheet reloads and opens straight on the result.
  const [mount, setMount] = useState(0);
  const { store, tokens } = useMemo(() => {
    void visit;
    return { store: watched(createDemoAccess(), (call) => {
        setTick((t) => t + 1);
        if (call === "submitFinalSheet") setMount((m) => m + 1);
      }), tokens: demoTokens() };
  }, [visit]);

  const progress = store.progress();
  const done: Record<DemoStep, boolean> = { judge: progress.judged, chief: progress.cutDecided, final: progress.finalJudged };
  const index = STEPS.findIndex((s) => s.step === step);
  const current = STEPS[index];
  const next = STEPS[index + 1];

  return (
    <div className="min-h-screen bg-white">
      <div className="border-b border-gray-200 bg-gray-50">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2">
          <Link href="/" className="font-semibold">
            Swingscore
          </Link>
          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-xs font-medium text-blue-900">Demo</span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => {
              setVisit((v) => v + 1);
              setStep("judge");
            }}
            className="h-8 rounded border border-gray-300 bg-white px-2.5 text-sm"
          >
            Start over
          </button>
        </div>
        <nav aria-label="Demo steps" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 pb-2">
          {STEPS.map((s, i) => (
            <button
              key={s.step}
              type="button"
              aria-current={s.step === step ? "step" : undefined}
              onClick={() => setStep(s.step)}
              className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium ${s.step === step ? "bg-gray-900 text-white" : "border border-gray-300 bg-white text-gray-800"}`}
            >
              <span aria-hidden>{done[s.step] ? "✓" : `${i + 1}.`}</span>
              {s.title}
            </button>
          ))}
        </nav>
        <div className="mx-auto max-w-6xl px-4 pb-3 text-sm text-gray-800">
          <p>{current.hint}</p>
          <p className="mt-1 text-xs text-gray-500">Made-up dancers. Runs in your browser; nothing is saved.</p>
          {done[step] && next ? (
            <button type="button" onClick={() => setStep(next.step)} className="mt-2 h-9 rounded bg-blue-700 px-3 text-sm font-medium text-white">
              Next: {next.title} →
            </button>
          ) : null}
          {done[step] && !next ? (
            <p className="mt-2 text-sm text-gray-600">
              That&apos;s the whole contest.{" "}
              <a href="https://github.com/zhongxuank/swingscore" className="text-blue-700 underline">
                See the code
              </a>{" "}
              or tap Start over.
            </p>
          ) : null}
        </div>
      </div>
      <AccessStoreContext.Provider value={store}>
        <LinkView key={`${visit}-${step}-${mount}`} token={tokens[step]} initialTab={step === "chief" ? "results" : "score"} />
      </AccessStoreContext.Provider>
    </div>
  );
}
