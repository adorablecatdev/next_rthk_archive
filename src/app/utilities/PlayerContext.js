'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import loadHls from './HlsLoader';
import { useDownloads } from './DownloadContext';
import { getStorageItem, setStorageItem } from './LocalStorage';
import { PLAYBACK_RATES, SKIP_SECONDS } from './PlayerFormat';
import { MAX_RETRIES, RETRY_DELAY_MS } from './DownloadUtil';
import MiniPlayer from '../components/MiniPlayer';

// App-level audio player: playback keeps going while the user browses other pages.
//
// current = { key, channel, program, programName, episode }
// status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'
// progress = { [key]: { time, duration, done, updatedAt } }  (saved in IndexedDB, see saveProgress)

const PlayerContext = createContext(null);

const RATE_STORAGE_KEY = 'playbackRate';
const PROGRESS_STORAGE_KEY = 'playbackProgress';

const SAVE_INTERVAL_MS = 5000;   // how often the position is written while playing
const DONE_MARGIN = 15;          // within this many seconds of the end counts as "finished"
const MIN_RESUME = 5;            // do not bother resuming from the first few seconds
const MAX_ENTRIES = 500;         // keep the saved history from growing forever

export function getPlaylistUrl(channel, program, episode)
{
    return `https://rthkaod2022.akamaized.net/m4a/radio/archive/${channel}/${program}/m4a/${episode.replaceAll('-', '')}.m4a/index_0_a.m3u8`;
}

export const PlayerProvider = ({ children }) =>
{
    const audioRef = useRef(null);
    const hlsRef = useRef(null);
    const loadTokenRef = useRef(0);

    // playback position saving
    const trackRef = useRef(null);            // key of the episode loaded in the <audio>
    const loadedRef = useRef(false);          // metadata of that episode is in, safe to read currentTime
    const pendingResumeRef = useRef(0);       // seconds to jump to once metadata is in
    const lastSaveRef = useRef(0);
    const progressRef = useRef({});

    // automatic retry (same policy as downloads): while it runs the status stays 'loading',
    // 'error' is only shown once every retry has failed
    const itemRef = useRef(null);             // the episode being played, needed to reload it
    const retryCountRef = useRef(0);
    const retryTimerRef = useRef(null);
    const retryingRef = useRef(false);        // a failure happened and playback has not resumed yet
    const retryAtRef = useRef(0);             // position to come back to
    const mediaRecoveredRef = useRef(false);  // hls.js recoverMediaError() already tried for this failure

    const [current, set_current] = useState(null);
    const [status, set_status] = useState('idle');
    const [time, set_time] = useState(0);
    const [duration, set_duration] = useState(0);
    const [rate, set_rate] = useState(1);
    const [progress, set_progress] = useState({});

    const { tasks } = useDownloads();
    const hasDownloadBar = Object.keys(tasks).length > 0;

    function destroyHls()
    {
        hlsRef.current?.destroy();
        hlsRef.current = null;
    }

    useEffect(() => () => destroyHls(), []);

    // restore the saved playback history and the last used speed
    useEffect(() =>
    {
        getStorageItem(PROGRESS_STORAGE_KEY).then((saved) =>
        {
            // anything saved while this was loading is newer than what was on disk
            progressRef.current = { ...saved, ...progressRef.current };
            set_progress(progressRef.current);
        });

        try
        {
            const savedRate = Number(localStorage.getItem(RATE_STORAGE_KEY));
            if (PLAYBACK_RATES.includes(savedRate)) applyRate(savedRate);
        }
        catch { }

        // the tab may be closed or backgrounded without a pause event
        const onHide = () => { if (document.visibilityState === 'hidden') saveProgress(); };
        document.addEventListener('visibilitychange', onHide);
        window.addEventListener('pagehide', saveProgress);
        return () =>
        {
            document.removeEventListener('visibilitychange', onHide);
            window.removeEventListener('pagehide', saveProgress);
        };
    }, []);

    // `defaultPlaybackRate` survives audio.load() when the next episode starts; `playbackRate` alone is reset
    function applyRate(next)
    {
        const audio = audioRef.current;
        if (audio)
        {
            audio.defaultPlaybackRate = next;
            audio.playbackRate = next;
        }
        set_rate(next);
    }

    function changeRate(next)
    {
        if (!PLAYBACK_RATES.includes(next)) return;
        applyRate(next);
        try { localStorage.setItem(RATE_STORAGE_KEY, String(next)); } catch { }
    }

    // Writes the position of the loaded episode. Does nothing until its metadata is in (and a resume
    // jump has been applied), otherwise the 0:00 of a freshly loaded episode would overwrite the saved spot.
    function saveProgress()
    {
        const audio = audioRef.current;
        const key = trackRef.current;
        if (!audio || !key || !loadedRef.current) return;

        const length = audio.duration;
        if (!isFinite(length) || length <= 0) return;

        lastSaveRef.current = Date.now();

        const position = audio.currentTime;
        const done = position >= length - DONE_MARGIN;

        let next = {
            ...progressRef.current,
            [key]: { time: done ? 0 : Math.floor(position), duration: Math.floor(length), done, updatedAt: Date.now() },
        };

        const keys = Object.keys(next);
        if (keys.length > MAX_ENTRIES)
        {
            keys.sort((a, b) => next[a].updatedAt - next[b].updatedAt);
            for (const oldKey of keys.slice(0, keys.length - MAX_ENTRIES)) delete next[oldKey];
        }

        progressRef.current = next;
        set_progress(next);
        setStorageItem(PROGRESS_STORAGE_KEY, next);
    }

    async function play(item)
    {
        const audio = audioRef.current;
        if (!audio) return;

        const key = `${item.channel}/${item.program}/${item.episode}`;

        // same episode: just toggle
        if (current?.key === key && status !== 'error')
        {
            toggle();
            return;
        }

        // remember where the previous episode was left
        saveProgress();

        // resume where the user left off, unless they already finished it
        const saved = progressRef.current[key];
        const resumeAt = saved && !saved.done && saved.time >= MIN_RESUME ? saved.time : 0;

        const token = ++loadTokenRef.current;
        resetRetry();
        destroyHls();
        audio.removeAttribute('src');
        audio.load();

        trackRef.current = key;
        loadedRef.current = false;
        pendingResumeRef.current = resumeAt;
        itemRef.current = { ...item, key };

        set_current({ ...item, key });
        set_status('loading');
        set_time(resumeAt);
        set_duration(0);

        startLoad(itemRef.current, token, resumeAt);
    }

    // Attaches the stream to the <audio> and starts it. Used for the first load and for every retry.
    async function startLoad(item, token, resumeAt)
    {
        const audio = audioRef.current;
        if (!audio || !item) return;

        const url = getPlaylistUrl(item.channel, item.program, item.episode);

        try
        {
            const Hls = await loadHls();
            if (token !== loadTokenRef.current) return;

            if (Hls?.isSupported())
            {
                // startPosition makes hls.js fetch the right part straight away (no blip of the opening)
                const hls = new Hls(resumeAt > 0 ? { startPosition: resumeAt } : {});
                hlsRef.current = hls;
                hls.on(Hls.Events.ERROR, (event, data) =>
                {
                    // non-fatal problems are handled by hls.js itself (it retries single segments)
                    if (!data.fatal || token !== loadTokenRef.current) return;

                    if (data.type === Hls.ErrorTypes.MEDIA_ERROR) handleMediaError(token);
                    else scheduleRetry(token);
                });
                hls.loadSource(url);
                hls.attachMedia(audio);
            }
            else if (audio.canPlayType('application/vnd.apple.mpegurl'))
            {
                audio.src = url;
            }
            else
            {
                // this browser cannot play HLS at all: retrying will not help
                retryingRef.current = false;
                set_status('error');
                return;
            }

            await audio.play();
        }
        catch (error)
        {
            if (token !== loadTokenRef.current) return;

            if (error?.name === 'NotAllowedError')
            {
                // the browser refused to start on its own: let the user press play
                retryingRef.current = false;
                set_status('paused');
            }
            else if (error?.name !== 'AbortError')
            {
                scheduleRetry(token);
            }
        }
    }

    function resetRetry()
    {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
        retryCountRef.current = 0;
        retryingRef.current = false;
        retryAtRef.current = 0;
        mediaRecoveredRef.current = false;
    }

    // Playback failed: wait RETRY_DELAY_MS, then load the episode again from where it stopped,
    // up to MAX_RETRIES times. The status stays 'loading' meanwhile; only the last failure shows 'error'.
    function scheduleRetry(token)
    {
        if (token !== loadTokenRef.current || !trackRef.current) return;
        if (retryTimerRef.current) return;   // already waiting for the next attempt

        const audio = audioRef.current;
        if (!audio) return;

        if (retryCountRef.current >= MAX_RETRIES)
        {
            retryingRef.current = false;
            destroyHls();
            set_status('error');
            return;
        }

        // where to come back to: the live position, or the not yet applied resume position if it never got going
        const resumeAt = loadedRef.current ? audio.currentTime : pendingResumeRef.current;

        saveProgress();

        retryCountRef.current++;
        retryingRef.current = true;
        retryAtRef.current = resumeAt;
        loadedRef.current = false;
        pendingResumeRef.current = resumeAt;
        console.warn(`Playback failed, retry ${retryCountRef.current}/${MAX_RETRIES} in ${RETRY_DELAY_MS / 1000}s`);

        set_status('loading');

        destroyHls();
        audio.removeAttribute('src');
        audio.load();

        retryTimerRef.current = setTimeout(() =>
        {
            retryTimerRef.current = null;
            if (token !== loadTokenRef.current) return;
            startLoad(itemRef.current, token, retryAtRef.current);
        }, RETRY_DELAY_MS);
    }

    // A decoding problem: first let hls.js try to recover in place, then fall back to a full reload.
    function handleMediaError(token)
    {
        if (token !== loadTokenRef.current || !trackRef.current || retryTimerRef.current) return;

        const hls = hlsRef.current;
        if (hls && !mediaRecoveredRef.current)
        {
            mediaRecoveredRef.current = true;
            hls.recoverMediaError();
            return;
        }

        scheduleRetry(token);
    }

    function toggle()
    {
        const audio = audioRef.current;
        if (!audio || !current) return;

        // failed after all retries: pressing play starts over
        if (status === 'error')
        {
            play(current);
            return;
        }

        // reconnecting: nothing to play or pause yet
        if (retryingRef.current) return;

        if (audio.paused) audio.play().catch(() => { });
        else audio.pause();
    }

    function seek(seconds)
    {
        const audio = audioRef.current;
        if (!audio || !isFinite(seconds)) return;
        const target = Math.max(0, Math.min(seconds, audio.duration || seconds));
        set_time(target); // show the new position now instead of waiting for the next timeupdate

        // while reconnecting there is nothing to seek in: remember it for the reload
        if (retryingRef.current)
        {
            retryAtRef.current = target;
            pendingResumeRef.current = target;
            return;
        }

        audio.currentTime = target;
    }

    function skip(delta)
    {
        const audio = audioRef.current;
        if (audio) seek(audio.currentTime + delta);
    }

    function stop()
    {
        saveProgress();
        trackRef.current = null;
        loadedRef.current = false;
        pendingResumeRef.current = 0;
        itemRef.current = null;
        resetRetry();

        loadTokenRef.current++;
        const audio = audioRef.current;
        destroyHls();
        if (audio)
        {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
        }
        set_current(null);
        set_status('idle');
        set_time(0);
        set_duration(0);
    }

    // lock screen / headset / keyboard media keys
    useEffect(() =>
    {
        if (!('mediaSession' in navigator)) return;

        if (!current)
        {
            navigator.mediaSession.metadata = null;
            return;
        }

        navigator.mediaSession.metadata = new MediaMetadata({
            title: `${current.programName} ${current.episode}`,
            artist: '香港電台',
            artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
        });

        const handlers = {
            play: () => audioRef.current?.play().catch(() => { }),
            pause: () => audioRef.current?.pause(),
            seekbackward: () => skip(-SKIP_SECONDS),
            seekforward: () => skip(SKIP_SECONDS),
        };

        for (const [action, handler] of Object.entries(handlers))
        {
            try { navigator.mediaSession.setActionHandler(action, handler); } catch { }
        }
    }, [current]);

    const audioEvents = {
        onLoadedMetadata: (e) =>
        {
            const audio = e.currentTarget;
            const resumeAt = pendingResumeRef.current;
            pendingResumeRef.current = 0;

            // hls.js normally starts at the right place already; this covers native HLS (Safari / iOS / Android)
            const fits = !isFinite(audio.duration) || resumeAt < audio.duration - DONE_MARGIN;
            if (resumeAt > 0 && fits && Math.abs(audio.currentTime - resumeAt) > 2) audio.currentTime = resumeAt;

            if (trackRef.current) loadedRef.current = true;
        },
        onPlaying: () =>
        {
            retryingRef.current = false;
            mediaRecoveredRef.current = false;
            set_status('playing');
        },
        onPause: () =>
        {
            // pausing caused by tearing the stream down for a retry is not a user pause
            if (retryingRef.current) return;

            set_status((s) => (s === 'error' || s === 'idle' ? s : 'paused'));
            saveProgress();
        },
        onWaiting: () => set_status((s) => (s === 'playing' ? 'loading' : s)),
        onEnded: () =>
        {
            set_status('paused');
            saveProgress();
        },
        onTimeUpdate: (e) =>
        {
            const position = e.currentTarget.currentTime;
            set_time(position);
            if (Date.now() - lastSaveRef.current >= SAVE_INTERVAL_MS) saveProgress();

            // it has been playing steadily again: a later failure gets a fresh set of retries
            if (retryCountRef.current > 0 && !retryingRef.current && position >= retryAtRef.current + 3)
                retryCountRef.current = 0;
        },
        onDurationChange: (e) =>
        {
            // keep the last known length while reconnecting, so the progress bar does not collapse
            const length = e.currentTarget.duration;
            if (isFinite(length)) set_duration(length);
            else if (!retryingRef.current) set_duration(0);
        },
        onError: () =>
        {
            // with hls.js the same failure arrives through its own ERROR event: handling both would skip its recovery
            if (hlsRef.current) return;
            handleMediaError(loadTokenRef.current);
        },
    };

    return (
        <PlayerContext.Provider value={{ current, status, progress, play, stop }}>
            {children}
            <audio ref={audioRef} preload="none" {...audioEvents} />
            {current && <div aria-hidden="true" style={{ height: 84 }} />}
            {current &&
                <MiniPlayer
                    current={current}
                    status={status}
                    time={time}
                    duration={duration}
                    rate={rate}
                    raised={hasDownloadBar}
                    onToggle={toggle}
                    onSeek={seek}
                    onSkip={skip}
                    onRate={changeRate}
                    onClose={stop}
                />
            }
        </PlayerContext.Provider>
    );
};

export const usePlayer = () => useContext(PlayerContext);
