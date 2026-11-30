import styles from "./styles/EpisodeItem.module.css";
import * as Icon from "react-bootstrap-icons";
import { isTaskActive } from "../utilities/DownloadUtil";

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

// '2026-11-29' -> '星期日'
function getWeekday(episode)
{
    const [year, month, day] = episode.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return isNaN(date.getTime()) ? '' : `星期${WEEKDAYS[date.getDay()]}`;
}

// task: the download task for this episode (see DownloadManager), or undefined.
// While a task is active the download button is disabled; progress and cancelling live in the
// download manager. A failed / paused task leaves the button enabled so the user can retry / resume.
const EpisodeItem = ({
    episode, task, isNew,
    isPlaying, isPlayLoading,
    selectMode, isSelected,
    onClickDownload, onClickPlay, onToggleSelect,
}) =>
{
    const isDownloading = isTaskActive(task);
    const downloadLabel = !isDownloading ? (task ? '繼續' : '下載') : (task.status === 'queued' ? '排隊中' : '下載中');

    if (selectMode)
    {
        return (
            <button
                type="button"
                className={`${styles.card} ${styles.selectCard} ${isSelected ? styles.selectCardOn : ''}`}
                onClick={onToggleSelect}
                disabled={isDownloading}
                aria-pressed={isSelected}
            >
                <span className={styles.checkbox}>
                    {isSelected && <Icon.CheckLg size={16} />}
                </span>
                <span className={styles.info}>
                    <span className={styles.date}>{episode}</span>
                    <span className={styles.weekday}>{isDownloading ? '下載中' : getWeekday(episode)}</span>
                </span>
            </button>
        );
    }

    return (
        <div className={styles.card}>
            <div className={styles.info}>
                <span className={styles.date}>
                    {episode}
                    {isNew && <span className={styles.newBadge}>新</span>}
                </span>
                <span className={styles.weekday}>{getWeekday(episode)}</span>
            </div>

            <div className={styles.actions}>
                <button
                    type="button"
                    className={`${styles.playBtn} ${isPlaying ? styles.playBtnOn : ''}`}
                    onClick={onClickPlay}
                    title={isPlaying ? '暫停' : '收聽'}
                    aria-label={`${isPlaying ? '暫停' : '收聽'} ${episode}`}
                >
                    {isPlayLoading
                        ? <span className={styles.spinner} />
                        : isPlaying ? <Icon.PauseFill size={18} /> : <Icon.PlayFill size={20} />}
                </button>

                <button
                    type="button"
                    className={styles.downloadBtn}
                    disabled={isDownloading}
                    onClick={onClickDownload}
                    aria-label={`${downloadLabel} ${episode}`}
                >
                    <Icon.Download size={16} />
                    <span>{downloadLabel}</span>
                </button>
            </div>
        </div>
    )
}

export default EpisodeItem;
