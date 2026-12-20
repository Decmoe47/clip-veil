import { useCallback, useEffect, useRef, useState } from "react";
import { version } from "../package.json";
export { version };

const week = 7 * 86400000;
const key = "clipveil.latestRelease";
const stable = /^\d+\.\d+\.\d+$/;

export function isNewer(latest: string, current: string) {
  if (!stable.test(latest)) return false;
  const local = current.split("-")[0].split(".").map(Number);
  const remote = latest.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (remote[i] !== local[i]) return remote[i] > local[i];
  }
  return current.endsWith("-dev");
}

export function useUpdates() {
  const [latest, setLatest] = useState(() => localStorage.getItem(key) || "");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const running = useRef(false);
  const check = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(
        "https://api.github.com/repos/Decmoe47/clip-veil/releases/latest",
        { cache: "no-store", signal: AbortSignal.timeout(12000) },
      );
      if (!response.ok) throw Error(String(response.status));
      const release = await response.json();
      const next = release.tag_name.replace(/^v/, "");
      if (!stable.test(next) || release.prerelease || release.draft)
        throw Error("Invalid release");
      setLatest(next);
      localStorage.setItem(key, next);
      localStorage.setItem(key + ".time", String(Date.now()));
    } catch {
      setFailed(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const due = () => {
      const age = Date.now() - Number(localStorage.getItem(key + ".time"));
      if (!(age >= 0 && age < week)) void check();
    };
    due();
    const timer = window.setInterval(due, 3600000);
    return () => clearInterval(timer);
  }, [check]);

  return {
    check,
    busy,
    failed,
    checked: !!latest,
    newer: isNewer(latest, version) ? latest : "",
  };
}
