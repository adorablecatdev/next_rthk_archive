'use client';

import { useEffect } from "react";

// Registers the service worker (offline shell + installable app).
// Only in production: in `next dev` a service worker would serve stale files.
export default function PwaRegister()
{
    useEffect(() =>
    {
        if (process.env.NODE_ENV !== 'production') return;
        if (!('serviceWorker' in navigator)) return;

        navigator.serviceWorker.register('/sw.js').catch((error) =>
        {
            console.warn('Service worker registration failed:', error);
        });
    }, []);

    return null;
}
