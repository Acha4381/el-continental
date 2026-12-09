import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { preloadCards } from './lib/preload';
import { inject } from '@vercel/analytics';

// Estadísticas de visitas de Vercel (se ven en vercel.com → proyecto → Analytics, si está activado)
inject();

preloadCards();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
