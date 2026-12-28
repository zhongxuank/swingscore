"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { formatScore, MAX_SCORE } from "@/core/score";
import { adjustTenths, tapToTenths } from "@/lib/judge-sheet";

const DOUBLE_TAP_MS = 350;
const LONG_PRESS_MS = 450;
const MOVE_SLOP_PX = 8;
const CLEAR_VISIBLE_MS = 5000;

/**
 * One row's scoring control: a full-width bar filled from the left up to the score.
 * Double tap sets the score where you tapped (replacing any score). Press and hold, then drag sideways,
 * to fine-adjust by 0.1 per few pixels; a Clear button then appears. Arrow keys nudge by 0.1.
 * The bib (`lead`) sits inside the bar at the left in dark grey, with the name (`children`) under it or beside it,
 * so the bar takes the whole row. `label` names the row for screen readers and tests.
 */
export function ScoreTrack({
  label,
  testId,
  score,
  fillClass,
  locked,
  onChange,
  lead,
  nameBeside = false,
  rank,
  children
}: {
  label: string;
  testId: string;
  score: number | undefined;
  /** Tailwind background for the filled part, a light tint so the text on top stays readable. */
  fillClass: string;
  locked: boolean;
  onChange: (tenths: number | null) => void;
  /** The bib or couple number, inside the bar at the left. */
  lead?: ReactNode;
  /** Put the name beside the bib instead of under it (the chief judge's two-column view). */
  nameBeside?: boolean;
  /** Finals: this judge's current placing, in large grey text beside the score. */
  rank?: ReactNode;
  /** The name, next to the bib. */
  children?: ReactNode;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const lastTap = useRef<{ time: number; x: number } | null>(null);
  const press = useRef<{ id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> | null; active: boolean; originX: number; start: number } | null>(null);
  const liveRef = useRef<number | null>(null);
  const [live, setLive] = useState<number | null>(null);
  const [showClear, setShowClear] = useState(false);

  const shown = live ?? score;
  const adjusting = live !== null;

  // Keep the page from scrolling under a finger that is fine-adjusting.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const stop = (event: TouchEvent) => {
      if (press.current?.active && event.cancelable) event.preventDefault();
    };
    bar.addEventListener("touchmove", stop, { passive: false });
    return () => bar.removeEventListener("touchmove", stop);
  }, []);

  // The Clear button stays until the next press elsewhere, or a few seconds.
  useEffect(() => {
    if (!showClear) return;
    const hide = () => setShowClear(false);
    const timer = setTimeout(hide, CLEAR_VISIBLE_MS);
    const onDown = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Element && event.target.closest(`[data-clear="${testId}"]`)) return;
      hide();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [showClear, testId]);

  useEffect(() => {
    if (locked) {
      setShowClear(false);
      setLive(null);
    }
  }, [locked]);

  useEffect(() => () => {
    if (press.current?.timer) clearTimeout(press.current.timer);
  }, []);

  function endPress() {
    if (press.current?.timer) clearTimeout(press.current.timer);
    press.current = null;
    liveRef.current = null;
    setLive(null);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (locked || (event.pointerType === "mouse" && event.button !== 0)) return;
    const id = event.pointerId;
    const target = event.currentTarget;
    const state = { id, x: event.clientX, y: event.clientY, timer: null as ReturnType<typeof setTimeout> | null, active: false, originX: event.clientX, start: score ?? 0 };
    press.current = state;
    if (score === undefined) return;
    state.timer = setTimeout(() => {
      if (press.current !== state) return;
      state.timer = null;
      state.active = true;
      state.originX = state.x;
      state.start = score;
      liveRef.current = score;
      setLive(score);
      setShowClear(true);
      lastTap.current = null;
      try {
        target.setPointerCapture(id);
      } catch {
        // Capture is a nicety; the drag still works while the pointer stays over the bar.
      }
      try {
        navigator.vibrate?.(10);
      } catch {
        // No vibration API.
      }
    }, LONG_PRESS_MS);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = press.current;
    if (!state || state.id !== event.pointerId) return;
    if (state.active) {
      const next = adjustTenths(state.start, event.clientX - state.originX);
      liveRef.current = next;
      setLive(next);
      return;
    }
    state.x = event.clientX;
    if (Math.hypot(event.clientX - state.originX, event.clientY - state.y) > MOVE_SLOP_PX) {
      if (state.timer) clearTimeout(state.timer);
      state.timer = null;
    }
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const state = press.current;
    if (!state || state.id !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - state.originX, event.clientY - state.y) > MOVE_SLOP_PX;
    if (state.active) {
      const final = liveRef.current;
      endPress();
      if (final !== null && final !== state.start) onChange(final);
      return;
    }
    endPress();
    if (moved) {
      lastTap.current = null;
      return;
    }
    const now = event.timeStamp;
    const previous = lastTap.current;
    lastTap.current = { time: now, x: event.clientX };
    if (!previous || now - previous.time > DOUBLE_TAP_MS || Math.abs(event.clientX - previous.x) > 40) return;
    lastTap.current = null;
    const rect = event.currentTarget.getBoundingClientRect();
    onChange(tapToTenths(event.clientX - rect.left, rect.width));
  }

  function onPointerCancel(event: PointerEvent<HTMLDivElement>) {
    if (press.current?.id !== event.pointerId) return;
    lastTap.current = null;
    endPress();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (locked) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      if (score !== undefined) onChange(null);
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      // From unscored, the first press starts at the 50.0 guide line.
      onChange(score === undefined ? MAX_SCORE / 2 : Math.min(score + 1, MAX_SCORE));
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      if (score !== undefined) onChange(Math.max(score - 1, 0));
    }
  }

  return (
    <div className="relative flex w-full min-w-0">
      <div
        ref={barRef}
        data-testid={`track-${testId}`}
        role="slider"
        tabIndex={0}
        aria-label={`Score for ${label}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown !== undefined ? shown / 10 : undefined}
        aria-valuetext={shown !== undefined ? formatScore(shown) : "Not scored"}
        aria-disabled={locked}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={onKeyDown}
        className={`relative flex min-h-14 w-full select-none items-stretch gap-2 overflow-hidden rounded border bg-white px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
          adjusting ? "border-blue-600 ring-2 ring-blue-500" : "border-gray-300"
        } ${locked ? "" : "cursor-pointer"}`}
        style={{ touchAction: "pan-y", WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
      >
        {shown !== undefined ? (
          <div className={`pointer-events-none absolute inset-y-0 left-0 ${fillClass}`} style={{ width: `${(shown / MAX_SCORE) * 100}%` }} />
        ) : null}
        {[25, 50, 75].map((pct) => (
          <div key={pct} className="pointer-events-none absolute inset-y-0 border-l border-gray-400/40" style={{ left: `${pct}%` }} />
        ))}
        <div
          className={`pointer-events-none relative flex min-w-0 flex-1 text-gray-600 ${
            nameBeside ? "items-center gap-2" : "flex-col justify-center"
          }`}
        >
          {lead !== undefined ? (
            <span className="shrink-0 font-mono text-2xl font-bold leading-none tabular-nums" data-testid={`bib-${testId}`}>
              {lead}
            </span>
          ) : null}
          {children ? <span className={`flex min-w-0 items-center gap-2 text-sm leading-tight ${nameBeside ? "" : "mt-0.5"}`}>{children}</span> : null}
        </div>
        {rank ? (
          <span className="pointer-events-none relative self-center shrink-0 text-2xl font-semibold text-gray-400 tabular-nums" data-testid={`rank-${testId}`}>
            {rank}
          </span>
        ) : null}
        <span
          className={`pointer-events-none relative self-center shrink-0 font-mono text-xl font-semibold tabular-nums ${showClear && !locked ? "mr-16" : ""}`}
          data-testid={`score-${testId}`}
        >
          {shown !== undefined ? formatScore(shown) : "–"}
        </span>
      </div>
      {showClear && !locked && score !== undefined ? (
        <button
          type="button"
          data-clear={testId}
          aria-label={`Clear ${testId}`}
          onClick={() => {
            setShowClear(false);
            onChange(null);
          }}
          className="absolute inset-y-2 right-2 rounded bg-gray-900 px-3 text-sm font-medium text-white"
        >
          Clear
        </button>
      ) : null}
    </div>
  );
}
