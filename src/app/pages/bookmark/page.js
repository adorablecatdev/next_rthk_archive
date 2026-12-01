'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import Navigation from '../../components/Navigation';
import ProgramItem from '../../components/ProgramItem';
import EpisodeItem from '../../components/EpisodeItem';
import SortableItem from '../../components/SortableItem';
import styles from './style.module.css';
import { getStorageItem, setStorageItem } from '../../utilities/LocalStorage';
import { getChannelName } from '../../utilities/Channels';
import { findLatestEpisode, getSeenEpisodes } from '../../utilities/EpisodeCheck';
import {
    BOOKMARKS_KEY,
    EPISODE_BOOKMARKS_KEY,
    ORDER_KEY,
    applyVisibleOrder,
    buildBookmarkItems,
} from '../../utilities/Bookmarks';
import { getTaskKey, useDownloads } from '../../utilities/DownloadContext';
import { usePlayer } from '../../utilities/PlayerContext';
import { episodeHref } from '../../utilities/Routes';
import { useTheme } from '@/app/utilities/ThemeContext';
import * as Icons from 'react-bootstrap-icons';

const TABS = [
    { id: 'all', label: '全部' },
    { id: 'program', label: '節目' },
    { id: 'episode', label: '集數' },
];

const EMPTY_TEXT = {
    all: '沒有收藏',
    program: '沒有收藏節目',
    episode: '沒有收藏集數',
};

const Bookmark = ({}) => {
    const { theme, toggleTheme } = useTheme();
    const [isReady, set_isReady] = useState(false);
    const [bookmarks, set_bookmarks] = useState({});
    const [episodeBookmarks, set_episodeBookmarks] = useState({});
    const [order, set_order] = useState([]);
    const [newFolders, set_newFolders] = useState({}); // { [folder]: true } -> has an unseen episode

    const [tab, set_tab] = useState('all');
    const [editMode, set_editMode] = useState(false);

    const { tasks: downloadTasks, startDownload } = useDownloads();
    const { current: playing, status: playStatus, progress: playProgress, play } = usePlayer();

    // Dragging only exists in edit mode (it is not even mounted otherwise), so browsing, scrolling and
    // tapping on a phone can never move a card by accident.
    // Mouse / touch drag starts from the grip after a small move; the keyboard picks a card up with Space
    // and moves it with the arrow keys.
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    );

    async function initialize() {
        const new_bookmarks = await getStorageItem(BOOKMARKS_KEY);
        const new_episodeBookmarks = await getStorageItem(EPISODE_BOOKMARKS_KEY);
        const saved_order = await getStorageItem(ORDER_KEY);

        set_bookmarks(new_bookmarks);
        set_episodeBookmarks(new_episodeBookmarks);
        set_order(Array.isArray(saved_order) ? saved_order : []);
        set_isReady(true);

        checkNewEpisodes(Object.values(new_bookmarks));
    }

    // For every bookmarked program: is there an episode newer than the last one the user saw?
    // A program the user has never opened has no "last seen" date, so it is not flagged.
    async function checkNewEpisodes(list) {
        const seen = await getSeenEpisodes();

        // a few at a time, so a long bookmark list does not fire dozens of requests at once
        const queue = list.filter((bookmark) => seen[bookmark.folder]);
        const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
            while (queue.length > 0) {
                const bookmark = queue.shift();
                const latest = await findLatestEpisode(bookmark.channel, bookmark.folder);

                if (latest && latest > seen[bookmark.folder])
                    set_newFolders((prev) => ({ ...prev, [bookmark.folder]: true }));
            }
        });

        await Promise.all(workers);
    }

    // runs once on mount; both functions above only use state setters and storage, so nothing here can go stale
    useEffect(() => {
        initialize();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // everything, in the user's order; the tabs only filter it
    const allItems = useMemo(
        () => buildBookmarkItems(bookmarks, episodeBookmarks, order),
        [bookmarks, episodeBookmarks, order]
    );

    const programCount = allItems.filter((item) => item.type === 'program').length;
    const episodeCount = allItems.length - programCount;
    const counts = { all: allItems.length, program: programCount, episode: episodeCount };

    const visibleItems = tab === 'all' ? allItems : allItems.filter((item) => item.type === tab);
    const visibleIds = visibleItems.map((item) => item.id);

    async function onDragEnd({ active, over }) {
        if (!over || active.id === over.id) return;

        const from = visibleIds.indexOf(active.id);
        const to = visibleIds.indexOf(over.id);
        if (from < 0 || to < 0) return;

        // on a filtered tab only the shown items change places; the hidden ones keep theirs
        const next = applyVisibleOrder(
            allItems.map((item) => item.id),
            visibleIds,
            arrayMove(visibleIds, from, to)
        );
        set_order(next);
        await setStorageItem(ORDER_KEY, next);
    }

    async function removeEpisodeBookmark(key) {
        const next = { ...episodeBookmarks };
        delete next[key];

        set_episodeBookmarks(next);
        await setStorageItem(EPISODE_BOOKMARKS_KEY, next);
    }

    function renderItem(item, handle) {
        if (item.type === 'program') {
            const bookmark = item.data;

            return (
                <ProgramItem
                    program={bookmark}
                    chip={getChannelName(bookmark.channel)}
                    isNew={!!newFolders[bookmark.folder]}
                    bookmarks={bookmarks}
                    set_bookmarks={set_bookmarks}
                    dragHandle={handle}
                />
            );
        }

        const { channel, program, programName, episode } = item.data;
        const key = getTaskKey(channel, program, episode);
        const isThisPlaying = playing?.key === key;

        return (
            <EpisodeItem
                episode={episode}
                programName={programName}
                programHref={episodeHref({
                    channel,
                    folder: program,
                    title: programName,
                    producer: bookmarks[program]?.producer,
                })}
                task={downloadTasks[key]}
                progress={playProgress[key]}
                isPlaying={isThisPlaying && playStatus === 'playing'}
                isPlayLoading={isThisPlaying && playStatus === 'loading'}
                isBookmarked={true}
                onToggleBookmark={() => removeEpisodeBookmark(key)}
                onClickPlay={() => play({ channel, program, programName, episode })}
                onClickDownload={() => startDownload({ channel, program, programName, episode })}
                dragHandle={handle}
            />
        );
    }

    const hasItems = isReady && allItems.length > 0;

    return (
        <>
            <Navigation currentLocation={'bookmark'} theme={theme} toggleTheme={toggleTheme} />

            <main className="app-main">
                <div className="app-pageHead">
                    <div>
                        <h1 className="app-pageTitle">收藏</h1>
                        {hasItems && (
                            <p className="app-pageSub">
                                {programCount > 0 && `${programCount} 個節目`}
                                {programCount > 0 && episodeCount > 0 && '、'}
                                {episodeCount > 0 && `${episodeCount} 集`}
                            </p>
                        )}
                    </div>

                    {hasItems && (
                        <button
                            type="button"
                            className={`ui-btn ui-btn-sm ${editMode ? 'ui-btn-primary' : ''}`}
                            onClick={() => set_editMode((on) => !on)}
                            aria-pressed={editMode}
                        >
                            {editMode ? <Icons.CheckLg size={16} /> : <Icons.ArrowDownUp size={16} />}
                            {editMode ? '完成' : '排序'}
                        </button>
                    )}
                </div>

                {hasItems && (
                    <div className={styles.tabs} role="tablist" aria-label="收藏類別">
                        {TABS.map(({ id, label }) => (
                            <button
                                key={id}
                                type="button"
                                role="tab"
                                aria-selected={tab === id}
                                className={`${styles.tab} ${tab === id ? styles.tabOn : ''}`}
                                onClick={() => set_tab(id)}
                            >
                                {label}
                                <span className={styles.tabCount}>{counts[id]}</span>
                            </button>
                        ))}
                    </div>
                )}

                {hasItems && editMode && visibleItems.length > 1 && (
                    <p className={styles.editHint}>
                        {tab === 'all' ? '拖曳左邊的 ⋮⋮ 調整次序' : '拖曳左邊的 ⋮⋮ 調整次序（只移動此頁籤的項目）'}
                    </p>
                )}

                {/* edit mode: sortable cards. Otherwise plain cards, without any drag handling */}
                {hasItems && visibleItems.length > 0 && editMode && (
                    <DndContext
                        id="bookmark-list"
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={onDragEnd}
                    >
                        <SortableContext items={visibleIds} strategy={rectSortingStrategy}>
                            <div className="app-grid">
                                {visibleItems.map((item) => (
                                    <SortableItem key={item.id} id={item.id}>
                                        {(handle) => renderItem(item, handle)}
                                    </SortableItem>
                                ))}
                            </div>
                        </SortableContext>
                    </DndContext>
                )}

                {hasItems && visibleItems.length > 0 && !editMode && (
                    <div className="app-grid app-fadeIn">
                        {visibleItems.map((item) => (
                            <Fragment key={item.id}>{renderItem(item, undefined)}</Fragment>
                        ))}
                    </div>
                )}

                {isReady && visibleItems.length === 0 && (
                    <div className={`${styles.empty} app-fadeIn`}>
                        <Icons.BookmarkX size={48} className={styles.emptyIcon} />
                        <div className={styles.emptyText}>{EMPTY_TEXT[tab]}</div>
                        {tab === 'episode' ? (
                            <button type="button" className="ui-btn" onClick={() => set_tab('all')}>
                                查看全部
                            </button>
                        ) : (
                            <Link href="/pages/selectProgram" className="ui-btn ui-btn-primary">
                                瀏覽節目
                            </Link>
                        )}
                    </div>
                )}
            </main>
        </>
    );
};

export default Bookmark;
