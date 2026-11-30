"use client"

import { useEffect, useState } from "react";
import Link from "next/link";
import Navigation from "../../components/Navigation";
import ProgramItem from "../../components/ProgramItem";
import styles from "./style.module.css";
import { getStorageItem } from "../../utilities/LocalStorage";
import { getChannelName } from "../../utilities/Channels";
import { findLatestEpisode, getSeenEpisodes } from "../../utilities/EpisodeCheck";
import { useTheme } from "@/app/utilities/ThemeContext";
import * as Icons from "react-bootstrap-icons";

const Bookmark = ({ }) =>
{
    const { theme, toggleTheme } = useTheme();
    const [isReady, set_isReady] = useState(false);
    const [bookmarks, set_bookmarks] = useState({});
    const [newFolders, set_newFolders] = useState({});   // { [folder]: true } -> has an unseen episode

    useEffect(() =>
    {
        initialize();
    }, [])

    async function initialize()
    {
        const new_bookmarks = await getStorageItem('bookmarks');
        set_bookmarks(new_bookmarks);
        set_isReady(true);

        checkNewEpisodes(Object.values(new_bookmarks));
    }

    // For every bookmarked program: is there an episode newer than the last one the user saw?
    // A program the user has never opened has no "last seen" date, so it is not flagged.
    async function checkNewEpisodes(list)
    {
        const seen = await getSeenEpisodes();

        // a few at a time, so a long bookmark list does not fire dozens of requests at once
        const queue = list.filter((bookmark) => seen[bookmark.folder]);
        const workers = Array.from({ length: Math.min(3, queue.length) }, async () =>
        {
            while (queue.length > 0)
            {
                const bookmark = queue.shift();
                const latest = await findLatestEpisode(bookmark.channel, bookmark.folder);

                if (latest && latest > seen[bookmark.folder])
                    set_newFolders((prev) => ({ ...prev, [bookmark.folder]: true }));
            }
        });

        await Promise.all(workers);
    }

    const list = Object.values(bookmarks);

    return (
        <>
            <Navigation currentLocation={'bookmark'} theme={theme} toggleTheme={toggleTheme} />

            <main className="app-main">
                <div className="app-pageHead">
                    <div>
                        <h1 className="app-pageTitle">收藏節目</h1>
                        {isReady && list.length > 0 && <p className="app-pageSub">共 {list.length} 個節目</p>}
                    </div>
                </div>

                {isReady && list.length > 0 &&
                    <div className="app-grid app-fadeIn">
                        {list.map((bookmark) =>
                            <ProgramItem
                                key={bookmark.folder}
                                program={bookmark}
                                chip={getChannelName(bookmark.channel)}
                                isNew={!!newFolders[bookmark.folder]}
                                bookmarks={bookmarks}
                                set_bookmarks={set_bookmarks}
                            />
                        )}
                    </div>
                }

                {isReady && list.length === 0 &&
                    <div className={`${styles.empty} app-fadeIn`}>
                        <Icons.BookmarkX size={48} className={styles.emptyIcon} />
                        <div className={styles.emptyText}>沒有收藏節目</div>
                        <Link href="/pages/selectProgram" className="ui-btn ui-btn-primary">瀏覽節目</Link>
                    </div>
                }
            </main>
        </>
    )
}

export default Bookmark;
