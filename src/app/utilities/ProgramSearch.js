import axios from 'axios';
import localforage from 'localforage';

// Client side of the program search: load the full list once, then filter it locally.
// Layers: the CDN caches /api/getAllPrograms, and the browser keeps its own copy for a day,
// so most searches never touch the network.

const CACHE_KEY = 'allPrograms';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

let memory = null; // survives page changes inside the app

async function readCache() {
    try {
        return await localforage.getItem(CACHE_KEY);
    } catch {
        return null;
    }
}

export async function loadAllPrograms() {
    if (memory && Date.now() - memory.savedAt < MAX_AGE_MS) return memory.programs;

    const cached = await readCache();
    if (cached?.programs && Date.now() - cached.savedAt < MAX_AGE_MS) {
        memory = cached;
        return cached.programs;
    }

    try {
        const response = await axios.get('/api/getAllPrograms', { timeout: 30000 });
        const programs = response?.data?.result;
        if (!Array.isArray(programs) || programs.length === 0) throw new Error('Empty program list');

        memory = { programs, savedAt: Date.now() };
        try {
            await localforage.setItem(CACHE_KEY, memory);
        } catch {}

        return programs;
    } catch (error) {
        // offline / RTHK down: an out-of-date list is still better than no search
        if (cached?.programs) {
            memory = cached;
            return cached.programs;
        }
        throw error;
    }
}

function normalize(text) {
    return (text ?? '').toString().toLowerCase().replace(/\s+/g, '');
}

// Every word of the query must appear in the title or the presenter (spaces ignored).
export function searchPrograms(programs, query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];

    return programs.filter((program) => {
        const haystack = normalize(`${program.title}${program.producer}`);
        return words.every((word) => haystack.includes(word));
    });
}
