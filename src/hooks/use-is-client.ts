"use client";

import { useSyncExternalStore } from "react";

function subscribe() {
  return () => {};
}

/** True after hydration. Avoids a setState-in-effect mount flag for portals. */
export function useIsClient() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

function subscribeSessionFlag(key: string, onStoreChange: () => void) {
  const notify = () => onStoreChange();
  window.addEventListener(key, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(key, notify);
    window.removeEventListener("storage", notify);
  };
}

export function readSessionFlag(key: string) {
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writeSessionFlag(key: string) {
  try {
    window.sessionStorage.setItem(key, "1");
    window.dispatchEvent(new Event(key));
  } catch {
    // Private browsing can block storage. The in-memory close still applies.
  }
}

/** Session flag that stays false during SSR and the hydration render. */
export function useSessionFlag(key: string) {
  return useSyncExternalStore(
    (onStoreChange) => subscribeSessionFlag(key, onStoreChange),
    () => readSessionFlag(key),
    () => false,
  );
}
