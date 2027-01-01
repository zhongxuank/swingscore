"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STAGE_LABELS } from "@/core/round-rules";
import { useAccessStore } from "@/components/use-access";
import type { AccessView, JudgeReview } from "@/data/access";
import { ChiefTools } from "./chief-tools";
import { EmceeView } from "./emcee-view";
import { FinalSheet } from "./final-sheet";
import { JudgeSheet } from "./judge-sheet";
import { ReviewView } from "./review-view";
import { ChiefTabs, type ChiefTab } from "./sheet-controls";

type State = { kind: "loading" } | { kind: "bad" } | { kind: "error"; message: string } | { kind: "ready"; view: AccessView; offline?: boolean };

/** The last sheet this phone loaded for a link, so a reload with no signal still opens the sheet. */
function viewCache(token: string) {
  const key = `swingscore-view-${token.slice(0, 16)}`;
  return {
    read(): AccessView | null {
      try {
        const raw = window.localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as AccessView) : null;
      } catch {
        return null;
      }
    },
    write(view: AccessView) {
      try {
        window.localStorage.setItem(key, JSON.stringify(view));
      } catch {
        // No storage: a reload without signal shows the error instead.
      }
    }
  };
}

export function LinkView({ token, initialTab = "score" }: { token: string; initialTab?: ChiefTab }) {
  const access = useAccessStore();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [tab, setTab] = useState<ChiefTab>(initialTab);
  const [review, setReview] = useState<JudgeReview | null>(null);
  const firstLoad = useRef(true);

  const load = useCallback(async () => {
    try {
      const view = await access.load(token);
      if (view) viewCache(token).write(view);
      setState(view ? { kind: "ready", view } : { kind: "bad" });
      // Once the result is decided, a judge link opens on the review. Before that (or if it fails) nothing changes.
      if (view?.kind === "judge") {
        const loaded = await access.loadReview(token).catch(() => null);
        if (loaded && firstLoad.current) setTab("review");
        setReview(loaded);
      }
      firstLoad.current = false;
    } catch (error) {
      const cached = viewCache(token).read();
      if (cached) {
        // Keep the sheet on screen; scores entered now wait on the phone until the connection is back.
        setState((current) => (current.kind === "ready" ? { ...current, offline: true } : { kind: "ready", view: cached, offline: true }));
      } else {
        setState({ kind: "error", message: error instanceof Error ? error.message : "Could not load this link." });
      }
    }
  }, [access, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // While showing a saved copy, keep trying to load the real sheet.
  const offline = state.kind === "ready" && state.offline === true;
  useEffect(() => {
    if (!offline) return;
    const retry = () => void load();
    const timer = window.setInterval(retry, 15000);
    window.addEventListener("online", retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [offline, load]);

  if (state.kind === "loading") return <p className="p-6 text-sm text-gray-500">Loading…</p>;
  if (state.kind === "bad") {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-xl font-semibold">This link doesn&apos;t work</h1>
        <p className="mt-2 text-sm text-gray-600">It may have been replaced or typed wrongly. Ask the organiser for a new link.</p>
      </main>
    );
  }
  if (state.kind === "error") {
    return (
      <main className="mx-auto max-w-md p-6">
        <p role="alert" className="text-sm text-red-700">
          Could not load this link: {state.message}
        </p>
        <button type="button" onClick={() => void load()} className="mt-3 rounded border border-gray-300 px-3 py-1.5 text-sm">
          Try again
        </button>
      </main>
    );
  }

  const { view } = state;
  const chiefTabs: ChiefTab[] = review ? ["score", "results", "review"] : ["score", "results"];
  const resultsButton = (
    <button type="button" onClick={() => setTab("review")} className="h-8 shrink-0 rounded bg-blue-700 px-2.5 text-sm font-medium text-white">
      Results
    </button>
  );
  return (
    <div className={`mx-auto ${view.judge?.isChief ? "max-w-6xl" : "max-w-3xl"}`}>
      {offline ? (
        <p role="alert" className="bg-red-600 px-3 py-1.5 text-xs font-medium text-white">
          No connection. This is your sheet as last loaded. Keep scoring: scores stay on this phone and send when the signal is back.
        </p>
      ) : null}
      <header className={view.kind === "emcee" ? "border-b border-gray-200 px-4 py-3" : "sr-only"}>
        <p className="text-xs text-gray-500">
          {view.contest.name} · {STAGE_LABELS[view.round.stage]}
        </p>
        <h1 className="text-lg font-semibold">
          {view.kind === "emcee" ? "Emcee" : view.judge?.isChief ? `Chief judge: ${view.judge.name}` : `Judge: ${view.judge?.name}`}
        </h1>
      </header>
      {view.kind === "emcee" ? (
        <EmceeView view={view} />
      ) : review && tab === "review" ? (
        <ReviewView
          review={review}
          onSheet={() => setTab("score")}
          tabs={view.judge?.isChief && view.round.kind === "callback" ? <ChiefTabs tab={tab} onChange={setTab} tabs={["score", "results", "review"]} /> : undefined}
        />
      ) : view.round.kind === "final" ? (
        <FinalSheet token={token} view={view} onReload={load} tabs={review ? resultsButton : undefined} />
      ) : view.judge?.isChief ? (
        tab === "results" ? (
          <ChiefTools token={token} view={view} onReload={load} tabs={<ChiefTabs tab={tab} onChange={setTab} tabs={chiefTabs} />} />
        ) : (
          <JudgeSheet token={token} view={view} onReload={load} tabs={<ChiefTabs tab={tab} onChange={setTab} tabs={chiefTabs} />} />
        )
      ) : (
        <JudgeSheet token={token} view={view} onReload={load} tabs={review ? resultsButton : undefined} />
      )}
    </div>
  );
}
