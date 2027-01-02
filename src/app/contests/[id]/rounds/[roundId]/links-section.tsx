"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage, useContestStore } from "@/components/use-contest-store";
import type { AccessLinkInfo, AccessLinkTarget, Round, RoundJudge } from "@/data/types";
import { STAGE_LABELS } from "@/core/round-rules";
import { StatusBadge } from "@/components/status-badge";
import { accessLinkPath } from "@/lib/access-token";
import { shareOrigin } from "@/lib/share-origin";

const linkUrl = (token: string) => `${shareOrigin(window.location.origin)}${accessLinkPath(token)}`;

const ROLE_NOTE: Record<RoundJudge["assignment"], string> = { leaders: "leaders", followers: "followers", both: "both roles" };

interface Holder {
  key: string;
  label: string;
  /** Shown after the name in the copy-all text, for example "leaders". */
  note: string;
  target: AccessLinkTarget;
}

/** Private links for each judge, the chief judge and the emcee. Links are saved, so they are still here after a reload. */
export function LinksSection({ round, judges, warning = null }: { round: Round; judges: RoundJudge[]; warning?: string | null }) {
  const store = useContestStore();
  const [links, setLinks] = useState<AccessLinkInfo[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLinks(await store.listAccessLinks(round.id));
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }, [store, round.id]);

  useEffect(() => {
    void load();
  }, [load, judges]);

  const holders: Holder[] = [
    ...judges.map((judge) => ({
      key: judge.id,
      label: judge.isChief ? `${judge.name} (chief judge)` : judge.name,
      note: judge.isChief
        ? "chief judge"
        : `${round.kind === "callback" ? ROLE_NOTE[judge.assignment] : "judge"}${judge.isMock ? ", practice" : ""}`,
      target: { kind: "judge", judgeId: judge.id } as const
    })),
    { key: "emcee", label: "Emcee", note: "", target: { kind: "emcee" } as const }
  ];

  const existing = (holder: Holder) =>
    links.find((link) => (holder.target.kind === "emcee" ? link.kind === "emcee" : link.judgeId === holder.target.judgeId));

  async function make(holder: Holder) {
    setError(null);
    try {
      await store.createAccessLink(round.id, holder.target);
      await load();
    } catch (problem) {
      setError(errorMessage(problem));
    }
  }

  const missing = holders.filter((holder) => !existing(holder));

  /** Makes a link for everyone without one, or, once everyone has one, new links for everyone (tap twice). */
  async function makeAll() {
    const targets = missing.length > 0 ? missing : holders;
    if (missing.length === 0 && !confirmAll) {
      setConfirmAll(true);
      return;
    }
    setConfirmAll(false);
    setBusy(true);
    setError(null);
    try {
      for (const holder of targets) await store.createAccessLink(round.id, holder.target);
      await load();
    } catch (problem) {
      setError(errorMessage(problem));
    }
    setBusy(false);
  }

  const urlOf = (holder: Holder) => {
    const token = existing(holder)?.token;
    return token ? linkUrl(token) : null;
  };
  const shown = holders.filter((holder) => urlOf(holder));
  const allText = [
    `${STAGE_LABELS[round.stage]} links. Open only your own; it works on your phone without signing in.`,
    ...shown.map((holder) => `${holder.label.replace(/ \(chief judge\)$/, "")}${holder.note ? ` (${holder.note})` : ""}: ${urlOf(holder)}`)
  ].join("\n");

  async function copy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
    } catch {
      setCopied(null);
    }
  }

  return (
    <section className="space-y-3" aria-label="Private links">
      <h2 className="text-lg font-semibold">Private links</h2>
      <p className="text-sm text-gray-600">
        Send each person their own link. Links stay here, so you can come back and copy them again. Making a new link stops the old one working.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void makeAll()}
          data-step-focus={missing.length > 0 ? "" : undefined}
          disabled={busy || judges.length === 0}
          className={`rounded px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${confirmAll ? "bg-red-700 text-white" : "bg-gray-900 text-white"}`}
        >
          {busy
            ? "Making links…"
            : missing.length === holders.length
              ? "Make all links"
              : missing.length > 0
                ? `Make the ${missing.length} missing link${missing.length === 1 ? "" : "s"}`
                : confirmAll
                  ? "Tap again: every old link stops working"
                  : "Make new links for everyone"}
        </button>
        {confirmAll ? (
          <button type="button" onClick={() => setConfirmAll(false)} className="text-sm text-gray-600 underline">
            Cancel
          </button>
        ) : null}
      </div>
      {warning && (shown.length > 0 || links.length > 0) ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {warning}
        </p>
      ) : null}
      {shown.length > 0 ? (
        <div className="space-y-1" aria-label="All links">
          <label htmlFor={`all-links-${round.id}`} className="block text-sm font-medium">
            For the organisers&apos; group chat ({shown.length} link{shown.length === 1 ? "" : "s"})
          </label>
          <textarea
            id={`all-links-${round.id}`}
            readOnly
            rows={Math.min(12, shown.length + 1)}
            value={allText}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded border border-gray-300 px-2 py-1 font-mono text-xs"
          />
          <button type="button" onClick={() => void copy("all", allText)} className="rounded border border-gray-300 px-3 py-1 text-sm">
            {copied === "all" ? "Copied" : "Copy all links"}
          </button>
          {shown.length < holders.length ? (
            <p className="text-xs text-gray-500">Links made before links were saved still work but can&apos;t be shown. Make a new one to see it here.</p>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <ul className="divide-y divide-gray-200 rounded border border-gray-200 text-sm">
        {holders.map((holder) => {
          const link = existing(holder);
          const url = urlOf(holder);
          return (
            <li key={holder.key} className="space-y-2 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{holder.label}</span>
                <span className="flex items-center gap-2">
                  {url ? (
                    <StatusBadge tone="ok" live={false}>Link ready</StatusBadge>
                  ) : link ? (
                    <StatusBadge tone="idle" live={false}>Made earlier</StatusBadge>
                  ) : (
                    <StatusBadge tone="idle" live={false}>No link yet</StatusBadge>
                  )}
                  <button type="button" onClick={() => void make(holder)} className="rounded border border-gray-300 px-2 py-1 text-xs" aria-label={`${link ? "Make new link" : "Make link"} for ${holder.label}`}>
                    {link ? "Make new link" : "Make link"}
                  </button>
                </span>
              </div>
              {url ? (
                <div className="flex gap-2">
                  <input readOnly value={url} aria-label={`Link for ${holder.label}`} className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                  <button type="button" onClick={() => void copy(holder.key, url)} className="rounded border border-gray-300 px-2 py-1 text-xs">
                    {copied === holder.key ? "Copied" : "Copy"}
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
