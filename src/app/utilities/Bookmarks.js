// Bookmarks are kept in three places (see LocalStorage.js):
//
//   bookmarks         { [program folder]: { channel, title, folder, producer } }
//   episodeBookmarks  { [channel/program/episode]: { channel, program, programName, episode, createdAt } }
//   bookmarkOrder     [ 'p:<folder>' | 'e:<channel/program/episode>', ... ]   the user's own order
//
// The order is its own array because the two stores are objects (key order is not reliable, e.g.
// all-digit keys are always sorted numerically) and because programs and episodes share one list.

export const BOOKMARKS_KEY = 'bookmarks';
export const EPISODE_BOOKMARKS_KEY = 'episodeBookmarks';
export const ORDER_KEY = 'bookmarkOrder';

export const programItemId = (folder) => `p:${folder}`;
export const episodeItemId = (key) => `e:${key}`;

function normalizeOrder(order) {
    if (!Array.isArray(order)) return [];

    return (
        order
            .filter((id) => typeof id === 'string')
            // an order saved before episodes could be bookmarked holds bare program folders
            .map((id) => (/^[pe]:/.test(id) ? id : programItemId(id)))
    );
}

// Every bookmark as one list, in the user's order: [{ id, type: 'program' | 'episode', data }].
// Bookmarks that are not in the saved order yet (added since) come last: programs, then episodes oldest first.
export function buildBookmarkItems(bookmarks, episodeBookmarks, order) {
    const all = new Map();

    for (const [folder, data] of Object.entries(bookmarks)) {
        const id = programItemId(folder);
        all.set(id, { id, type: 'program', data });
    }

    for (const [key, data] of Object.entries(episodeBookmarks)) {
        const id = episodeItemId(key);
        all.set(id, { id, type: 'episode', data });
    }

    const placed = [];
    for (const id of normalizeOrder(order)) {
        const item = all.get(id);
        if (!item) continue; // removed since, or a duplicate

        placed.push(item);
        all.delete(id);
    }

    const rest = [...all.values()];
    const programs = rest.filter((item) => item.type === 'program');
    const episodes = rest
        .filter((item) => item.type === 'episode')
        .sort((a, b) => (a.data.createdAt || 0) - (b.data.createdAt || 0));

    return [...placed, ...programs, ...episodes];
}

// The user reordered only the items of one tab (`visibleIds`, now `nextVisibleIds`): put them back into the
// full order, taking exactly the slots the visible items had, so the items of other tabs do not move.
export function applyVisibleOrder(allIds, visibleIds, nextVisibleIds) {
    const visible = new Set(visibleIds);
    let index = 0;

    return allIds.map((id) => (visible.has(id) ? nextVisibleIds[index++] : id));
}
