'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import * as Icons from 'react-bootstrap-icons';
import Navigation from '../../components/Navigation';
import EpisodeItem from '../../components/EpisodeItem';
import styles from './style.module.css';
import { getStorageItem, setStorageItem } from '../../utilities/LocalStorage';
import { BOOKMARKS_KEY, EPISODE_BOOKMARKS_KEY } from '../../utilities/Bookmarks';
import { useDownloads } from '../../utilities/DownloadContext';
import { usePlayer } from '../../utilities/PlayerContext';
import { buildHistoryGroups, formatClock, formatDayLabel } from '../../utilities/PlaybackHistory';
import { loadAllPrograms } from '../../utilities/ProgramSearch';
import { episodeHref } from '../../utilities/Routes';
import { useTheme } from '@/app/utilities/ThemeContext';

// the same shape the episode list saves (see Bookmarks.js)
function toEpisodeBookmark({ channel, program, programName, episode }) {
    return { channel, program, programName, episode, createdAt: Date.now() };
}

const History = ({}) => {
    const { theme, toggleTheme } = useTheme();
    const { tasks: downloadTasks, startDownload } = useDownloads();
    const { current: playing, status: playStatus, progress, historyReady, play, clearHistory } = usePlayer();

    const [episodeBookmarks, set_episodeBookmarks] = useState({});
    const [names, set_names] = useState({}); // folder -> { title, producer }, for entries saved without a program name
    const [confirmClear, set_confirmClear] = useState(false);

    useEffect(() => {
        let cancelled = false;

        async function loadNames() {
            const [bookmarks, saved] = await Promise.all([
                getStorageItem(BOOKMARKS_KEY),
                getStorageItem(EPISODE_BOOKMARKS_KEY),
            ]);
            if (cancelled) return;
            set_episodeBookmarks(saved);

            // the program bookmarks are free to read; the full program list is only a fallback (cached for a day)
            const found = {};
            for (const [folder, bookmark] of Object.entries(bookmarks)) {
                found[folder] = { title: bookmark.title, producer: bookmark.producer };
            }
            set_names(found);

            try {
                const programs = await loadAllPrograms();
                if (cancelled) return;

                const all = {};
                for (const program of programs)
                    all[program.folder] = { title: program.title, producer: program.producer };
                set_names({ ...all, ...found });
            } catch {
                // offline and nothing cached: the folder name is shown instead
            }
        }

        loadNames();
        return () => {
            cancelled = true;
        };
    }, []);

    const groups = useMemo(() => buildHistoryGroups(progress, names), [progress, names]);
    const total = groups.reduce((sum, group) => sum + group.items.length, 0);
    const hasItems = historyReady && total > 0;

    async function toggleEpisodeBookmark(item) {
        const next = { ...episodeBookmarks };

        if (item.key in next) delete next[item.key];
        else next[item.key] = toEpisodeBookmark(item);

        set_episodeBookmarks(next);
        await setStorageItem(EPISODE_BOOKMARKS_KEY, next);
    }

    function onClear() {
        clearHistory();
        set_confirmClear(false);
    }

    return (
        <>
            <Navigation currentLocation={'history'} theme={theme} toggleTheme={toggleTheme} />

            <main className="app-main">
                <div className="app-pageHead">
                    <div>
                        <h1 className="app-pageTitle">收聽記錄</h1>
                        {hasItems && <p className="app-pageSub">共 {total} 集</p>}
                    </div>

                    {hasItems &&
                        (confirmClear ? (
                            <div className={styles.clearRow}>
                                <span className={styles.clearText}>會一併清除續播位置</span>
                                <button
                                    type="button"
                                    className="ui-btn ui-btn-sm"
                                    onClick={() => set_confirmClear(false)}
                                >
                                    取消
                                </button>
                                <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={onClear}>
                                    確定清除
                                </button>
                            </div>
                        ) : (
                            <button type="button" className="ui-btn ui-btn-sm" onClick={() => set_confirmClear(true)}>
                                <Icons.Trash size={16} />
                                清除記錄
                            </button>
                        ))}
                </div>

                {hasItems &&
                    groups.map((group) => (
                        <section key={group.day} className="app-fadeIn" aria-label={formatDayLabel(group.day)}>
                            <div className={styles.dayHeader} role="heading" aria-level={2}>
                                <span className={styles.dayLabel}>{formatDayLabel(group.day)}</span>
                                <span className={styles.dayCount}>{group.items.length} 集</span>
                            </div>

                            <div className="app-grid" style={{ marginBottom: '12px' }}>
                                {group.items.map((item) => {
                                    const isThisPlaying = playing?.key === item.key;

                                    return (
                                        <Fragment key={item.key}>
                                            <EpisodeItem
                                                episode={item.episode}
                                                programName={item.programName}
                                                programHref={episodeHref({
                                                    channel: item.channel,
                                                    folder: item.program,
                                                    title: item.programName,
                                                    producer: item.producer,
                                                })}
                                                note={`${formatClock(item.updatedAt)} ${item.progress.done ? '已聽完' : ''}`}
                                                task={downloadTasks[item.key]}
                                                progress={item.progress}
                                                isPlaying={isThisPlaying && playStatus === 'playing'}
                                                isPlayLoading={isThisPlaying && playStatus === 'loading'}
                                                isBookmarked={item.key in episodeBookmarks}
                                                onToggleBookmark={() => toggleEpisodeBookmark(item)}
                                                onClickPlay={() =>
                                                    play({
                                                        channel: item.channel,
                                                        program: item.program,
                                                        programName: item.programName,
                                                        episode: item.episode,
                                                    })
                                                }
                                                onClickDownload={() =>
                                                    startDownload({
                                                        channel: item.channel,
                                                        program: item.program,
                                                        programName: item.programName,
                                                        episode: item.episode,
                                                    })
                                                }
                                            />
                                        </Fragment>
                                    );
                                })}
                            </div>
                        </section>
                    ))}

                {historyReady && total === 0 && (
                    <div className={`${styles.empty} app-fadeIn`}>
                        <Icons.ClockHistory size={48} className={styles.emptyIcon} />
                        <div className={styles.emptyText}>未有收聽記錄</div>
                        <Link href="/pages/selectProgram" className="ui-btn ui-btn-primary">
                            瀏覽節目
                        </Link>
                    </div>
                )}
            </main>
        </>
    );
};

export default History;
