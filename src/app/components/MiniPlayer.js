import { useEffect, useRef, useState } from 'react';
import { Spinner } from 'react-bootstrap';
import * as Icon from 'react-bootstrap-icons';
import { PLAYBACK_RATES, SKIP_SECONDS, formatTime } from '../utilities/PlayerFormat';
import styles from './styles/MiniPlayer.module.css';

// names of the five sensitivity steps, lowest first (see SENSITIVITY_SCORES in MusicDetector.js)
const SENSITIVITY_LABELS = ['最低', '較低', '標準', '較高', '最高'];

// `raised`: the download task bar is showing, so on mobile sit above it.
const MiniPlayer = ({
    current,
    status,
    time,
    duration,
    rate,
    raised,
    onToggle,
    onSeek,
    onSkip,
    onRate,
    autoNormal,
    onAutoNormal,
    sensitivity,
    onSensitivity,
    musicSupport,
    musicNow,
    musicOverride,
    musicScore,
    onClose,
}) => {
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
                            {/* while a song is playing at normal speed, show that instead of the chosen speed */}
                            {musicOverride ? '1' : rate}×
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

                                <div className={styles.rateDivider} role="separator" />

                                <button
                                    type="button"
                                    role="menuitemcheckbox"
                                    aria-checked={autoNormal}
                                    className={`${styles.rateItem} ${autoNormal ? styles.rateItemOn : ''}`}
                                    onClick={() => onAutoNormal(!autoNormal)}
                                >
                                    <span>音樂時正常速度</span>
                                    {autoNormal && <Icon.CheckLg size={14} />}
                                </button>

                                {autoNormal && (
                                    <div className={styles.sensitivity}>
                                        <div className={styles.sensitivityHead}>
                                            <span>靈敏度</span>
                                            <span className={styles.sensitivityValue}>
                                                {SENSITIVITY_LABELS[sensitivity - 1]}
                                            </span>
                                        </div>
                                        <input
                                            type="range"
                                            className={styles.sensitivitySlider}
                                            min={1}
                                            max={SENSITIVITY_LABELS.length}
                                            step={1}
                                            value={sensitivity}
                                            onChange={(e) => onSensitivity(Number(e.target.value))}
                                            aria-label="音樂偵測靈敏度"
                                            aria-valuetext={SENSITIVITY_LABELS[sensitivity - 1]}
                                        />
                                        <div className={styles.sensitivityHint}>
                                            <span>少誤判</span>
                                            <span>多偵測</span>
                                        </div>
                                    </div>
                                )}

                                {autoNormal && (
                                    <div className={styles.musicNote}>
                                        {musicSupport === 'unsupported' ? (
                                            '此瀏覽器不支援'
                                        ) : musicSupport === 'unknown' ? (
                                            '播放後開始偵測'
                                        ) : (
                                            <>
                                                <span
                                                    className={`${styles.musicDot} ${musicNow ? styles.musicDotOn : ''}`}
                                                />
                                                {musicNow ? '偵測到音樂' : '偵測到說話'}
                                                {musicScore !== null && (
                                                    <span className={styles.musicScore}>
                                                        {' '}
                                                        {Math.round(musicScore * 100)}
                                                    </span>
                                                )}
                                            </>
                                        )}
                                    </div>
                                )}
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
