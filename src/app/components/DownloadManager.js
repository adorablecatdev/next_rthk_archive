import { useEffect, useState } from 'react';
import * as Icon from 'react-bootstrap-icons';
import { isTaskActive } from '../utilities/DownloadUtil';
import styles from './styles/DownloadManager.module.css';

// task = { key, programName, episode, status, progress, retryAttempt, retryMax }
// status: 'queued' | 'preparing' | 'downloading' | 'retrying' | 'merging' | 'error' | 'paused'

function statusText(task) {
    switch (task.status) {
        case 'queued':
            return '排隊等候中…';
        case 'preparing':
            return '準備中…';
        case 'downloading':
            return `下載中 ${task.progress}%`;
        case 'retrying':
            return `連線失敗，重試中 (${task.retryAttempt}/${task.retryMax})`;
        case 'merging':
            return '儲存檔案中…';
        case 'error':
            return `下載失敗 (已完成 ${task.progress}%)，可重試並繼續`;
        case 'paused':
            return `已暫停 (已完成 ${task.progress}%)，按 ▶ 繼續`;
        default:
            return '';
    }
}

const DownloadManager = ({ tasks, onCancel, onResume, supportsPicker, askLocation, onChangeAskLocation }) => {
    const [open, setOpen] = useState(false);

    const list = Object.values(tasks);
    const activeList = list.filter(isTaskActive);
    const restList = list.filter((task) => !isTaskActive(task)); // failed or paused
    const failedCount = list.filter((task) => task.status === 'error').length;
    const pausedCount = list.filter((task) => task.status === 'paused').length;
    const queuedCount = activeList.filter((task) => task.status === 'queued').length;
    const runningCount = activeList.length - queuedCount;

    const totalProgress =
        activeList.length > 0
            ? Math.floor(activeList.reduce((sum, task) => sum + task.progress, 0) / activeList.length)
            : 0;

    // close the sheet when there is nothing left to show
    useEffect(() => {
        if (list.length === 0) setOpen(false);
    }, [list.length]);

    if (list.length === 0) return null;

    let summary;
    if (activeList.length > 0) summary = `${runningCount} 個下載進行中`;
    else if (pausedCount > 0) summary = `${pausedCount} 個下載已暫停`;
    else summary = '下載失敗';

    return (
        <div>
            {/* TASK BAR */}
            <button type="button" className={styles.taskBar} onClick={() => setOpen(true)} aria-label="查看下載項目">
                <span className={styles.taskBarInfo}>
                    <Icon.Download size={18} className={styles.taskBarIcon} />
                    <span className={styles.taskBarText}>
                        {summary}
                        {queuedCount > 0 && ` · ${queuedCount} 個排隊中`}
                        {activeList.length > 0 && pausedCount > 0 && ` · ${pausedCount} 個已暫停`}
                        {(activeList.length > 0 || pausedCount > 0) && failedCount > 0 && ` · ${failedCount} 個失敗`}
                    </span>
                    {activeList.length > 0 && <span className={styles.taskBarPercent}>{totalProgress}%</span>}
                    <Icon.ChevronUp size={16} className={styles.taskBarChevron} />
                </span>
                <span className={styles.taskBarTrack}>
                    <span className={styles.taskBarFill} style={{ width: `${totalProgress}%` }} />
                </span>
            </button>

            {/* BOTTOM SHEET */}
            <div className={open ? styles.backdropOpen : styles.backdrop} onClick={() => setOpen(false)} />
            <div className={open ? styles.sheetOpen : styles.sheet}>
                <div className={styles.sheetHeader}>
                    <div className={styles.sheetTitle}>下載項目 ({list.length})</div>
                    <button
                        type="button"
                        className={styles.sheetClose}
                        onClick={() => setOpen(false)}
                        aria-label="關閉"
                    >
                        <Icon.XLg size={18} />
                    </button>
                </div>

                <div className={styles.sheetBody}>
                    {[...activeList, ...restList].map((task) => {
                        const isRest = !isTaskActive(task);
                        const isError = task.status === 'error';

                        return (
                            <div key={task.key} className={styles.taskItem}>
                                <div className={styles.taskItemTop}>
                                    <div className={styles.taskItemName}>
                                        <div className={styles.taskItemProgram}>{task.programName}</div>
                                        <div className={styles.taskItemEpisode}>{task.episode}</div>
                                    </div>

                                    <div className={styles.taskItemBtns}>
                                        {isRest && (
                                            <button
                                                type="button"
                                                className={styles.taskItemBtnPrimary}
                                                title={isError ? '重試' : '繼續'}
                                                aria-label={isError ? '重試' : '繼續'}
                                                onClick={() => onResume(task.key)}
                                            >
                                                {isError ? (
                                                    <Icon.ArrowClockwise size={18} />
                                                ) : (
                                                    <Icon.PlayFill size={20} />
                                                )}
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className={styles.taskItemBtn}
                                            title={isRest ? '移除' : '取消下載'}
                                            aria-label={isRest ? '移除' : '取消下載'}
                                            onClick={() => onCancel(task.key)}
                                        >
                                            {isRest ? <Icon.Trash size={18} /> : <Icon.XLg size={16} />}
                                        </button>
                                    </div>
                                </div>

                                <div className={styles.taskItemTrack}>
                                    <div
                                        className={isError ? styles.taskItemFillError : styles.taskItemFill}
                                        style={{ width: `${task.progress}%` }}
                                    />
                                </div>

                                <div className={isError ? styles.taskItemStatusError : styles.taskItemStatus}>
                                    {statusText(task)}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {supportsPicker && (
                    <label className={styles.sheetOption}>
                        <input
                            type="checkbox"
                            checked={askLocation}
                            onChange={(e) => onChangeAskLocation(e.target.checked)}
                        />
                        <span>下載前選擇儲存位置</span>
                    </label>
                )}
            </div>
        </div>
    );
};

export default DownloadManager;
