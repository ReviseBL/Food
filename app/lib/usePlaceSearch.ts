"use client";

import { useCallback, useRef, useState } from "react";
import type { Place } from "./types";

/** Runs one cancellable place search at a time against an API route. */
export function usePlaceSearch<P extends Place>(endpoint: string) {
  const [results, setResults] = useState<P[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "done">("idle");
  const [error, setError] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const previousStatus = useRef<"idle" | "done">("idle");

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setStatus(previousStatus.current);
  }, []);

  const search = useCallback(async (body: Record<string, unknown>) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setError("");
    setStatus((current) => {
      if (current !== "loading") previousStatus.current = current;
      return "loading";
    });
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("search_failed");
      const payload = (await response.json()) as { results: P[]; demoMode?: boolean; partial?: boolean };
      setResults(payload.results ?? []);
      if (payload.demoMode) setError("Serwer map chwilowo nie odpowiada. Spróbuj ponownie za moment.");
      else if (payload.partial) setError("Serwer map jest teraz przeciążony, więc lista może być niepełna. Spróbuj ponownie za chwilę.");
    } catch {
      if (controller.signal.aborted) return;
      setResults([]);
      setError("Nie udało się pobrać lokali. Spróbuj ponownie albo zmień adres.");
    }
    if (controllerRef.current === controller) {
      controllerRef.current = null;
      previousStatus.current = "done";
      setStatus("done");
    }
  }, [endpoint]);

  return { results, status, error, setError, search, cancel };
}
