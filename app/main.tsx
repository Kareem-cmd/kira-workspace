import React from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'next-themes';
import App from './auth';
import {lang} from '@/lib/locale';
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
import './cloud.css';
import './atelier.css';
import './glass.css';
import './liquid.css';
import './crystal.css';
import './water.css';
import './install';
const Portal = React.lazy(() => import('./portal'));
const portal = import.meta.env.VITE_KIRA_PREVIEW==='1' && document.documentElement.hasAttribute('data-client-example')
  ? 'preview'
  : new URLSearchParams(location.hash.slice(1)).get('portal');
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider forcedTheme="light" enableColorScheme={false}>
      {portal !== null ? (
        <React.Suspense fallback={<div className="boot">{lang('جارٍ فتح البوابة…','Opening portal…')}</div>}>
          <Portal token={portal} />
        </React.Suspense>
      ) : (
        <App />
      )}
    </ThemeProvider>
  </React.StrictMode>,
);
