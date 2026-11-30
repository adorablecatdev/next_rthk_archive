import { Spinner } from "react-bootstrap";
import * as Icon from "react-bootstrap-icons";
import styles from "./styles/MiniPlayer.module.css";

function formatTime(seconds)
{
    if (!isFinite(seconds) || seconds < 0) seconds = 0;

    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const mm = h > 0 ? String(m).padStart(2, '0') : String(m);

    return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

// `raised`: the download task bar is showing, so on mobile sit above it.
const MiniPlayer = ({ current, status, time, duration, raised, onToggle, onSeek, onSkip, onClose }) =>
{
    const isError = status === 'error';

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
                    <button type="button" className={styles.iconBtn} onClick={() => onSkip(-15)} aria-label="倒帶 15 秒" title="倒帶 15 秒">
                        <Icon.SkipBackwardFill size={18} />
                    </button>
                    <button type="button" className={styles.playBtn} onClick={onToggle} aria-label={status === 'playing' ? '暫停' : '播放'}>
                        {status === 'loading'
                            ? <Spinner animation="border" size="sm" />
                            : status === 'playing' ? <Icon.PauseFill size={22} /> : <Icon.PlayFill size={24} />}
                    </button>
                    <button type="button" className={styles.iconBtn} onClick={() => onSkip(15)} aria-label="快進 15 秒" title="快進 15 秒">
                        <Icon.SkipForwardFill size={18} />
                    </button>
                    <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="關閉播放器" title="關閉">
                        <Icon.XLg size={16} />
                    </button>
                </div>
            </div>

            <div className={styles.seekRow}>
                <span className={styles.time}>{formatTime(time)}</span>
                <input
                    type="range"
                    className={styles.seek}
                    min={0}
                    max={duration || 0}
                    step={1}
                    value={Math.min(time, duration || 0)}
                    disabled={!duration}
                    onChange={(e) => onSeek(Number(e.target.value))}
                    aria-label="播放進度"
                />
                <span className={styles.time}>{formatTime(duration)}</span>
            </div>
        </div>
    );
};

export default MiniPlayer;
