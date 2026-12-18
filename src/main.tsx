import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Landing from './Landing';
import './index.css';

const isDesktopApp = window.autoledgerDesktop?.isDesktop === true;

if (!isDesktopApp && 'serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations()
        .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
        .catch(() => undefined);
}

if (!isDesktopApp && window.location.protocol.startsWith('http') && window.location.pathname !== '/') {
    window.location.replace('/');
}

const Page = isDesktopApp ? App : Landing;

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <Page />
    </StrictMode>
);