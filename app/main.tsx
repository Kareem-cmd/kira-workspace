import React from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'next-themes';
import App from './auth';
import './globals.css';
import './enhancements.css';
import './gateway.css';
import './studio.css';
import './moment.css';
import './league.css';
import './sharp.css';
import './operations.css';
import './workspace-layout.css';
import './dashboard.css';
import './recycle.css';
import './black.css';
const Portal = React.lazy(() => import('./portal'));
const portal = new URLSearchParams(location.hash.slice(1)).get('portal');
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider forcedTheme="light" enableColorScheme={false}>
      {portal !== null ? (
        <React.Suspense fallback={<div className="boot">جارٍ فتح البوابة…</div>}>
          <Portal token={portal} />
        </React.Suspense>
      ) : (
        <App />
      )}
    </ThemeProvider>
  </React.StrictMode>,
);
