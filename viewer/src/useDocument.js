import { useCallback, useEffect, useState } from "react";

import { loadDocument } from "./pdfjs.js";

const NOTHING = { pdf: null, error: null, progress: null };
const PROGRESS_INTERVAL_MS = 100;

export default function useDocument(url) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState({ url: null, attempt: 0, pdf: null, error: null });
  const [progressState, setProgressState] = useState({ url: null, attempt: 0, progress: null });

  const retry = useCallback(() => {
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!url) return undefined;

    let cancelled = false;
    let lastProgressAt = 0;
    let trailingTimer = null;
    let latestProgress = null;

    function flushProgress() {
      trailingTimer = null;
      if (cancelled || !latestProgress) return;
      lastProgressAt = Date.now();
      setProgressState({ url, attempt, progress: latestProgress });
    }

    const task = loadDocument(url);
    task.onProgress = ({ loaded: bytesLoaded, total }) => {
      if (cancelled) return;
      latestProgress = { loaded: bytesLoaded, total: total || 0 };
      const elapsed = Date.now() - lastProgressAt;
      if (elapsed >= PROGRESS_INTERVAL_MS) {
        if (trailingTimer !== null) {
          clearTimeout(trailingTimer);
          trailingTimer = null;
        }
        flushProgress();
      } else if (trailingTimer === null) {
        trailingTimer = setTimeout(flushProgress, PROGRESS_INTERVAL_MS - elapsed);
      }
    };

    task.promise.then(
      (pdf) => {
        if (cancelled) return;
        if (trailingTimer !== null) clearTimeout(trailingTimer);
        setLoaded({ url, attempt, pdf, error: null });
      },
      (error) => {
        if (cancelled) return;
        if (trailingTimer !== null) clearTimeout(trailingTimer);
        setLoaded({ url, attempt, pdf: null, error });
      },
    );

    return () => {
      cancelled = true;
      if (trailingTimer !== null) clearTimeout(trailingTimer);
      task.destroy();
    };
  }, [url, attempt]);

  if (!url) return { ...NOTHING, retry };

  // Ignore results or progress from an earlier URL or earlier attempt.
  const current = loaded.url === url && loaded.attempt === attempt ? loaded : NOTHING;
  const progress =
    progressState.url === url && progressState.attempt === attempt ? progressState.progress : null;

  return { pdf: current.pdf, error: current.error, progress, retry };
}
