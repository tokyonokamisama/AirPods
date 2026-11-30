/**
 * Service-worker updates. The worker never activates a new version on its own (a running
 * session must not lose its lazily loaded chunks), so the page offers it instead: when a new
 * version has been downloaded, `useUpdateReady()` turns true and `applyUpdate()` switches to
 * it and reloads. Also checks for a new version on start and when the app comes back to the
 * foreground (installed home-screen apps can stay alive for days).
 */
import { useSyncExternalStore } from 'react';

let waiting: ServiceWorker | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function track(reg: ServiceWorkerRegistration) {
  const offer = (w: ServiceWorker | null) => {
    // Only an *update* (an old version controls this page) is worth offering.
    if (w && navigator.serviceWorker.controller) {
      waiting = w;
      emit();
    }
  };
  offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    if (!w) return;
    w.addEventListener('statechange', () => {
      if (w.state === 'installed') offer(w);
    });
  });
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((reg) => {
        track(reg);
        const check = () => void reg.update().catch(() => {});
        check();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check();
        });
      })
      .catch(() => {
        /* offline cache unavailable — app still works online */
      });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (waiting && !reloading) {
        reloading = true;
        location.reload();
      }
    });
  });
}

export function applyUpdate() {
  waiting?.postMessage('SKIP_WAITING');
}

export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => waiting !== null,
    () => false,
  );
}
