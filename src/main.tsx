import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

if (new URLSearchParams(window.location.search).get('view') === 'popover') {
  document.documentElement.style.background = 'transparent';
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
