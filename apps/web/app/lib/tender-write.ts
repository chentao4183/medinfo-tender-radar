// Client-side admin identity for radar pages outside the admin layout: fetch the session's
// CSRF token from /api/auth/me, attach it to write requests, and route 401s to sign-in.
// Fetched from the browser (not the loader) so a signed-in identity never lands in a shared
// page cache.
import { useEffect, useState } from "react";

export interface TenderMe {
  authenticated: boolean;
  name?: string;
  csrf?: string;
  dev?: boolean;
}

export async function fetchTenderMe(signal?: AbortSignal): Promise<TenderMe> {
  try {
    const res = await fetch("/api/auth/me", { signal });
    return res.ok ? (await res.json()) as TenderMe : { authenticated: false };
  } catch {
    return { authenticated: false };
  }
}

/** Fetch once per mounted page; the token is stable for the session's lifetime. */
export function useTenderMe(): TenderMe | undefined {
  const [me, setMe] = useState<TenderMe | undefined>(undefined);
  useEffect(() => {
    const ac = new AbortController();
    void fetchTenderMe(ac.signal).then(setMe);
    return () => ac.abort();
  }, []);
  return me;
}

/** json=false for body-less requests (DELETE): a JSON content-type with an empty body is refused as malformed. */
export function writeHeaders(me: TenderMe | undefined, json = true): Record<string, string> {
  return {
    ...(json ? { "content-type": "application/json" } : {}),
    ...(me?.authenticated && me.csrf ? { "x-csrf-token": me.csrf } : {}),
  };
}

/** 401 goes to sign-in (returning to this page); 403 means a stale session. Returns the hint, or null when not an auth failure. */
export function writeAuthFailure(res: Response): string | null {
  if (res.status === 401) {
    location.href = `/api/auth/login?return=${encodeURIComponent(location.pathname + location.search)}`;
    return "需要登录，正在前往登录页…";
  }
  if (res.status === 403) return "会话已过期，请重新登录后再操作";
  return null;
}
