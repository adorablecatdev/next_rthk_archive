'use client';

import Link from 'next/link';
import styles from './page.module.css';
import Navigation from './components/Navigation';
import InstallPrompt from './components/InstallPrompt';
import * as Icon from 'react-bootstrap-icons';
import { useTheme } from './utilities/ThemeContext';

const FEATURES = [
    {
        href: '/pages/selectProgram',
        icon: Icon.Broadcast,
        title: '選擇節目',
        description: '瀏覽第一台至第五台的所有節目',
    },
    {
        href: '/pages/bookmark',
        icon: Icon.Bookmark,
        title: '收藏節目',
        description: '快速回到你最愛的節目',
    },
    {
        href: '/pages/history',
        icon: Icon.ClockHistory,
        title: '收聽記錄',
        description: '按日期查看聽過的集數',
    },
    {
        href: '/pages/instruction',
        icon: Icon.QuestionCircle,
        title: '如何收聽',
        description: '下載後如何播放「TS」檔案',
    },
];

const Home = ({}) => {
    const { theme, toggleTheme } = useTheme();

    return (
        <>
            <Navigation currentLocation={'home'} theme={theme} toggleTheme={toggleTheme} />

            <main className={`app-main app-fadeIn ${styles.main}`}>
                <InstallPrompt />

                <section className={styles.hero}>
                    <img className={styles.logo} src="/image/rthk_logo.png" alt="香港電台" />
                    <h1 className={styles.title}>香港電台節目重溫</h1>
                    <p className={styles.subtitle}>隨時重溫及下載香港電台節目</p>

                    <Link href="/pages/selectProgram" className={`ui-btn ui-btn-primary ${styles.cta}`}>
                        開始瀏覽
                        <Icon.ArrowRight size={18} />
                    </Link>
                </section>

                <section className={styles.features}>
                    {FEATURES.map(({ href, icon: FeatureIcon, title, description }) => (
                        <Link key={href} href={href} className={styles.card}>
                            <span className={styles.cardIcon}>
                                <FeatureIcon size={22} />
                            </span>
                            <span className={styles.cardText}>
                                <span className={styles.cardTitle}>{title}</span>
                                <span className={styles.cardDesc}>{description}</span>
                            </span>
                            <Icon.ChevronRight size={16} className={styles.cardArrow} />
                        </Link>
                    ))}
                </section>

                <footer className={styles.footer}>
                    <div>此網站內容均來自 rthk.hk · 版本 2.1.0</div>
                    <div>
                        Copyright © 2026 Adorable Cat Dev
                        <a href="mailto:adorablecatdev@gmail.com" className={styles.mail} aria-label="電郵聯絡">
                            <Icon.EnvelopeAt size={18} />
                        </a>
                    </div>
                </footer>
            </main>
        </>
    );
};

export default Home;
