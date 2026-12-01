import styles from "./styles/ProgramItem.module.css";
import * as Icon from "react-bootstrap-icons";
import { setStorageItem } from "../utilities/LocalStorage";
import { episodeHref } from "../utilities/Routes";
import DragHandle from "./DragHandle";
import Link from "next/link";

// Shared by the program list and the bookmark list.
// `chip` is the small label shown above the title (latest date / channel name).
// `dragHandle`: only given in the bookmark list's edit mode, where the card can be reordered (see SortableItem).
const ProgramItem = ({ program, chip, isNew, bookmarks, set_bookmarks, dragHandle }) =>
{
    const isBookmarked = program?.folder in bookmarks;

    async function onClickBookmarkBtn(e)
    {
        e.stopPropagation();

        const new_bookmarks = { ...bookmarks };

        if (isBookmarked)
            delete new_bookmarks[program?.folder];
        else
        {
            new_bookmarks[program?.folder] = {
                channel: program?.channel,
                title: program?.title,
                folder: program?.folder,
                producer: program?.producer
            };
        }

        set_bookmarks(new_bookmarks);

        await setStorageItem('bookmarks', new_bookmarks);
    }

    return (
        <div className={styles.card}>
            {dragHandle && <DragHandle handle={dragHandle} label={program?.title} />}

            <Link className={`${styles.link} ${dragHandle ? styles.linkWithHandle : ''}`} href={episodeHref(program)}>
                <span className={styles.chipRow}>
                    {chip && <span className={styles.chip}>{chip}</span>}
                    {isNew && <span className={styles.newBadge}>有新集數</span>}
                </span>
                <span className={styles.name}>{program?.title || '-'}</span>
                <span className={styles.producer}>{program?.producer || '-'}</span>
            </Link>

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
    )
}

export default ProgramItem;
