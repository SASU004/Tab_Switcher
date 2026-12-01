import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/ui/styles.css';
import { OptionsApp } from './OptionsApp';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Options page root element is missing.');
}

createRoot(container).render(
  <StrictMode>
    <OptionsApp />
  </StrictMode>,
);
