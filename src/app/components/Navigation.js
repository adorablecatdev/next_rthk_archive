import Link from 'next/link';
import styles from './styles/Navigation.module.css';
import * as Icon from 'react-bootstrap-icons';

const LINKS = [
    { id: 'selectProgram', href: '/pages/selectProgram', label: '節目', icon: Icon.Broadcast },
    { id: 'bookmark', href: '/pages/bookmark', label: '收藏', icon: Icon.Bookmark },
    { id: 'history', href: '/pages/history', label: '記錄', icon: Icon.ClockHistory },
    { id: 'instruction', href: '/pages/instruction', label: '教學', icon: Icon.QuestionCircle },
];

const Navigation = ({ currentLocation, theme, toggleTheme }) => {
    return (
        <header className={styles.header}>
            <div className={styles.inner}>
                <Link href="/" className={styles.brand} aria-label="香港電台節目重溫">
                    <img className={styles.brandLogo} src="/image/rthk_logo.png" alt="" />
                    <span className={styles.brandText}>香港電台節目重溫</span>
                </Link>

                <nav className={styles.nav}>
                    {LINKS.map(({ id, href, label, icon: LinkIcon }) => (
                        <Link
                            key={id}
                            href={href}
                            title={label}
                            aria-label={label}
                            aria-current={currentLocation === id ? 'page' : undefined}
                            className={`${styles.link} ${currentLocation === id ? styles.linkActive : ''}`}
                        >
                            <LinkIcon size={18} />
                            <span className={styles.linkLabel}>{label}</span>
                        </Link>
                    ))}

                    <button
                        type="button"
                        className={styles.themeBtn}
                        onClick={toggleTheme}
                        title={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
                        aria-label={theme === 'dark' ? '切換至淺色模式' : '切換至深色模式'}
                    >
                        {theme === 'dark' ? <Icon.Sun size={18} /> : <Icon.Moon size={18} />}
                    </button>
                </nav>
            </div>
        </header>
    );
};

export default Navigation;
