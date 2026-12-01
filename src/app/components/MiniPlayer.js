import { useEffect, useRef, useState } from 'react';
import { Spinner } from 'react-bootstrap';
import * as Icon from 'react-bootstrap-icons';
import { PLAYBACK_RATES, SKIP_SECONDS, formatTime } from '../utilities/PlayerFormat';
import styles from './styles/MiniPlayer.module.css';

// `raised`: the download task bar is showing, so on mobile sit above it.
const MiniPlayer = ({ current, status, time, duration, rate, raised, onToggle, onSeek, onSkip, onRate, onClose }) => {
    const isError = status === 'error';

    // While dragging, the thumb follows the finger (`scrub`) and the real seek happens once on release.
    // Seeking on every move made the audio report stale times, which snapped the thumb back.
    const [scrub, set_scrub] = useState(null);
    const draggingRef = useRef(false);

    function commitScrub() {
        draggingRef.current = false;
        if (scrub === null) return;
        onSeek(scrub);
        set_scrub(null);
    }

    function handleChange(e) {
        const value = Number(e.target.value);
        set_scrub(value);

        // keyboard / assistive tech: no drag in progress, so apply straight away
        if (!draggingRef.current) {
            onSeek(value);
            set_scrub(null);
        }
    }

    const shownTime = scrub ?? time;

    // playback speed menu
    const [menuOpen, set_menuOpen] = useState(false);
    const rateWrapRef = useRef(null);

    useEffect(() => {
        if (!menuOpen) return;

        const onPointerDown = (e) => {
            if (!rateWrapRef.current?.contains(e.target)) set_menuOpen(false);
        };
        const onKeyDown = (e) => {
            if (e.key === 'Escape') set_menuOpen(false);
        };

        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [menuOpen]);

    function chooseRate(value) {
        onRate(value);
        set_menuOpen(false);
    }

    return (
        <div className={`${styles.player} ${raised ? styles.raised : ''}`} role="region" aria-label="播放器">
            <div className={styles.top}>
                <div className={styles.text}>
                    <div className={styles.title}>{current.programName}</div>
                    <div className={isError ? styles.subError : styles.sub}>
                        {isError ? '無法播放此集數' : current.episode}
                    </div>
                </div>

                <div className={styles.controls}>
                    <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => onSkip(-SKIP_SECONDS)}
                        aria-label={`倒帶 ${SKIP_SECONDS} 秒`}
                        title={`倒帶 ${SKIP_SECONDS} 秒`}
                    >
                        <Icon.SkipBackwardFill size={18} />
                    </button>
                    <button
                        type="button"
                        className={styles.playBtn}
                        onClick={onToggle}
                        aria-label={status === 'playing' ? '暫停' : '播放'}
                    >
                        {status === 'loading' ? (
                            <Spinner animation="border" size="sm" />
                        ) : status === 'playing' ? (
                            <Icon.PauseFill size={22} />
                        ) : (
                            <Icon.PlayFill size={24} />
                        )}
                    </button>
                    <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => onSkip(SKIP_SECONDS)}
                        aria-label={`快進 ${SKIP_SECONDS} 秒`}
                        title={`快進 ${SKIP_SECONDS} 秒`}
                    >
                        <Icon.SkipForwardFill size={18} />
                    </button>

                    <div className={styles.rateWrap} ref={rateWrapRef}>
                        <button
                            type="button"
                            className={styles.rateBtn}
                            onClick={() => set_menuOpen((open) => !open)}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            aria-label={`播放速度 ${rate} 倍`}
                            title="播放速度"
                        >
                            {rate}×
                        </button>

                        {menuOpen && (
                            <div className={styles.rateMenu} role="menu" aria-label="播放速度">
                                {PLAYBACK_RATES.map((value) => (
                                    <button
                                        key={value}
                                        type="button"
                                        role="menuitemradio"
                                        aria-checked={value === rate}
                                        className={`${styles.rateItem} ${value === rate ? styles.rateItemOn : ''}`}
                                        onClick={() => chooseRate(value)}
                                    >
                                        <span>{value === 1 ? '正常' : `${value}×`}</span>
                                        {value === rate && <Icon.CheckLg size={14} />}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={onClose}
                        aria-label="關閉播放器"
                        title="關閉"
                    >
                        <Icon.XLg size={16} />
                    </button>
                </div>
            </div>

            <div className={styles.seekRow}>
                <span className={styles.time}>{formatTime(shownTime)}</span>
                <input
                    type="range"
                    className={styles.seek}
                    min={0}
                    max={duration || 0}
                    step={1}
                    value={Math.min(shownTime, duration || 0)}
                    disabled={!duration}
                    onPointerDown={() => {
                        draggingRef.current = true;
                    }}
                    onPointerUp={commitScrub}
                    onPointerCancel={commitScrub}
                    onBlur={commitScrub}
                    onChange={handleChange}
                    aria-label="播放進度"
                />
                <span className={styles.time}>{formatTime(duration)}</span>
            </div>
        </div>
    );
};

export default MiniPlayer;
