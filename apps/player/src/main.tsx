import '@stext/ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installGoogleTagManager } from './analytics.js';
import { App } from './App.js';

installGoogleTagManager();

const root = document.getElementById('root');
if (!root) throw new Error('#root が見つかりません');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
