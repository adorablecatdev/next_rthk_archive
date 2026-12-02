import styles from './styles/EpisodeItem.module.css';
import * as Icon from 'react-bootstrap-icons';
import Link from 'next/link';
import { isTaskActive } from '../utilities/DownloadUtil';
import DragHandle from './DragHandle';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

// '2026-11-29' -> '星期日'
function getWeekday(episode) {
    const [year, month, day] = episode.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return isNaN(date.getTime()) ? '' : `星期${WEEKDAYS[date.getDay()]}`;
}

// task: the download task for this episode (see DownloadManager), or undefined.
// While a task is active the download button is disabled; progress and cancelling live in the
// download manager. A failed / paused task leaves the button enabled so the user can retry / resume.
const RING_RADIUS = 17.5;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

// progress: saved playback position for this episode ({ time, duration, done }), or undefined.
// programName / programHref: given in the bookmark list, where tiles of different programs are mixed.
// note: a short extra line after the weekday (the play history uses it for "收聽於 14:32").
// isBookmarked / onToggleBookmark: the bookmark button (hidden when no handler is given).
// dragHandle: given in the bookmark list's edit mode; the tile then only shows the grip, the info and the bookmark button.
const EpisodeItem = ({
    episode,
    task,
    isNew,
    note,
    progress,
    programName,
    programHref,
    isPlaying,
    isPlayLoading,
    isBookmarked,
    onToggleBookmark,
    dragHandle,
    selectMode,
    isSelected,
    onClickDownload,
    onClickPlay,
    onToggleSelect,
}) => {
    const isDownloading = isTaskActive(task);

    const isDone = !!progress?.done;
    const hasProgress = !!progress && !isDone && progress.time >= 5 && progress.duration > 0;
    const fraction = hasProgress ? Math.min(progress.time / progress.duration, 1) : 0;
    const playLabel = isPlaying ? '暫停' : hasProgress ? '繼續收聽' : '收聽';
    const downloadLabel = !isDownloading ? (task ? '繼續' : '下載') : task.status === 'queued' ? '排隊中' : '下載中';

    if (selectMode) {
        return (
            <button
                type="button"
                className={`${styles.card} ${styles.selectCard} ${isSelected ? styles.selectCardOn : ''}`}
                onClick={onToggleSelect}
                disabled={isDownloading}
                aria-pressed={isSelected}
            >
                <span className={styles.checkbox}>{isSelected && <Icon.CheckLg size={16} />}</span>
                <span className={styles.info}>
                    <span className={styles.date}>{episode}</span>
                    <span className={styles.weekday}>{isDownloading ? '下載中' : getWeekday(episode)}</span>
                </span>
            </button>
        );
    }

    const bookmarkLabel = isBookmarked ? '取消收藏此集' : '收藏此集';

    const bookmarkButton = onToggleBookmark && (
        <button
            type="button"
            className={`${styles.bookmarkBtn} ${isBookmarked ? styles.bookmarkBtnActive : ''}`}
            onClick={onToggleBookmark}
            title={bookmarkLabel}
            aria-label={`${bookmarkLabel} ${episode}`}
            aria-pressed={!!isBookmarked}
        >
            {isBookmarked ? <Icon.BookmarkFill size={20} /> : <Icon.Bookmark size={20} />}
        </button>
    );

    return (
        <div className={`${styles.card} ${dragHandle ? styles.cardWithHandle : ''}`}>
            {dragHandle && <DragHandle handle={dragHandle} label={`${programName || ''} ${episode}`} />}

            <div className={styles.info}>
                {programName &&
                    (programHref && !dragHandle ? (
                        <Link href={programHref} className={styles.programLink}>
                            {programName}
                        </Link>
                    ) : (
                        <span className={styles.programName}>{programName}</span>
                    ))}
                <span className={styles.date}>
                    {episode}
                    {isNew && <span className={styles.newBadge}>新</span>}
                </span>
                <span className={styles.weekday}>
                    {getWeekday(episode)}
                    {note && ` · ${note}`}
                </span>
            </div>

            {/* edit mode: only the bookmark button is left, so the tile is easy to grab and drop */}
            <div className={styles.actions}>
                {!dragHandle && (
                    <>
                        <span className={styles.playWrap}>
                            <button
                                type="button"
                                className={`${styles.playBtn} ${isPlaying ? styles.playBtnOn : ''}`}
                                onClick={onClickPlay}
                                title={playLabel}
                                aria-label={`${playLabel} ${episode}`}
                            >
                                {isPlayLoading ? (
                                    <span className={styles.spinner} />
                                ) : isPlaying ? (
                                    <Icon.PauseFill size={18} />
                                ) : (
                                    <Icon.PlayFill size={20} />
                                )}
                            </button>

                            {hasProgress && (
                                <svg className={styles.ring} viewBox="0 0 38 38" aria-hidden="true">
                                    <circle className={styles.ringTrack} cx="19" cy="19" r={RING_RADIUS} />
                                    <circle
                                        className={styles.ringFill}
                                        cx="19"
                                        cy="19"
                                        r={RING_RADIUS}
                                        strokeDasharray={RING_LENGTH}
                                        strokeDashoffset={RING_LENGTH * (1 - fraction)}
                                    />
                                </svg>
                            )}
                        </span>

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
                    </>
                )}

                {bookmarkButton}
            </div>
        </div>
    );
};

export default EpisodeItem;
