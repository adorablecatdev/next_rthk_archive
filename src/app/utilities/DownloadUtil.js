import axios from 'axios';

const MAX_RETRIES = 10;
const RETRY_DELAY_MS = 5000;

function isAbortError(error) {
    return error?.name === 'CanceledError' || error?.name === 'AbortError' || error?.code === 'ERR_CANCELED';
}

// Wait for `ms`, but reject immediately with an AbortError if the signal is aborted.
function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(new DOMException('Aborted', 'AbortError'));
            return;
        }

        const onAbort = () => {
            clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
        };

        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            resolve();
        }, ms);

        signal?.addEventListener('abort', onAbort, { once: true });
    });
}

// Run `task`. If it fails, wait RETRY_DELAY_MS and try again, up to MAX_RETRIES retries
// (so at most MAX_RETRIES + 1 attempts). Cancelling never retries.
// onRetry(attempt, maxRetries, error) is called before each wait.
async function withRetry(task, signal, onRetry) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await task();
        } catch (error) {
            if (isAbortError(error) || signal?.aborted) throw error;
            if (attempt >= MAX_RETRIES) throw error;

            console.warn(`Attempt ${attempt + 1} failed, retrying in ${RETRY_DELAY_MS / 1000}s:`, error.message);
            if (onRetry) onRetry(attempt + 1, MAX_RETRIES, error);

            await sleep(RETRY_DELAY_MS, signal);
        }
    }
}

// queued / preparing / downloading / retrying / merging count as active; 'error' and 'paused' do not.
function isTaskActive(task) {
    return !!task && task.status !== 'error' && task.status !== 'paused';
}

// Throws when it still fails after all retries (or when cancelled).
async function getSegmentUrls(abortController, station, program, episode, onRetry) {
    const url = `https://rthkaod2022.akamaized.net/m4a/radio/archive/${station}/${program}/m4a/${episode.replaceAll('-', '')}.m4a/index_0_a.m3u8?`;

    return withRetry(
        async () => {
            const response = await axios.get(url, {
                signal: abortController.signal,
            });

            const segmentUrls = response.data
                .toString()
                .split('\n')
                .map((line) => line.trim())
                .filter((line) => line.startsWith('segment'));

            // an empty playlist means we got a bad response, treat it as a failure so it is retried
            if (segmentUrls.length === 0) throw new Error('No segments found in playlist');

            return segmentUrls;
        },
        abortController.signal,
        onRetry
    );
}

// Downloads the segments one by one. Each segment is retried on its own, so an interruption in the
// middle resumes at the failed segment instead of starting over. A segment is handed to
// `onSegment(index, blob)` (which stores it) instead of being kept here.
// Throws when a segment still fails after all retries.
//   shouldSkip(index) -> true for segments that are already stored (resume)
async function downloadSegments(
    abortController,
    station,
    program,
    episode,
    segmentUrls,
    { shouldSkip, onSegment, onProgress, onRetry }
) {
    for (let i = 0; i < segmentUrls.length; i++) {
        if (abortController.signal.aborted) break;

        if (!shouldSkip?.(i)) {
            const url = `https://rthkaod2022.akamaized.net/m4a/radio/archive/${station}/${program}/m4a/${episode.replaceAll('-', '')}.m4a/${segmentUrls[i]}`;

            const blob = await withRetry(
                async () => {
                    const response = await axios.get(url, {
                        responseType: 'blob',
                        signal: abortController.signal,
                    });
                    return response.data;
                },
                abortController.signal,
                onRetry
            );

            await onSegment(i, blob);
        }

        if (onProgress) onProgress(Math.floor(((i + 1) * 100) / segmentUrls.length));
    }
}

// ---------- saving the finished file ----------

function getFileName(programName, episode) {
    // characters that are not allowed in file names
    const safeName = `${programName} ${episode}`
        .replace(/[\\/:*?"<>|]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return `${safeName}.ts`;
}

// File System Access API (Chrome / Edge desktop + Android): lets us write straight to the
// user's disk. Other browsers get a normal browser download instead.
function canStreamToDisk() {
    return typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';
}

function canPickFolder() {
    return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

// Must be called straight from a click handler (the browser requires a user gesture).
// Returns { type: 'file', handle }, { cancelled: true } when the user closes the dialog,
// or null when it cannot be used (the caller then falls back to a normal download).
async function pickSaveFile(suggestedName) {
    if (!canStreamToDisk()) return null;

    try {
        const handle = await window.showSaveFilePicker({
            suggestedName,
            types: [{ description: 'MPEG-TS 音訊', accept: { 'video/mp2t': ['.ts'] } }],
        });
        return { type: 'file', handle };
    } catch (error) {
        if (error?.name === 'AbortError') return { cancelled: true };
        console.warn('Save dialog failed, using a normal download:', error);
        return null;
    }
}

// Same, but one folder for a whole batch of episodes.
async function pickSaveFolder() {
    if (!canPickFolder()) return null;

    try {
        const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
        return { type: 'dir', handle };
    } catch (error) {
        if (error?.name === 'AbortError') return { cancelled: true };
        console.warn('Folder dialog failed, using normal downloads:', error);
        return null;
    }
}

// Writes the stored segments out as one file.
//   getSegment(i) -> Blob (one at a time, so the whole file is never in memory when streaming)
//   target        -> from pickSaveFile / pickSaveFolder, or null for a normal browser download
async function saveEpisode({ count, getSegment, fileName, target }, isCancelled) {
    let writable = null;

    if (target) {
        try {
            const fileHandle =
                target.type === 'dir' ? await target.handle.getFileHandle(fileName, { create: true }) : target.handle;
            writable = await fileHandle.createWritable();
        } catch (error) {
            // e.g. permission was lost: still deliver the file as a normal download
            console.warn('Cannot write to the chosen location, using a normal download:', error);
        }
    }

    if (writable) {
        try {
            for (let i = 0; i < count; i++) {
                if (isCancelled?.()) throw new DOMException('Aborted', 'AbortError');

                const blob = await getSegment(i);
                if (!blob) throw new Error(`Segment ${i} is missing`);
                await writable.write(blob);
            }
            await writable.close();
        } catch (error) {
            try {
                await writable.abort();
            } catch {}
            throw error;
        }
        return;
    }

    // normal browser download. The blobs come from IndexedDB, so they are file-backed, not RAM.
    const parts = [];
    for (let i = 0; i < count; i++) {
        const blob = await getSegment(i);
        if (!blob) throw new Error(`Segment ${i} is missing`);
        parts.push(blob);
    }

    const mergedBlob = new Blob(parts, { type: 'video/mp2t' });
    const downloadUrl = URL.createObjectURL(mergedBlob);
    const downloadLink = document.createElement('a');
    downloadLink.href = downloadUrl;
    downloadLink.download = fileName;
    downloadLink.click();

    // give the browser time to start the download before freeing the blob
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 60000);
}

export {
    getSegmentUrls,
    downloadSegments,
    saveEpisode,
    getFileName,
    pickSaveFile,
    pickSaveFolder,
    canStreamToDisk,
    canPickFolder,
    isAbortError,
    isTaskActive,
    MAX_RETRIES,
    RETRY_DELAY_MS,
};
