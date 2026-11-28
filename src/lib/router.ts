/**
 * Hash router — works on GitHub Pages sub-paths, local static servers and installed PWAs
 * without server rewrites.
 */
import { useSyncExternalStore } from 'react';

function read() {
  const h = typeof location !== 'undefined' ? location.hash.replace(/^#\/?/, '') : '';
  return h;
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): { path: string; parts: string[] } {
  const path = useSyncExternalStore(subscribe, read, () => '');
  const clean = path.split('?')[0];
  return { path: clean, parts: clean.split('/').filter(Boolean).map(decodeURIComponent) };
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const target = `#/${to.replace(/^#?\/?/, '')}`;
  if (opts.replace) {
    history.replaceState(null, '', target);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else if (location.hash !== target) location.hash = target;
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}
