"use client"

import Navigation from "@/app/components/Navigation";
import { useTheme } from "@/app/utilities/ThemeContext";
import * as Icon from "react-bootstrap-icons";
import styles from './style.module.css';

const PLAYERS = [
    {
        os: 'Windows',
        image: '/image/windows.png',
        player: 'PotPlayer',
        href: 'https://potplayer.daum.net/',
    },
    {
        os: 'Android',
        image: '/image/android.png',
        player: 'MX Player',
        href: 'https://play.google.com/store/apps/details?id=com.mxtech.videoplayer.ad&pcampaignid=web_share',
    },
    {
        os: 'iOS',
        image: '/image/ios.png',
        player: 'VLC Player',
        href: 'https://apps.apple.com/us/app/vlc-media-player/id650377962',
    },
];

const Instruction = ({ }) =>
{
    const { theme, toggleTheme } = useTheme();

    return (
        <>
            <Navigation currentLocation={'instruction'} theme={theme} toggleTheme={toggleTheme} />

            <main className="app-main app-fadeIn">
                <div className="app-pageHead">
                    <div>
                        <h1 className="app-pageTitle">如何收聽</h1>
                        <p className="app-pageSub">下載的節目為「TS」檔案，請使用以下播放器開啟</p>
                    </div>
                </div>

                <div className={styles.grid}>
                    {PLAYERS.map(({ os, image, player, href }) =>
                        <div key={os} className={styles.card}>
                            <img src={image} className={styles.osImage} alt={os} />
                            <div className={styles.os}>{os}</div>
                            <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ui-btn ui-btn-primary"
                            >
                                {player}
                                <Icon.BoxArrowUpRight size={14} />
                            </a>
                        </div>
                    )}
                </div>
            </main>
        </>
    )
}

export default Instruction;
