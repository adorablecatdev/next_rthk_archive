'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import loadHls from './HlsLoader';
import { useDownloads } from './DownloadContext';
import { getStorageItem, setStorageItem } from './LocalStorage';
import { PLAYBACK_RATES, SKIP_SECONDS, remainingRealSeconds } from './PlayerFormat';
import { MAX_RETRIES, RETRY_DELAY_MS } from './DownloadUtil';
import { DEFAULT_SENSITIVITY, MusicDetector, SENSITIVITY_SCORES, extractFeatures } from './MusicDetector';
import MiniPlayer from '../components/MiniPlayer';

// App-level audio player: playback keeps going while the user browses other pages.
//
// current = { key, channel, program, programName, episode }
// status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'
// progress = { [key]: { time, duration, done, updatedAt, programName } }  (saved in IndexedDB, see saveProgress)
// It doubles as the play history: see PlaybackHistory.js and pages/history.

const PlayerContext = createContext(null);

const RATE_STORAGE_KEY = 'playbackRate';
const PROGRESS_STORAGE_KEY = 'playbackProgress';
const AUTO_NORMAL_STORAGE_KEY = 'musicAutoNormal';
const SENSITIVITY_STORAGE_KEY = 'musicSensitivity';

const SAVE_INTERVAL_MS = 5000; // how often the position is written while playing
const DONE_MARGIN = 15; // within this many seconds of the end counts as "finished"
const MIN_RESUME = 5; // do not bother resuming from the first few seconds
const MAX_ENTRIES = 500; // keep the saved history from growing forever

export function getPlaylistUrl(channel, program, episode) {
    return `https://rthkaod2022.akamaized.net/m4a/radio/archive/${channel}/${program}/m4a/${episode.replaceAll('-', '')}.m4a/index_0_a.m3u8`;
}

export const PlayerProvider = ({ children }) => {
    const audioRef = useRef(null);
    const hlsRef = useRef(null);
    const loadTokenRef = useRef(0);

    // playback position saving
    const trackRef = useRef(null); // key of the episode loaded in the <audio>
    const loadedRef = useRef(false); // metadata of that episode is in, safe to read currentTime
    const pendingResumeRef = useRef(0); // seconds to jump to once metadata is in
    const lastSaveRef = useRef(0);
    const progressRef = useRef({});

    // automatic retry (same policy as downloads): while it runs the status stays 'loading',
    // 'error' is only shown once every retry has failed
    const itemRef = useRef(null); // the episode being played, needed to reload it
    const retryCountRef = useRef(0);
    const retryTimerRef = useRef(null);
    const retryingRef = useRef(false); // a failure happened and playback has not resumed yet
    const retryAtRef = useRef(0); // position to come back to
    const mediaRecoveredRef = useRef(false); // hls.js recoverMediaError() already tried for this failure

    // EXPERIMENT "play music at normal speed" (see MusicDetector.js).
    // The user's speed is `userRateRef`; while music is detected the audio is temporarily played at 1x
    // (`overrideRef`) and goes back to the user's speed when the talking returns. The temporary 1x is never
    // saved, and a speed the user picks by hand always wins (`suppressRef`) until that music is over.
    const userRateRef = useRef(1);
    const autoRef = useRef(false); // the setting
    const overrideRef = useRef(false); // currently playing at 1x because of music
    const suppressRef = useRef(false); // the user chose a speed during this music: leave it alone
    const detectorRef = useRef(null);
    const tapRef = useRef(null); // { ctx, source, node, samples }: the Web Audio chain that listens
    const tapPromiseRef = useRef(null);
    const lastScoreRef = useRef(null);
    const sensitivityRef = useRef(DEFAULT_SENSITIVITY);

    // Stop timer: pauses the audio after a number of minutes of actual playing. It counts real time, but only while
    // audio is really playing (paused, buffering and reconnecting do not count). It is never saved: closing the
    // player, starting another episode, or the episode ending all throw it away.
    const timerMsRef = useRef(null); // milliseconds left, or null when no timer is set
    const timerTickRef = useRef(null); // performance.now() of the last count, null while audio is not playing

    const [current, set_current] = useState(null);
    const [status, set_status] = useState('idle');
    const [time, set_time] = useState(0);
    const [duration, set_duration] = useState(0);
    const [rate, set_rate] = useState(1);
    const [progress, set_progress] = useState({});
    const [historyReady, set_historyReady] = useState(false); // the saved progress has been read from storage

    const [autoNormal, set_autoNormal] = useState(false);
    const [sensitivity, set_sensitivity] = useState(DEFAULT_SENSITIVITY);
    const [musicSupport, set_musicSupport] = useState('unknown'); // 'unknown' | 'ok' | 'unsupported'
    const [musicNow, set_musicNow] = useState(false); // the detector currently hears music
    const [musicOverride, set_musicOverride] = useState(false); // ... and the speed is held at 1x because of it
    const [musicScore, set_musicScore] = useState(null); // 0 = talking ... 1 = music, for the experiment read-out
    const [timerLeft, set_timerLeft] = useState(null); // seconds until the stop timer pauses the audio, or null

    const { tasks } = useDownloads();
    const hasDownloadBar = Object.keys(tasks).length > 0;

    function destroyHls() {
        hlsRef.current?.destroy();
        hlsRef.current = null;
    }

    useEffect(() => () => destroyHls(), []);

    // Same as downloads: while something is playing, reloading or closing the page asks first, because it would stop
    // the audio. Paused, idle and failed players do not ask. (The wording of the prompt is fixed by the browser, and
    // moving between pages inside the app is not a reload, so playback carries on there without any prompt.)
    const isActiveRef = useRef(false);

    useEffect(() => {
        isActiveRef.current = status === 'playing' || status === 'loading';
    }, [status]);

    useEffect(() => {
        const onBeforeUnload = (e) => {
            if (!isActiveRef.current) return;
            e.preventDefault();
            e.returnValue = '';
        };

        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, []);

    // restore the saved playback history and the last used speed
    useEffect(() => {
        getStorageItem(PROGRESS_STORAGE_KEY).then((saved) => {
            // anything saved while this was loading is newer than what was on disk
            progressRef.current = { ...saved, ...progressRef.current };
            set_progress(progressRef.current);
            set_historyReady(true);
        });

        try {
            const savedRate = Number(localStorage.getItem(RATE_STORAGE_KEY));
            if (PLAYBACK_RATES.includes(savedRate)) applyRate(savedRate);

            const savedAuto = localStorage.getItem(AUTO_NORMAL_STORAGE_KEY) === '1';
            autoRef.current = savedAuto;
            set_autoNormal(savedAuto);

            const savedSensitivity = Number(localStorage.getItem(SENSITIVITY_STORAGE_KEY));
            if (
                Number.isInteger(savedSensitivity) &&
                savedSensitivity >= 1 &&
                savedSensitivity <= SENSITIVITY_SCORES.length
            ) {
                sensitivityRef.current = savedSensitivity;
                set_sensitivity(savedSensitivity);
            }
        } catch {}

        // the tab may be closed or backgrounded without a pause event
        const onHide = () => {
            if (document.visibilityState === 'hidden') saveProgress();
        };
        document.addEventListener('visibilitychange', onHide);
        window.addEventListener('pagehide', saveProgress);
        return () => {
            document.removeEventListener('visibilitychange', onHide);
            window.removeEventListener('pagehide', saveProgress);
        };
    }, []);

    // `defaultPlaybackRate` survives audio.load() when the next episode starts; `playbackRate` alone is reset
    function applyRate(next) {
        const audio = audioRef.current;
        userRateRef.current = next;
        if (audio) {
            audio.defaultPlaybackRate = next;
            if (!overrideRef.current) audio.playbackRate = next;
        }
        set_rate(next);
    }

    function changeRate(next) {
        if (!PLAYBACK_RATES.includes(next)) return;

        // the user decided: that ends a temporary 1x, and the detector leaves the speed alone until this music is over
        if (overrideRef.current) {
            overrideRef.current = false;
            set_musicOverride(false);
        }
        if (detectorRef.current?.state === 'music') suppressRef.current = true;

        applyRate(next);
        try {
            localStorage.setItem(RATE_STORAGE_KEY, String(next));
        } catch {}
    }

    // ---------- stop timer ----------

    function clearTimer() {
        timerMsRef.current = null;
        timerTickRef.current = null;
        set_timerLeft(null);
    }

    // `minutes` = null turns the timer off. A timer longer than what is left of the episode is shortened to it,
    // and one that would not even fit a minute is refused (the episode ends first anyway).
    function setTimer(minutes) {
        const audio = audioRef.current;
        if (minutes === null) {
            clearTimer();
            return;
        }
        if (!audio || !current || !Number.isFinite(minutes) || minutes <= 0) return;

        const cap = remainingRealSeconds(audio.duration, audio.currentTime, userRateRef.current);
        if (cap < 60) return;

        const ms = Math.min(minutes * 60, cap) * 1000;
        timerMsRef.current = ms;
        timerTickRef.current = audio.paused ? null : performance.now();
        set_timerLeft(Math.ceil(ms / 1000));
    }

    // called on every timeupdate: counts the real time since the last call, and pauses when it runs out
    function tickTimer(audio) {
        if (timerMsRef.current === null) return;

        const now = performance.now();
        const last = timerTickRef.current;
        timerTickRef.current = audio.paused ? null : now;
        if (last === null || audio.paused) return;

        // a long gap means the page was frozen, not that audio was playing, so do not count more than a few seconds
        let left = timerMsRef.current - Math.min(now - last, 5000);

        // never promise more than what is left of the episode (the user may have skipped ahead or sped up)
        // (skipped while the length is unknown, e.g. during a reload, so it cannot end the timer by mistake)
        if (isFinite(audio.duration) && audio.duration > 0) {
            left = Math.min(left, remainingRealSeconds(audio.duration, audio.currentTime, userRateRef.current) * 1000);
        }

        if (left <= 0) {
            clearTimer();
            audio.pause();
            return;
        }

        timerMsRef.current = left;
        set_timerLeft(Math.ceil(left / 1000));
    }

    // ---------- EXPERIMENT: music at normal speed ----------

    // back to the user's speed, and forget the detector's recent sound (new episode, retry, stop, or setting off)
    function resetMusicState({ keepMusic = false } = {}) {
        const audio = audioRef.current;

        if (overrideRef.current && audio) audio.playbackRate = userRateRef.current;
        overrideRef.current = false;
        suppressRef.current = false;
        set_musicOverride(false);

        if (!keepMusic) {
            detectorRef.current?.restart();
            set_musicNow(false);
            set_musicScore(null);
            lastScoreRef.current = null;
        }
    }

    function applyMusicState(state) {
        const audio = audioRef.current;
        if (!audio) return;

        if (state === 'music') {
            set_musicNow(true);
            if (suppressRef.current) return;

            if (userRateRef.current !== 1 && !overrideRef.current) {
                audio.playbackRate = 1;
                overrideRef.current = true;
                set_musicOverride(true);
            }
        } else {
            set_musicNow(false);
            suppressRef.current = false;

            if (overrideRef.current) {
                audio.playbackRate = userRateRef.current;
                overrideRef.current = false;
                set_musicOverride(false);
            }
        }
    }

    // one block of what is being played (about 40 ms)
    function handleTapFrame(samples) {
        const tap = tapRef.current;
        const audio = audioRef.current;
        const detector = detectorRef.current;
        if (!tap || !audio || !detector) return;

        tap.samples += samples.length;

        if (!autoRef.current || audio.paused || audio.seeking) return;

        detector.setRate(audio.playbackRate);
        const change = detector.push(extractFeatures(samples, tap.ctx.sampleRate), tap.samples / tap.ctx.sampleRate);

        if (detector.lastScore !== null) {
            const rounded = Math.round(detector.lastScore * 20) / 20;
            if (rounded !== lastScoreRef.current) {
                lastScoreRef.current = rounded;
                set_musicScore(rounded);
            }
        }

        if (change) applyMusicState(change.state);
    }

    // Sets up the Web Audio chain that listens to the player. Only possible when hls.js plays the stream (the
    // browser's own HLS player, as on iPhone, is cross-origin and Web Audio would mute it), so that case is
    // reported as unsupported and left completely alone.
    async function ensureTap() {
        const audio = audioRef.current;
        if (!audio) return false;

        if (!hlsRef.current) {
            set_musicSupport('unsupported');
            return false;
        }

        if (tapRef.current) {
            tapRef.current.ctx.resume().catch(() => {});
            set_musicSupport('ok');
            return true;
        }

        if (tapPromiseRef.current) return tapPromiseRef.current;

        tapPromiseRef.current = (async () => {
            try {
                const AudioContextClass = window.AudioContext || window.webkitAudioContext;
                if (!AudioContextClass || typeof AudioWorkletNode === 'undefined')
                    throw new Error('no Web Audio worklet');

                const ctx = new AudioContextClass();
                await ctx.resume();
                if (ctx.state !== 'running') {
                    ctx.close().catch(() => {});
                    throw new Error('the browser did not allow audio analysis yet');
                }

                await ctx.audioWorklet.addModule('/music-tap-worklet.js');

                // from here on nothing is awaited: the audio is only re-routed once the whole chain exists
                const source = ctx.createMediaElementSource(audio);
                const node = new AudioWorkletNode(ctx, 'music-tap');
                const mute = ctx.createGain();
                mute.gain.value = 0;

                node.port.onmessage = (event) => handleTapFrame(event.data);
                // once the audio goes through this context it must keep running, or the player would be silent
                ctx.onstatechange = () => {
                    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
                };
                source.connect(ctx.destination); // what the user hears
                source.connect(node); // what is analysed
                node.connect(mute);
                mute.connect(ctx.destination); // keeps the analyser running; silent

                if (!detectorRef.current) {
                    detectorRef.current = new MusicDetector();
                    detectorRef.current.setSensitivity(sensitivityRef.current);
                }
                tapRef.current = { ctx, source, node, samples: 0 };
                set_musicSupport('ok');
                return true;
            } catch (error) {
                console.warn('Music detection is not available:', error);
                set_musicSupport('unsupported');
                return false;
            } finally {
                tapPromiseRef.current = null;
            }
        })();

        return tapPromiseRef.current;
    }

    // takes effect on the next decision, without restarting the detector
    function changeSensitivity(level) {
        if (!Number.isInteger(level) || level < 1 || level > SENSITIVITY_SCORES.length) return;

        sensitivityRef.current = level;
        set_sensitivity(level);
        detectorRef.current?.setSensitivity(level);
        try {
            localStorage.setItem(SENSITIVITY_STORAGE_KEY, String(level));
        } catch {}
    }

    function changeAutoNormal(enabled) {
        autoRef.current = enabled;
        set_autoNormal(enabled);
        try {
            localStorage.setItem(AUTO_NORMAL_STORAGE_KEY, enabled ? '1' : '0');
        } catch {}

        if (!enabled) {
            resetMusicState();
            return;
        }

        // this runs inside the user's tap, which is what lets the browser start audio analysis
        const audio = audioRef.current;
        if (audio && !audio.paused) ensureTap();
    }

    // Writes the position of the loaded episode. Does nothing until its metadata is in (and a resume
    // jump has been applied), otherwise the 0:00 of a freshly loaded episode would overwrite the saved spot.
    function saveProgress() {
        const audio = audioRef.current;
        const key = trackRef.current;
        if (!audio || !key || !loadedRef.current) return;

        const length = audio.duration;
        if (!isFinite(length) || length <= 0) return;

        lastSaveRef.current = Date.now();

        const position = audio.currentTime;
        const done = position >= length - DONE_MARGIN;

        // The play history reads `updatedAt` as "when it was last listened to", so it only moves when the position does.
        // Without this, hiding the tab while an episode sits paused would make it look as if it was played just now.
        const previous = progressRef.current[key];
        const savedTime = done ? 0 : Math.floor(position);
        const unchanged = previous && previous.time === savedTime && previous.done === done;

        // the program name lets the history page show the episode without looking the program up again
        const programName =
            (itemRef.current?.key === key && itemRef.current.programName) || previous?.programName || undefined;

        let next = {
            ...progressRef.current,
            [key]: {
                time: savedTime,
                duration: Math.floor(length),
                done,
                updatedAt: unchanged && previous.updatedAt ? previous.updatedAt : Date.now(),
                ...(programName ? { programName } : {}),
            },
        };

        const keys = Object.keys(next);
        if (keys.length > MAX_ENTRIES) {
            keys.sort((a, b) => next[a].updatedAt - next[b].updatedAt);
            for (const oldKey of keys.slice(0, keys.length - MAX_ENTRIES)) delete next[oldKey];
        }

        progressRef.current = next;
        set_progress(next);
        setStorageItem(PROGRESS_STORAGE_KEY, next);
    }

    // Forgets every saved position, which is also the play history. (The episode that is playing right now is
    // written again by the next save, so it stays in the list.)
    function clearHistory() {
        progressRef.current = {};
        set_progress({});
        setStorageItem(PROGRESS_STORAGE_KEY, {});
    }

    async function play(item) {
        const audio = audioRef.current;
        if (!audio) return;

        const key = `${item.channel}/${item.program}/${item.episode}`;

        // same episode: just toggle
        if (current?.key === key && status !== 'error') {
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
        resetMusicState();
        clearTimer(); // it was sized for the previous episode

        set_current({ ...item, key });
        set_status('loading');
        set_time(resumeAt);
        set_duration(0);

        startLoad(itemRef.current, token, resumeAt);
    }

    // Attaches the stream to the <audio> and starts it. Used for the first load and for every retry.
    async function startLoad(item, token, resumeAt) {
        const audio = audioRef.current;
        if (!audio || !item) return;

        const url = getPlaylistUrl(item.channel, item.program, item.episode);

        try {
            const Hls = await loadHls();
            if (token !== loadTokenRef.current) return;

            if (Hls?.isSupported()) {
                // startPosition makes hls.js fetch the right part straight away (no blip of the opening)
                const hls = new Hls(resumeAt > 0 ? { startPosition: resumeAt } : {});
                hlsRef.current = hls;
                hls.on(Hls.Events.ERROR, (event, data) => {
                    // non-fatal problems are handled by hls.js itself (it retries single segments)
                    if (!data.fatal || token !== loadTokenRef.current) return;

                    if (data.type === Hls.ErrorTypes.MEDIA_ERROR) handleMediaError(token);
                    else scheduleRetry(token);
                });
                hls.loadSource(url);
                hls.attachMedia(audio);
            } else if (audio.canPlayType('application/vnd.apple.mpegurl')) {
                audio.src = url;
            } else {
                // this browser cannot play HLS at all: retrying will not help
                retryingRef.current = false;
                set_status('error');
                return;
            }

            await audio.play();
        } catch (error) {
            if (token !== loadTokenRef.current) return;

            if (error?.name === 'NotAllowedError') {
                // the browser refused to start on its own: let the user press play
                retryingRef.current = false;
                set_status('paused');
            } else if (error?.name !== 'AbortError') {
                scheduleRetry(token);
            }
        }
    }

    function resetRetry() {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
        retryCountRef.current = 0;
        retryingRef.current = false;
        retryAtRef.current = 0;
        mediaRecoveredRef.current = false;
    }

    // Playback failed: wait RETRY_DELAY_MS, then load the episode again from where it stopped,
    // up to MAX_RETRIES times. The status stays 'loading' meanwhile; only the last failure shows 'error'.
    function scheduleRetry(token) {
        if (token !== loadTokenRef.current || !trackRef.current) return;
        if (retryTimerRef.current) return; // already waiting for the next attempt

        const audio = audioRef.current;
        if (!audio) return;

        if (retryCountRef.current >= MAX_RETRIES) {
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
        resetMusicState();
        timerTickRef.current = null; // the stop timer waits while reconnecting

        destroyHls();
        audio.removeAttribute('src');
        audio.load();

        retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            if (token !== loadTokenRef.current) return;
            startLoad(itemRef.current, token, retryAtRef.current);
        }, RETRY_DELAY_MS);
    }

    // A decoding problem: first let hls.js try to recover in place, then fall back to a full reload.
    function handleMediaError(token) {
        if (token !== loadTokenRef.current || !trackRef.current || retryTimerRef.current) return;

        const hls = hlsRef.current;
        if (hls && !mediaRecoveredRef.current) {
            mediaRecoveredRef.current = true;
            hls.recoverMediaError();
            return;
        }

        scheduleRetry(token);
    }

    function toggle() {
        const audio = audioRef.current;
        if (!audio || !current) return;

        // failed after all retries: pressing play starts over
        if (status === 'error') {
            play(current);
            return;
        }

        // reconnecting: nothing to play or pause yet
        if (retryingRef.current) return;

        if (audio.paused) audio.play().catch(() => {});
        else audio.pause();
    }

    function seek(seconds) {
        const audio = audioRef.current;
        if (!audio || !isFinite(seconds)) return;
        const target = Math.max(0, Math.min(seconds, audio.duration || seconds));
        set_time(target); // show the new position now instead of waiting for the next timeupdate

        // while reconnecting there is nothing to seek in: remember it for the reload
        if (retryingRef.current) {
            retryAtRef.current = target;
            pendingResumeRef.current = target;
            return;
        }

        audio.currentTime = target;

        // the detector's recent sound is from before the jump; keep its decision until new sound arrives
        detectorRef.current?.reset();
    }

    function skip(delta) {
        const audio = audioRef.current;
        if (audio) seek(audio.currentTime + delta);
    }

    function stop() {
        saveProgress();
        trackRef.current = null;
        loadedRef.current = false;
        pendingResumeRef.current = 0;
        itemRef.current = null;
        resetRetry();
        resetMusicState();
        clearTimer();

        loadTokenRef.current++;
        const audio = audioRef.current;
        destroyHls();
        if (audio) {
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
    useEffect(() => {
        if (!('mediaSession' in navigator)) return;

        if (!current) {
            navigator.mediaSession.metadata = null;
            return;
        }

        navigator.mediaSession.metadata = new MediaMetadata({
            title: `${current.programName} ${current.episode}`,
            artist: '香港電台',
            artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
        });

        const handlers = {
            play: () => audioRef.current?.play().catch(() => {}),
            pause: () => audioRef.current?.pause(),
            seekbackward: () => skip(-SKIP_SECONDS),
            seekforward: () => skip(SKIP_SECONDS),
        };

        for (const [action, handler] of Object.entries(handlers)) {
            try {
                navigator.mediaSession.setActionHandler(action, handler);
            } catch {}
        }
    }, [current]);

    const audioEvents = {
        onLoadedMetadata: (e) => {
            const audio = e.currentTarget;
            const resumeAt = pendingResumeRef.current;
            pendingResumeRef.current = 0;

            // hls.js normally starts at the right place already; this covers native HLS (Safari / iOS / Android)
            const fits = !isFinite(audio.duration) || resumeAt < audio.duration - DONE_MARGIN;
            if (resumeAt > 0 && fits && Math.abs(audio.currentTime - resumeAt) > 2) audio.currentTime = resumeAt;

            if (trackRef.current) loadedRef.current = true;
        },
        onPlaying: () => {
            retryingRef.current = false;
            mediaRecoveredRef.current = false;
            if (timerMsRef.current !== null) timerTickRef.current = performance.now();
            set_status('playing');

            // start listening (only needed once, and only when the setting is on)
            if (autoRef.current && !tapRef.current) ensureTap();
        },
        onPause: () => {
            timerTickRef.current = null; // the stop timer does not count while paused

            // pausing caused by tearing the stream down for a retry is not a user pause
            if (retryingRef.current) return;

            set_status((s) => (s === 'error' || s === 'idle' ? s : 'paused'));
            saveProgress();
        },
        onWaiting: () => {
            timerTickRef.current = null; // buffering is not listening time
            set_status((s) => (s === 'playing' ? 'loading' : s));
        },
        onEnded: () => {
            clearTimer();
            set_status('paused');
            saveProgress();
        },
        onTimeUpdate: (e) => {
            const position = e.currentTarget.currentTime;
            set_time(position);
            tickTimer(e.currentTarget);
            if (Date.now() - lastSaveRef.current >= SAVE_INTERVAL_MS) saveProgress();

            // it has been playing steadily again: a later failure gets a fresh set of retries
            if (retryCountRef.current > 0 && !retryingRef.current && position >= retryAtRef.current + 3)
                retryCountRef.current = 0;
        },
        onDurationChange: (e) => {
            // keep the last known length while reconnecting, so the progress bar does not collapse
            const length = e.currentTarget.duration;
            if (isFinite(length)) set_duration(length);
            else if (!retryingRef.current) set_duration(0);
        },
        onError: () => {
            // with hls.js the same failure arrives through its own ERROR event: handling both would skip its recovery
            if (hlsRef.current) return;
            handleMediaError(loadTokenRef.current);
        },
    };

    return (
        <PlayerContext.Provider value={{ current, status, progress, historyReady, play, stop, clearHistory }}>
            {children}
            <audio ref={audioRef} preload="none" {...audioEvents} />
            {current && <div aria-hidden="true" style={{ height: 84 }} />}
            {current && (
                <MiniPlayer
                    key={current.key /* a new episode starts collapsed */}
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
                    autoNormal={autoNormal}
                    onAutoNormal={changeAutoNormal}
                    sensitivity={sensitivity}
                    onSensitivity={changeSensitivity}
                    musicSupport={musicSupport}
                    musicNow={musicNow}
                    musicOverride={musicOverride}
                    musicScore={musicScore}
                    timerLeft={timerLeft}
                    onTimer={setTimer}
                    onClose={stop}
                />
            )}
        </PlayerContext.Provider>
    );
};

export const usePlayer = () => useContext(PlayerContext);
