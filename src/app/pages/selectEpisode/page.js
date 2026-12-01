'use client';

import axios from 'axios';
import { Fragment, Suspense, useEffect, useRef, useState } from 'react';
import { getDateBeforeDays } from '../../utilities/DateTime';
import { useDownloads, getTaskKey } from '../../utilities/DownloadContext';
import { usePlayer } from '../../utilities/PlayerContext';
import { isValidChannel, isValidFolder, readEpisodeParams } from '../../utilities/Routes';
import { getSeenEpisodes, markEpisodeSeen } from '../../utilities/EpisodeCheck';
import Loading from '../../components/Loading';
import styles from './style.module.css';
import Link from 'next/link';
import Navigation from '../../components/Navigation';
import EpisodeItem from '../../components/EpisodeItem';
import LoadMoreButton from '../../components/LoadMoreButton';
import Error from '../../components/Error';
import { useSearchParams } from 'next/navigation';
import { useTheme } from '@/app/utilities/ThemeContext';
import * as Icon from 'react-bootstrap-icons';
import { getStorageItem, setStorageItem } from '@/app/utilities/LocalStorage';
import { getChannelName } from '@/app/utilities/Channels';
import { BOOKMARKS_KEY, EPISODE_BOOKMARKS_KEY } from '@/app/utilities/Bookmarks';

// '2026-11' -> '2026年11月'
function formatMonth(month) {
    const [year, monthNumber] = month.split('-');
    return `${year}年${Number(monthNumber)}月`;
}

const SelectEpisode = ({}) => {
    const searchParams = useSearchParams();

    const [channel, set_channel] = useState('');
    const [programName, set_programName] = useState('');
    const [program, set_program] = useState('');
    const [producer, set_producer] = useState('');

    const [episodes, setEpisodes] = useState([]);
    const [daysBefore, setDaysBefore] = useState(0);
    const [hasMore, setHasMore] = useState(true);

    const [showContent, set_showContent] = useState(false);
    const [showLoading, set_showLoading] = useState(false);
    const [isLoading5, set_isLoading5] = useState(false);
    const [isLoading10, set_isLoading10] = useState(false);
    const isCancelLoadingRef = useRef(false);

    const [bookmarks, set_bookmarks] = useState({});
    const [episodeBookmarks, set_episodeBookmarks] = useState({});

    const { theme, toggleTheme } = useTheme();
    // downloads live in the app-level provider, so they keep running when this page is left
    const { tasks: downloadTasks, startDownload: startDownloadTask, startDownloads } = useDownloads();
    const { current: playing, status: playStatus, progress: playProgress, play } = usePlayer();

    // episodes newer than the last one the user saw for this program get a "new" badge
    const [lastSeen, set_lastSeen] = useState(null);

    // select several episodes and download them together
    const [selectMode, set_selectMode] = useState(false);
    const [selected, set_selected] = useState({});

    useEffect(() => {
        initialize();

        return () => {
            isCancelLoadingRef.current = true;
        };
    }, []);

    async function initialize() {
        await getEpisodeList(5);

        const new_bookmarks = await getStorageItem(BOOKMARKS_KEY);
        set_bookmarks(new_bookmarks);

        set_episodeBookmarks(await getStorageItem(EPISODE_BOOKMARKS_KEY));
    }

    async function checkUrl(url) {
        try {
            await axios.head(url, { validateStatus: (status) => status < 400, timeout: 500 });
            return true;
        } catch (error) {
            console.log('URL check error:', error.message);
            return false;
        }
    }

    async function getEpisodeList(getCount) {
        if (showLoading) return;

        set_showLoading(true);
        try {
            const {
                channel: new_channel,
                program: new_program,
                programName: new_programName,
                producer: new_producer,
            } = readEpisodeParams(searchParams);

            set_program(new_program);
            set_channel(new_channel);
            set_programName(new_programName);
            set_producer(new_producer);

            // the link may have been edited by hand: do not build CDN URLs from unexpected values
            if (!isValidChannel(new_channel) || !isValidFolder(new_program)) {
                setHasMore(false);
                return;
            }

            const new_episodes = [];
            let tryCount = 0;

            while (new_episodes.length < getCount) {
                if (isCancelLoadingRef.current === true) {
                    break;
                }

                // Create batch of 8 URLs to check simultaneously
                const urlChecks = [];
                for (let i = 0; i < 7; i++) {
                    const currentDate = getDateBeforeDays(daysBefore + tryCount + i);
                    const url = `https://rthkaod2022.akamaized.net/m4a/radio/archive/${new_channel}/${new_program}/m4a/${currentDate.replaceAll('-', '')}.m4a/index_0_a.m3u8`;
                    urlChecks.push({
                        url,
                        date: currentDate,
                        checkPromise: checkUrl(url),
                    });
                }

                // Check all URLs in parallel
                const results = await Promise.all(urlChecks.map((check) => check.checkPromise));

                // Process results
                results.forEach((valid, index) => {
                    if (valid && new_episodes.length < getCount) {
                        new_episodes.push(urlChecks[index].date);
                    }
                });

                tryCount += 7;
                // Break if we've tried too many times
                if (tryCount > 7 * getCount) {
                    // Arbitrary limit to prevent infinite loops
                    break;
                }
            }

            if (new_episodes.length === 0) {
                setHasMore(false);
            } else {
                const prevList = [...episodes];
                setEpisodes([...prevList, ...new_episodes]);
                setDaysBefore(daysBefore + tryCount);
            }
        } catch (error) {
            console.error('Error fetching episodes:', error);
            setHasMore(false);
        } finally {
            set_showLoading(false);
            set_showContent(true);
            set_isLoading5(false);
            set_isLoading10(false);
        }
    }

    // what was the newest episode the last time the user opened this program?
    useEffect(() => {
        if (!program) return;
        getSeenEpisodes().then((seen) => set_lastSeen(seen[program] ?? ''));
    }, [program]);

    // remember the newest episode, so its badge is gone on the next visit
    useEffect(() => {
        if (program && episodes.length > 0 && lastSeen !== null) markEpisodeSeen(program, episodes[0]);
    }, [program, episodes, lastSeen]);

    function playEpisode(episode) {
        play({ channel, program, programName, episode });
    }

    function toggleSelectMode() {
        set_selectMode((on) => !on);
        set_selected({});
    }

    function toggleSelected(episode) {
        set_selected((prev) => {
            const next = { ...prev };
            if (next[episode]) delete next[episode];
            else next[episode] = true;
            return next;
        });
    }

    const selectedList = Object.keys(selected);

    function downloadSelected() {
        if (selectedList.length === 0) return;

        // oldest first, so a series downloads in order
        const items = [...selectedList].sort().map((episode) => ({ channel, program, programName, episode }));
        startDownloads(items);

        set_selectMode(false);
        set_selected({});
    }

    function startDownload(episode) {
        startDownloadTask({ channel, program, programName, episode });
    }

    async function onClickBookmarkBtn() {
        const new_bookmarks = { ...bookmarks };

        if (program in new_bookmarks) delete new_bookmarks[program];
        else {
            new_bookmarks[program] = {
                channel: channel,
                title: programName,
                folder: program,
                producer: producer,
            };
        }

        set_bookmarks(new_bookmarks);

        await setStorageItem(BOOKMARKS_KEY, new_bookmarks);
    }

    async function toggleEpisodeBookmark(episode) {
        const key = getTaskKey(channel, program, episode);
        const next = { ...episodeBookmarks };

        if (key in next) delete next[key];
        else next[key] = { channel, program, programName, episode, createdAt: Date.now() };

        set_episodeBookmarks(next);
        await setStorageItem(EPISODE_BOOKMARKS_KEY, next);
    }

    const isBookmarked = program in bookmarks;

    return (
        <>
            <Navigation currentLocation={'selectProgram'} theme={theme} toggleTheme={toggleTheme} />
            <Loading showLoading={showLoading} />

            <main className="app-main">
                {/* PROGRAM DETAILS */}
                <div className={styles.programHeader}>
                    <Link
                        href={`/pages/selectProgram?channel=${encodeURIComponent(channel)}`}
                        className={styles.back}
                        aria-label="返回節目列表"
                    >
                        <Icon.ChevronLeft size={20} />
                    </Link>

                    <div className={styles.programText}>
                        <span className={styles.channel}>{getChannelName(channel)}</span>
                        <h1 className={styles.programName}>{programName}</h1>
                        {producer && <span className={styles.producer}>{producer}</span>}
                    </div>

                    <button
                        type="button"
                        className={`${styles.bookmarkBtn} ${isBookmarked ? styles.bookmarkBtnActive : ''}`}
                        onClick={onClickBookmarkBtn}
                        title={isBookmarked ? '取消收藏' : '收藏'}
                        aria-label={isBookmarked ? '取消收藏' : '收藏'}
                        aria-pressed={isBookmarked}
                    >
                        {isBookmarked ? <Icon.BookmarkFill size={22} /> : <Icon.Bookmark size={22} />}
                    </button>
                </div>

                {/* EPISODE LIST */}
                {episodes.length > 0 && (
                    <div className={styles.listBar}>
                        <span className={styles.listBarText}>
                            {selectMode ? `已選擇 ${selectedList.length} 集` : `共 ${episodes.length} 集`}
                        </span>

                        <div className={styles.listBarBtns}>
                            {selectMode && (
                                <button
                                    type="button"
                                    className="ui-btn ui-btn-primary ui-btn-sm"
                                    onClick={downloadSelected}
                                    disabled={selectedList.length === 0}
                                >
                                    <Icon.Download size={16} />
                                    下載所選
                                </button>
                            )}
                            <button type="button" className="ui-btn ui-btn-sm" onClick={toggleSelectMode}>
                                {selectMode ? '取消' : '多選下載'}
                            </button>
                        </div>
                    </div>
                )}

                {episodes.length > 0 && (
                    <div className={`${styles.episodeList} app-fadeIn`}>
                        {episodes.map((episode, index) => {
                            const taskKey = getTaskKey(channel, program, episode);
                            const isThisPlaying = playing?.key === taskKey;

                            // episodes are newest first, so a new month starts when the 'YYYY-MM' changes
                            const month = episode.slice(0, 7);
                            const startsMonth = index === 0 || episodes[index - 1].slice(0, 7) !== month;

                            return (
                                <Fragment key={episode}>
                                    {startsMonth && (
                                        <div className={styles.monthHeader} role="heading" aria-level={2}>
                                            <span className={styles.monthLabel}>{formatMonth(month)}</span>
                                        </div>
                                    )}

                                    <EpisodeItem
                                        episode={episode}
                                        task={downloadTasks[taskKey]}
                                        isNew={!!lastSeen && episode > lastSeen}
                                        progress={playProgress[taskKey]}
                                        isBookmarked={taskKey in episodeBookmarks}
                                        onToggleBookmark={() => toggleEpisodeBookmark(episode)}
                                        isPlaying={isThisPlaying && playStatus === 'playing'}
                                        isPlayLoading={isThisPlaying && playStatus === 'loading'}
                                        selectMode={selectMode}
                                        isSelected={!!selected[episode]}
                                        onClickDownload={() => startDownload(episode)}
                                        onClickPlay={() => playEpisode(episode)}
                                        onToggleSelect={() => toggleSelected(episode)}
                                    />
                                </Fragment>
                            );
                        })}
                    </div>
                )}

                {episodes.length > 0 && (hasMore || showLoading) && (
                    <div className="app-center">
                        <LoadMoreButton
                            text={'讀取更多 (5集)'}
                            onClick={() => {
                                if (showLoading == false) {
                                    getEpisodeList(5);
                                    set_isLoading5(true);
                                }
                            }}
                            isLoading={isLoading5}
                        />

                        <LoadMoreButton
                            text={'讀取更多 (10集)'}
                            onClick={() => {
                                if (showLoading == false) {
                                    getEpisodeList(10);
                                    set_isLoading10(true);
                                }
                            }}
                            isLoading={isLoading10}
                        />
                    </div>
                )}

                {showContent && !showLoading && episodes.length == 0 && <Error text={'找不到集數'} />}
            </main>
        </>
    );
};

const Com = ({}) => {
    return (
        <Suspense fallback={null}>
            <SelectEpisode />
        </Suspense>
    );
};
export default Com;
