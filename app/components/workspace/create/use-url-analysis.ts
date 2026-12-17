"use client";

import { useEffect, useState } from "react";
import {
  candidateKey,
  type AnalysisView,
} from "../../../../src/domain/document";
import { errorMessage, request } from "../request";

const SESSION_KEY = "vokai-document-analysis";
const START_URL_KEY = "vokai-start-url";
const POLL_MS = 1500;
const GIVE_UP_MS = 12 * 60_000;
const STALLED =
  "El análisis aún no termina. Comprueba que el worker esté activo y pulsa Consultar análisis.";

function session(action: (storage: Storage) => void) {
  try {
    action(sessionStorage);
  } catch {
    // The form also works without browser storage.
  }
}

/**
 * Optional URL review: starts a persisted analysis, polls it, restores it
 * after a reload and tracks which grounded candidates the learner keeps.
 */
export function useUrlAnalysis(urlEnabled: boolean, inspect: boolean) {
  const [url, setUrl] = useState("");
  const [level, setLevel] = useState("B1");
  const [analysisId, setAnalysisId] = useState("");
  const [analysis, setAnalysis] = useState<AnalysisView>();
  const [analyzing, setAnalyzing] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [pollRound, setPollRound] = useState(0);
  const [error, setError] = useState("");
  const [included, setIncluded] = useState<string[]>([]);
  const result = analysis?.result;

  useEffect(() => {
    if (!urlEnabled) return;
    const timer = setTimeout(() =>
      session((storage) => {
        const initial = storage.getItem(START_URL_KEY);
        if (!initial) return;
        storage.removeItem(START_URL_KEY);
        setUrl(initial);
      }),
    );
    return () => clearTimeout(timer);
  }, [urlEnabled]);

  useEffect(() => {
    if (!urlEnabled || !inspect) return;
    let live = true;
    session((storage) => {
      const saved = storage.getItem(SESSION_KEY);
      if (!saved) return;
      void request<AnalysisView & { url: string; level: string }>(
        `/api/analysis?id=${encodeURIComponent(saved)}`,
      )
        .then((status) => {
          if (!live) return;
          setUrl(status.url);
          setLevel(status.level);
          setAnalysis(status);
          setIncluded(status.result?.candidates.map(candidateKey) ?? []);
          setStartedAt(Date.now());
          setAnalyzing(status.stage !== "done");
          setAnalysisId(status.id);
        })
        .catch(() => {});
    });
    return () => {
      live = false;
    };
  }, [urlEnabled, inspect]);

  useEffect(() => {
    if (!analysisId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const pollStarted = Date.now();
    async function poll() {
      try {
        const status = await request<AnalysisView>(
          `/api/analysis?id=${analysisId}`,
        );
        if (!live) return;
        setAnalysis(status);
        if (status.stage === "done") {
          setIncluded(status.result?.candidates.map(candidateKey) ?? []);
          setAnalyzing(false);
        } else if (Date.now() - pollStarted > GIVE_UP_MS) {
          setError(STALLED);
          setAnalyzing(false);
        } else {
          timer = setTimeout(poll, POLL_MS);
        }
      } catch (failure) {
        if (!live) return;
        setAnalyzing(false);
        setError(errorMessage(failure));
      }
    }
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [analysisId, pollRound]);

  function reset() {
    setAnalysisId("");
    setAnalysis(undefined);
    setIncluded([]);
    setError("");
    session((storage) => storage.removeItem(SESSION_KEY));
  }

  async function start() {
    if (analysisId && !result) {
      setError("");
      setAnalyzing(true);
      setPollRound((value) => value + 1);
      return;
    }
    reset();
    setStartedAt(Date.now());
    setAnalyzing(true);
    try {
      const response = await request<{ id: string }>("/api/analysis", "POST", {
        url,
        level,
        refresh: Boolean(result),
      });
      setAnalysisId(response.id);
      session((storage) => storage.setItem(SESSION_KEY, response.id));
    } catch (failure) {
      setError(errorMessage(failure));
      setAnalyzing(false);
    }
  }

  function toggle(key: string) {
    setIncluded((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key],
    );
  }

  return {
    url,
    setUrl,
    level,
    setLevel,
    analysisId,
    analysis,
    result,
    analyzing,
    startedAt,
    error,
    included,
    setIncluded,
    toggle,
    reset,
    start,
  };
}

export type UrlAnalysis = ReturnType<typeof useUrlAnalysis>;
