import { createElement, useEffect, useState } from "react";

import type { RefreshStatus } from "../refresh";

export interface RefreshStatusLineProps {
  /** What the read action returned from `refreshStatus(ctx, key)`. */
  status: RefreshStatus | null | undefined;
  /**
   * The page's refresh mutation; the line shows it running and shows its error when it fails,
   * until the stored status records a later refresh.
   */
  mutation?: { isPending: boolean; error: unknown };
  className?: string;
  /** Wording in the Space's language; `failed` replaces the helpers' English failure sentence, and
   *  `{time}` in `updated` or `lastUpdated` places the time. */
  text?: Partial<RefreshStatusText>;
  /** The Space's language for dates, such as "es". Default: the browser's. */
  locale?: string;
}

export interface RefreshStatusText {
  refreshing: string;
  updated: string;
  lastUpdated: string;
  failed: string;
  slow: string;
}

const ENGLISH: RefreshStatusText = {
  refreshing: "Refreshing…",
  updated: "Updated",
  lastUpdated: "Last updated",
  failed: "",
  slow: "The refresh is taking longer than usual. The data shown is from the last successful refresh.",
};

function stamp(label: string, iso: string, locale: string | undefined): string {
  const time = new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
  return label.includes("{time}") ? label.replace("{time}", time) : `${label} ${time}`;
}

/**
 * One line saying where a refresh stands: "Refreshing…", the last failure next to when the
 * stored data was last updated, or "Updated <time>". Renders nothing before the first refresh.
 */
export function RefreshStatusLine({ status, mutation, className, text, locale }: RefreshStatusLineProps) {
  const t = { ...ENGLISH, ...text };
  const until = status?.running && status.runningUntil ? Date.parse(status.runningUntil) : null;
  const [expired, setExpired] = useState(false);
  const attempted = status?.attemptedAt ?? null;
  // The stored attempt time when the tap started: once the status moves past it, the status is newer.
  const [attemptedAtTap, setAttemptedAtTap] = useState<string | null | undefined>(undefined);
  const pending = mutation?.isPending === true;
  useEffect(() => {
    if (pending) setAttemptedAtTap(attempted);
  }, [pending]);
  useEffect(() => {
    setExpired(false);
    if (until === null) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);
  const updated = status?.asOf ? ` ${stamp(t.lastUpdated, status.asOf, locale)}` : "";
  if (pending || (status?.running && !expired)) {
    return createElement("p", { className, role: "status" }, t.refreshing);
  }
  const statusMovedOn = attemptedAtTap !== undefined && attempted !== attemptedAtTap;
  const tapError = mutation?.error instanceof Error && !statusMovedOn ? mutation.error.message : null;
  const failed = tapError ?? (status?.late ? null : status?.error);
  const error = failed ? t.failed || failed : expired || status?.late ? t.slow : null;
  if (error) {
    return createElement("p", { className, role: "alert" }, `${error}${updated}`);
  }
  if (status?.asOf) {
    return createElement("p", { className }, stamp(t.updated, status.asOf, locale));
  }
  return null;
}
