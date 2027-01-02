"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createScoreQueue, type PendingScore, type QueueState } from "@/lib/score-queue";

/** How often unsent scores are tried again while any are waiting, on top of the queue's own backoff. */
const HEARTBEAT_MS = 5000;

export function queueStorage(token: string, kind = "scores") {
  const key = `swingscore-${kind}-${token.slice(0, 16)}`;
  return {
    read: () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    write: (value: string) => {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // No storage (private mode): changes still send, they just don't survive a reload.
      }
    }
  };
}

/**
 * Starts the save queue for one sheet. Every score is saved the moment it changes; unsent changes stay on the phone,
 * are put back on the sheet after a reload, and are tried again when the phone reconnects, when the judge comes back
 * to the page (phones pause timers while the screen is off) and every few seconds while any are waiting.
 */
export function useScoreQueue(
  token: string,
  kind: string,
  send: (change: PendingScore) => Promise<void>,
  setScores: Dispatch<SetStateAction<Map<string, number>>>
) {
  const [state, setState] = useState<QueueState>({ status: "saved", pending: [], rejected: null });
  const queueRef = useRef<ReturnType<typeof createScoreQueue> | null>(null);
  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    const queue = createScoreQueue({ storage: queueStorage(token, kind), send: (change) => sendRef.current(change), onChange: setState });
    queueRef.current = queue;
    const unsent = queue.state().pending;
    if (unsent.length > 0) {
      setScores((current) => {
        const next = new Map(current);
        for (const change of unsent) {
          if (change.tenths === null) next.delete(change.competitorId);
          else next.set(change.competitorId, change.tenths);
        }
        return next;
      });
      queue.retry();
    }
    const retryIfWaiting = () => {
      if (queue.state().pending.length > 0) queue.retry();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") retryIfWaiting();
    };
    const heartbeat = window.setInterval(retryIfWaiting, HEARTBEAT_MS);
    window.addEventListener("online", retryIfWaiting);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener("online", retryIfWaiting);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, kind, setScores]);

  return { state, enqueue: (change: PendingScore) => queueRef.current?.enqueue(change) };
}
