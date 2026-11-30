'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
    downloadSegments, getSegmentUrls, saveEpisode, getFileName,
    pickSaveFile, pickSaveFolder, canStreamToDisk,
    isAbortError, isTaskActive, MAX_RETRIES,
} from './DownloadUtil';
import { putSegment, getSegment, getStoredIndexes, saveMeta, loadMeta, loadAllMeta, clearTask } from './SegmentStore';
import DownloadManager from '../components/DownloadManager';

// Lives in the root layout, above every page, so downloads keep running while the user navigates.
//
// task = { key, channel, program, programName, episode, status, progress, retryAttempt, retryMax }
// status: 'queued' | 'preparing' | 'downloading' | 'retrying' | 'merging'   (active)
//         'error'  : failed after all retries - downloaded segments are kept, so retrying resumes
//         'paused' : left over from before a reload - waits for the user to resume
//
// Segments are stored in IndexedDB as they arrive (not in RAM), which is what makes resuming after a
// reload possible and lets the final file be written out piece by piece.

// At most this many downloads run at the same time; the rest wait in a queue and start
// automatically as soon as a slot is free.
export const MAX_CONCURRENT_DOWNLOADS = 3;

// unfinished downloads older than this are thrown away instead of offered for resuming
const STALE_MS = 3 * 24 * 60 * 60 * 1000;

const DownloadContext = createContext(null);

export function getTaskKey(channel, program, episode)
{
    return `${channel}/${program}/${episode}`;
}

export const DownloadProvider = ({ children }) =>
{
    const [tasks, set_tasks] = useState({});
    const [askLocation, set_askLocation] = useState(false);
    const [supportsPicker, set_supportsPicker] = useState(false);

    const controllersRef = useRef({});   // key -> AbortController, for queued AND running downloads
    const targetsRef = useRef({});       // key -> where to save (file / folder handle), or nothing
    const queueRef = useRef([]);         // waiting downloads: { key, abortController, info }
    const runningCountRef = useRef(0);
    const hasActiveRef = useRef(false);

    hasActiveRef.current = Object.values(tasks).some(isTaskActive);

    // setting + browser support (read after mount so the server and first client render match)
    useEffect(() =>
    {
        set_supportsPicker(canStreamToDisk());
        try { set_askLocation(localStorage.getItem('askSaveLocation') === '1'); } catch { }
    }, []);

    function changeAskLocation(value)
    {
        set_askLocation(value);
        try { localStorage.setItem('askSaveLocation', value ? '1' : '0'); } catch { }
    }

    // downloads that were interrupted by a reload / closed tab come back as 'paused'
    useEffect(() =>
    {
        let cancelled = false;

        (async () =>
        {
            const restored = {};

            for (const meta of await loadAllMeta())
            {
                if (Date.now() - (meta.savedAt || 0) > STALE_MS)
                {
                    await clearTask(meta.key);
                    continue;
                }

                const stored = await getStoredIndexes(meta.key);

                restored[meta.key] = {
                    key: meta.key,
                    channel: meta.channel,
                    program: meta.program,
                    programName: meta.programName,
                    episode: meta.episode,
                    status: 'paused',
                    progress: Math.floor(stored.size * 100 / meta.segmentUrls.length),
                    retryAttempt: 0,
                    retryMax: MAX_RETRIES,
                };
            }

            if (!cancelled && Object.keys(restored).length > 0)
                set_tasks((prev) => ({ ...restored, ...prev }));
        })();

        return () => { cancelled = true; };
    }, []);

    // Reloading or closing the tab stops running downloads: the browser asks the user to confirm.
    // (The wording of that prompt is fixed by the browser.)
    useEffect(() =>
    {
        const onBeforeUnload = (e) =>
        {
            if (!hasActiveRef.current) return;
            e.preventDefault();
            e.returnValue = '';
        };

        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, []);

    function isDownloading(key)
    {
        const controller = controllersRef.current[key];
        return !!controller && !controller.signal.aborted;
    }

    // Starts queued downloads until every slot is taken.
    function pump()
    {
        while (runningCountRef.current < MAX_CONCURRENT_DOWNLOADS && queueRef.current.length > 0)
        {
            const entry = queueRef.current.shift();

            // cancelled (or replaced) while waiting
            if (controllersRef.current[entry.key] !== entry.abortController || entry.abortController.signal.aborted)
                continue;

            runningCountRef.current++;
            runDownload(entry).finally(() =>
            {
                runningCountRef.current--;
                pump();
            });
        }
    }

    async function runDownload({ key, abortController, info, target })
    {
        const { channel, program, programName, episode } = info;

        // Updates are ignored once this download was cancelled/replaced, so a late
        // callback from an old download can never bring a removed task back.
        const isCurrent = () => controllersRef.current[key] === abortController && !abortController.signal.aborted;
        const updateTask = (patch) =>
        {
            if (!isCurrent()) return;
            set_tasks((prev) => prev[key] ? { ...prev, [key]: { ...prev[key], ...patch } } : prev);
        };

        updateTask({ status: 'preparing' });

        const onRetry = (attempt, max) => updateTask({ status: 'retrying', retryAttempt: attempt, retryMax: max });
        const onProgress = (progress) => updateTask({ status: 'downloading', progress, retryAttempt: 0 });

        let failed = false;

        try
        {
            // an unfinished download of this episode (retry / resume) already knows its segment list
            let segmentUrls = (await loadMeta(key))?.segmentUrls;

            if (!segmentUrls)
            {
                segmentUrls = await getSegmentUrls(abortController, channel, program, episode, onRetry);
                await saveMeta({ key, channel, program, programName, episode, segmentUrls, savedAt: Date.now() });
            }

            // segments already stored (earlier attempt, or before a reload) are not downloaded again
            const stored = await getStoredIndexes(key);
            updateTask({ status: 'downloading', retryAttempt: 0, progress: Math.floor(stored.size * 100 / segmentUrls.length) });

            await downloadSegments(abortController, channel, program, episode, segmentUrls, {
                shouldSkip: (index) => stored.has(index),
                onSegment: (index, blob) => putSegment(key, index, blob),
                onProgress,
                onRetry,
            });

            if (isCurrent())
            {
                updateTask({ status: 'merging', progress: 100 });

                await saveEpisode({
                    count: segmentUrls.length,
                    getSegment: (index) => getSegment(key, index),
                    fileName: getFileName(programName, episode),
                    target,
                }, () => !isCurrent());
            }
        }
        catch (error)
        {
            if (isAbortError(error))
            {
                console.log('Download cancelled:', key);
            }
            else
            {
                console.error('Download error:', error);
                failed = true;
            }
        }

        delete targetsRef.current[key];

        // cancelled, or a newer download of the same episode owns the state now
        if (controllersRef.current[key] !== abortController)
        {
            // cancelled: drop what is still stored (a late segment may have been written after the cancel)
            if (!controllersRef.current[key]) await clearTask(key);
            return;
        }

        delete controllersRef.current[key];

        if (!failed) await clearTask(key);   // on failure the segments stay, so a retry resumes

        set_tasks((prev) =>
        {
            if (!prev[key]) return prev;

            const newState = { ...prev };
            if (failed)
                newState[key] = { ...prev[key], status: 'error' };
            else
                delete newState[key];
            return newState;
        });
    }

    function enqueue(item, target)
    {
        const { channel, program, programName, episode } = item;
        const key = getTaskKey(channel, program, episode);

        // already queued or downloading: ignore (failed / paused ones are not running, so they can start)
        if (isDownloading(key)) return;

        const abortController = new AbortController();
        controllersRef.current[key] = abortController;
        targetsRef.current[key] = target;

        set_tasks((prev) => ({
            ...prev,
            [key]: {
                key,
                channel,
                program,
                programName,
                episode,
                status: 'queued',
                progress: prev[key]?.progress ?? 0,
                retryAttempt: 0,
                retryMax: MAX_RETRIES,
            },
        }));

        queueRef.current.push({ key, abortController, info: { channel, program, programName, episode }, target });
        pump();
    }

    // items: [{ channel, program, programName, episode }]. Also used to retry / resume a task.
    // When "ask where to save" is on (Chrome / Edge): one item -> save dialog, several -> one folder.
    // Call it straight from a click handler: the browser only allows those dialogs right after a click.
    async function startDownloads(items)
    {
        const fresh = items.filter((item) => !isDownloading(getTaskKey(item.channel, item.program, item.episode)));
        if (fresh.length === 0) return;

        let target = null;

        if (askLocation && supportsPicker)
        {
            target = fresh.length === 1
                ? await pickSaveFile(getFileName(fresh[0].programName, fresh[0].episode))
                : await pickSaveFolder();

            if (target?.cancelled) return;
        }

        fresh.forEach((item) => enqueue(item, target));
    }

    function startDownload(item)
    {
        return startDownloads([item]);
    }

    // Removes a task and everything stored for it (cancel a running one, or dismiss a failed / paused one).
    function cancelDownload(key)
    {
        // Abort the axios requests (and any retry wait) immediately.
        // A queued download is skipped by pump(); a running one frees its slot when it unwinds.
        controllersRef.current[key]?.abort();
        delete controllersRef.current[key];
        delete targetsRef.current[key];

        set_tasks((prev) =>
        {
            if (!prev[key]) return prev;
            const newState = { ...prev };
            delete newState[key];
            return newState;
        });

        clearTask(key);
    }

    // retry a failed task / resume a paused one
    function resumeDownload(key)
    {
        const task = tasks[key];
        if (task) return startDownloads([task]);
    }

    const value = { tasks, startDownload, startDownloads, cancelDownload, resumeDownload };

    return (
        <DownloadContext.Provider value={value}>
            {children}
            {/* keeps the end of every page scrollable above the fixed task bar */}
            {Object.keys(tasks).length > 0 && <div aria-hidden="true" style={{ height: 100 }} />}
            <DownloadManager
                tasks={tasks}
                onCancel={cancelDownload}
                onResume={resumeDownload}
                supportsPicker={supportsPicker}
                askLocation={askLocation}
                onChangeAskLocation={changeAskLocation}
            />
        </DownloadContext.Provider>
    );
};

export const useDownloads = () => useContext(DownloadContext);
