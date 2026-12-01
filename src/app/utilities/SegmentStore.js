import localforage from 'localforage';

// Keeps downloaded audio segments (and what is needed to resume a download) in IndexedDB, so that
//   - a download does not have to sit in RAM,
//   - a reload / crash does not lose what was already downloaded.
// If IndexedDB is unavailable or full, segments fall back to memory (no resume across reloads).

let idb = null;
const memory = new Map();

function db() {
    if (!idb) idb = localforage.createInstance({ name: 'rthk-downloads', storeName: 'segments' });
    return idb;
}

const segPrefix = (taskKey) => `seg:${taskKey}:`;
const segKey = (taskKey, index) => `${segPrefix(taskKey)}${index}`;
const metaKey = (taskKey) => `meta:${taskKey}`;

async function listKeys() {
    try {
        return await db().keys();
    } catch {
        return [];
    }
}

export async function putSegment(taskKey, index, blob) {
    const key = segKey(taskKey, index);
    try {
        await db().setItem(key, blob);
        memory.delete(key);
    } catch (error) {
        console.warn('IndexedDB write failed, keeping the segment in memory:', error?.message);
        memory.set(key, blob);
    }
}

export async function getSegment(taskKey, index) {
    const key = segKey(taskKey, index);
    if (memory.has(key)) return memory.get(key);

    try {
        return await db().getItem(key);
    } catch {
        return null;
    }
}

// Indexes of the segments that are already stored for this task.
export async function getStoredIndexes(taskKey) {
    const prefix = segPrefix(taskKey);
    const indexes = new Set();

    for (const key of [...(await listKeys()), ...memory.keys()]) {
        if (!key.startsWith(prefix)) continue;
        const index = Number(key.slice(prefix.length));
        if (Number.isInteger(index)) indexes.add(index);
    }

    return indexes;
}

// meta = { key, channel, program, programName, episode, segmentUrls }
export async function saveMeta(meta) {
    try {
        await db().setItem(metaKey(meta.key), meta);
    } catch {
        memory.set(metaKey(meta.key), meta);
    }
}

export async function loadMeta(taskKey) {
    if (memory.has(metaKey(taskKey))) return memory.get(metaKey(taskKey));

    try {
        return await db().getItem(metaKey(taskKey));
    } catch {
        return null;
    }
}

// Every unfinished download that survived a reload.
export async function loadAllMeta() {
    const metas = [];

    for (const key of await listKeys()) {
        if (!key.startsWith('meta:')) continue;
        try {
            const meta = await db().getItem(key);
            if (meta?.key && Array.isArray(meta.segmentUrls)) metas.push(meta);
        } catch {}
    }

    return metas;
}

// Removes everything stored for a task (segments + meta).
export async function clearTask(taskKey) {
    const prefix = segPrefix(taskKey);
    const wanted = [metaKey(taskKey)];

    for (const key of await listKeys()) if (key.startsWith(prefix)) wanted.push(key);

    for (const key of [...memory.keys()]) if (key.startsWith(prefix) || key === metaKey(taskKey)) memory.delete(key);

    for (const key of wanted) {
        try {
            await db().removeItem(key);
        } catch {}
    }
}
