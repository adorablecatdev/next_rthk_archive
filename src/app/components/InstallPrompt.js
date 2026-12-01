'use client';

import { useEffect, useState } from 'react';
import * as Icon from 'react-bootstrap-icons';
import styles from './styles/InstallPrompt.module.css';

// "Install app" banner. Chrome / Edge / Android give us an install event; iOS Safari has no such
// event, so there we explain the Share menu instead. Hidden once installed or dismissed.

const DISMISS_KEY = 'installPromptDismissed';

function isStandalone() {
    return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function isIos() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

const InstallPrompt = () => {
    const [installEvent, set_installEvent] = useState(null);
    const [showIosHint, set_showIosHint] = useState(false);
    const [visible, set_visible] = useState(false);

    useEffect(() => {
        let dismissed = false;
        try {
            dismissed = localStorage.getItem(DISMISS_KEY) === '1';
        } catch {}
        if (dismissed || isStandalone()) return;

        const onBeforeInstall = (e) => {
            e.preventDefault();
            set_installEvent(e);
            set_visible(true);
        };
        const onInstalled = () => set_visible(false);

        window.addEventListener('beforeinstallprompt', onBeforeInstall);
        window.addEventListener('appinstalled', onInstalled);

        if (isIos()) {
            set_showIosHint(true);
            set_visible(true);
        }

        return () => {
            window.removeEventListener('beforeinstallprompt', onBeforeInstall);
            window.removeEventListener('appinstalled', onInstalled);
        };
    }, []);

    function dismiss() {
        set_visible(false);
        try {
            localStorage.setItem(DISMISS_KEY, '1');
        } catch {}
    }

    async function install() {
        if (!installEvent) return;

        installEvent.prompt();
        const { outcome } = await installEvent.userChoice;
        set_installEvent(null);
        if (outcome === 'accepted') set_visible(false);
        else dismiss();
    }

    if (!visible) return null;

    return (
        <div className={styles.banner}>
            <Icon.PhoneFill size={20} className={styles.icon} />

            <div className={styles.text}>
                <div className={styles.title}>安裝為手機 / 桌面應用程式</div>
                <div className={styles.sub}>
                    {showIosHint && !installEvent
                        ? '按瀏覽器的「分享」按鈕，再選「加入主畫面」'
                        : '從主畫面一鍵開啟，更快更方便'}
                </div>
            </div>

            {installEvent && (
                <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={install}>
                    安裝
                </button>
            )}

            <button type="button" className={styles.close} onClick={dismiss} aria-label="關閉">
                <Icon.XLg size={14} />
            </button>
        </div>
    );
};

export default InstallPrompt;
