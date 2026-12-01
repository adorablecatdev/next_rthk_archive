'use client';

import Link from 'next/link';
import styles from './not-found.module.css';
import Navigation from './components/Navigation';
import { useTheme } from './utilities/ThemeContext';

const NotFound = ({}) => {
    const { theme, toggleTheme } = useTheme();

    return (
        <>
            <Navigation currentLocation={'home'} theme={theme} toggleTheme={toggleTheme} />

            <main className={`app-main app-fadeIn ${styles.main}`}>
                <img src="/image/error.png" className={styles.image} alt="" />
                <h1 className={styles.title}>找不到相關頁面</h1>
                <Link href="/" className="ui-btn ui-btn-primary">
                    返回首頁
                </Link>
            </main>
        </>
    );
};

export default NotFound;
