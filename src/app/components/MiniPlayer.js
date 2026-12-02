import { useEffect, useRef, useState } from 'react';
import { Spinner } from 'react-bootstrap';
import * as Icon from 'react-bootstrap-icons';
import {
    PLAYBACK_RATES,
    SKIP_SECONDS,
    TIMER_MINUTES,
    formatTime,
    remainingRealSeconds,
} from '../utilities/PlayerFormat';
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
    timerLeft,
    onTimer,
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

    // The speed, music and timer settings live in a bottom sheet (like the download manager's), so the top row
    // keeps its room for the title. The line under the title still shows the speed and a running timer.
    const [expanded, set_expanded] = useState(false);

    useEffect(() => {
        if (!expanded) return;

        const onKeyDown = (e) => {
            if (e.key === 'Escape') set_expanded(false);
        };

        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [expanded]);

    // while a song is playing at normal speed, show that instead of the chosen speed
    const shownRate = musicOverride ? 1 : rate;

    // The timer counts real time, so what fits depends on the speed: only offer the choices that end before the episode.
    const timerCap = remainingRealSeconds(duration, time, rate);
    const timerChoices = TIMER_MINUTES.filter((minutes) => minutes * 60 <= timerCap);

    // the episode, the speed and a running timer: shown in the bar and again in the sheet
    const subLine = (
        <div className={isError ? styles.subError : styles.sub}>
            {isError ? (
                '無法播放此集數'
            ) : (
                <>
                    {current.episode}
                    <span className={styles.meta}>{shownRate}×</span>
                    {timerLeft !== null && (
                        <span className={styles.meta}>
                            <Icon.Stopwatch size={11} /> {formatTime(timerLeft)}
                        </span>
                    )}
                </>
            )}
        </div>
    );

    // used by both the bar and the sheet; they share `scrub`, so dragging in one moves the other
    const seekRow = (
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
    );

    return (
        <>
            <div className={`${styles.player} ${raised ? styles.raised : ''}`} role="region" aria-label="播放器">
                <div className={styles.top}>
                    <div className={styles.text}>
                        <div className={styles.title}>{current.programName}</div>
                        {subLine}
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

                        <button
                            type="button"
                            className={styles.iconBtn}
                            onClick={() => set_expanded((open) => !open)}
                            aria-haspopup="dialog"
                            aria-expanded={expanded}
                            aria-controls="mini-player-settings"
                            aria-label="展開播放器"
                            title="展開播放器"
                        >
                            <Icon.ChevronUp size={18} />
                        </button>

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

                {seekRow}
            </div>

            {/* PLAYER SHEET: always mounted, so it can slide up and down (same as the download manager) */}
            <div className={expanded ? styles.backdropOpen : styles.backdrop} onClick={() => set_expanded(false)} />
            <div
                className={expanded ? styles.sheetOpen : styles.sheet}
                id="mini-player-settings"
                role="dialog"
                aria-modal="true"
                aria-label="播放器"
            >
                <div className={styles.sheetHeader}>
                    <div className={styles.sheetText}>
                        <div className={styles.sheetTitle}>{current.programName}</div>
                        {subLine}
                    </div>
                    <div className={styles.sheetBtns}>
                        <button
                            type="button"
                            className={styles.sheetClose}
                            onClick={() => set_expanded(false)}
                            aria-label="收起播放器"
                            title="收起"
                        >
                            <Icon.ChevronDown size={20} />
                        </button>
                        <button
                            type="button"
                            className={styles.sheetClose}
                            onClick={onClose}
                            aria-label="關閉播放器"
                            title="關閉播放器"
                        >
                            <Icon.XLg size={18} />
                        </button>
                    </div>
                </div>

                <div className={styles.sheetBody}>
                    {seekRow}

                    <div className={styles.bigControls}>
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
                    </div>

                    <div className={styles.section}>
                        <div className={styles.sectionHead}>播放速度</div>
                        <div className={styles.chips} role="radiogroup" aria-label="播放速度">
                            {PLAYBACK_RATES.map((value) => (
                                <button
                                    key={value}
                                    type="button"
                                    role="radio"
                                    aria-checked={value === rate}
                                    className={`${styles.chip} ${value === rate ? styles.chipOn : ''}`}
                                    onClick={() => onRate(value)}
                                >
                                    {value === 1 ? '正常' : `${value}×`}
                                </button>
                            ))}
                        </div>

                        <button
                            type="button"
                            role="switch"
                            aria-checked={autoNormal}
                            className={`${styles.toggle} ${autoNormal ? styles.toggleOn : ''}`}
                            onClick={() => onAutoNormal(!autoNormal)}
                        >
                            <span>播音樂時自動變回正常速度</span>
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
                                        <span className={`${styles.musicDot} ${musicNow ? styles.musicDotOn : ''}`} />
                                        {musicNow ? '偵測到音樂' : '偵測到說話'}
                                        {musicScore !== null && (
                                            <span className={styles.musicScore}> {Math.round(musicScore * 100)}</span>
                                        )}
                                    </>
                                )}
                            </div>
                        )}
                    </div>

                    <div className={styles.section}>
                        <div className={styles.sectionHead}>停止計時器</div>

                        {timerLeft !== null ? (
                            <div className={styles.timerRunning}>
                                <span>
                                    <Icon.Stopwatch size={14} /> {formatTime(timerLeft)} 後暫停
                                </span>
                                <button type="button" className={styles.timerCancel} onClick={() => onTimer(null)}>
                                    取消
                                </button>
                            </div>
                        ) : timerChoices.length > 0 ? (
                            <div className={styles.chips}>
                                {timerChoices.map((minutes) => (
                                    <button
                                        key={minutes}
                                        type="button"
                                        className={styles.chip}
                                        onClick={() => onTimer(minutes)}
                                    >
                                        {minutes} 分鐘
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <div className={styles.timerNote}>
                                {duration ? '此集剩餘時間少於 5 分鐘' : '載入完成後才可設定'}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
};

export default MiniPlayer;
