"use client";

import { useEffect, useState } from "react";

const KEY = "swingscore-home-hint";

/**
 * Safari on an iPhone cannot hide its own bars, and a web page cannot go fullscreen there. Opened from the
 * home screen, the link runs without them. This offers that once, to iPhone and iPad users still in Safari.
 */
export function HomeScreenHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(KEY) === "off";
    } catch {
      // No storage: show it, the × still hides it for this visit.
    }
    // Not on the public demo, which nobody adds to a home screen.
    const demo = window.location.pathname.startsWith("/demo");
    setShow(ios && !standalone && !dismissed && !demo);
  }, []);

  if (!show) return null;
  return (
    <p className="mx-2 mt-2 flex items-start gap-2 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-xs text-blue-900">
      <span className="flex-1">
        Full screen tip: tap Share, then <strong>Add to Home Screen</strong>, and open the sheet from that icon before you score.
      </span>
      <button
        type="button"
        aria-label="Dismiss full screen tip"
        onClick={() => {
          setShow(false);
          try {
            window.localStorage.setItem(KEY, "off");
          } catch {
            // Not remembered.
          }
        }}
        className="px-1 text-base leading-none"
      >
        ×
      </button>
    </p>
  );
}
