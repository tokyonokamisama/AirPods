import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { installConsoleGuard } from './lib/privacy';

installConsoleGuard();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service worker: production builds only, and only in a secure context (HTTPS or localhost).
// On plain-HTTP LAN addresses the app still works, just without offline caching.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      /* offline cache unavailable — app still works online */
    });
  });
}
