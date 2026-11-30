'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import loadHls from './HlsLoader';
import { useDownloads } from './DownloadContext';
import MiniPlayer from '../components/MiniPlayer';

// App-level audio player: playback keeps going while the user browses other pages.
//
// current = { key, channel, program, programName, episode }
// status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'

const PlayerContext = createContext(null);

export function getPlaylistUrl(channel, program, episode)
{
    return `https://rthkaod2022.akamaized.net/m4a/radio/archive/${channel}/${program}/m4a/${episode.replaceAll('-', '')}.m4a/index_0_a.m3u8`;
}

export const PlayerProvider = ({ children }) =>
{
    const audioRef = useRef(null);
    const hlsRef = useRef(null);
    const loadTokenRef = useRef(0);

    const [current, set_current] = useState(null);
    const [status, set_status] = useState('idle');
    const [time, set_time] = useState(0);
    const [duration, set_duration] = useState(0);

    const { tasks } = useDownloads();
    const hasDownloadBar = Object.keys(tasks).length > 0;

    function destroyHls()
    {
        hlsRef.current?.destroy();
        hlsRef.current = null;
    }

    useEffect(() => () => destroyHls(), []);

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

        const token = ++loadTokenRef.current;
        destroyHls();
        audio.removeAttribute('src');
        audio.load();

        set_current({ ...item, key });
        set_status('loading');
        set_time(0);
        set_duration(0);

        const url = getPlaylistUrl(item.channel, item.program, item.episode);

        try
        {
            const Hls = await loadHls();
            if (token !== loadTokenRef.current) return;

            if (Hls?.isSupported())
            {
                const hls = new Hls();
                hlsRef.current = hls;
                hls.on(Hls.Events.ERROR, (event, data) =>
                {
                    if (data.fatal && token === loadTokenRef.current) set_status('error');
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
                set_status('error');
                return;
            }

            await audio.play();
        }
        catch (error)
        {
            if (token !== loadTokenRef.current) return;

            // the browser refused to start on its own: let the user press play
            if (error?.name === 'NotAllowedError') set_status('paused');
            else if (error?.name !== 'AbortError') set_status('error');
        }
    }

    function toggle()
    {
        const audio = audioRef.current;
        if (!audio || !current) return;

        if (audio.paused) audio.play().catch(() => { });
        else audio.pause();
    }

    function seek(seconds)
    {
        const audio = audioRef.current;
        if (!audio || !isFinite(seconds)) return;
        audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || seconds));
    }

    function skip(delta)
    {
        const audio = audioRef.current;
        if (audio) seek(audio.currentTime + delta);
    }

    function stop()
    {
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
            seekbackward: () => skip(-15),
            seekforward: () => skip(15),
        };

        for (const [action, handler] of Object.entries(handlers))
        {
            try { navigator.mediaSession.setActionHandler(action, handler); } catch { }
        }
    }, [current]);

    const audioEvents = {
        onPlaying: () => set_status('playing'),
        onPause: () => set_status((s) => (s === 'error' || s === 'idle' ? s : 'paused')),
        onWaiting: () => set_status((s) => (s === 'playing' ? 'loading' : s)),
        onEnded: () => set_status('paused'),
        onTimeUpdate: (e) => set_time(e.currentTarget.currentTime),
        onDurationChange: (e) => set_duration(isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0),
        onError: () => set_status((s) => (s === 'idle' ? s : 'error')),
    };

    return (
        <PlayerContext.Provider value={{ current, status, play, stop }}>
            {children}
            <audio ref={audioRef} preload="none" {...audioEvents} />
            {current && <div aria-hidden="true" style={{ height: 84 }} />}
            {current &&
                <MiniPlayer
                    current={current}
                    status={status}
                    time={time}
                    duration={duration}
                    raised={hasDownloadBar}
                    onToggle={toggle}
                    onSeek={seek}
                    onSkip={skip}
                    onClose={stop}
                />
            }
        </PlayerContext.Provider>
    );
};

export const usePlayer = () => useContext(PlayerContext);
