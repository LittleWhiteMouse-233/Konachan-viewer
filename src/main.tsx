import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { startDownloadWorker } from './utils/downloadManager';
import './index.css';

// Dev-only: clear all service workers to prevent stale SW from intercepting /api requests
// if (import.meta.env.DEV) {
//   navigator.serviceWorker?.getRegistrations().then(regs => {
//     regs.forEach(r => r.unregister());
//     console.log('[dev] Unregistered all service workers');
//   });
// }

startDownloadWorker();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
