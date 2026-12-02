// Shared by the player, the mini player and the episode tiles.

export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
export const SKIP_SECONDS = 10;

// choices of the stop timer, in minutes (only the ones that still fit in the episode are offered)
export const TIMER_MINUTES = [5, 10, 15, 30, 45, 60, 90];

// How many real seconds are left until the episode ends at the given speed.
// The stop timer counts real time, so at 2x a 60 minute episode only lasts 30 minutes.
export function remainingRealSeconds(duration, time, rate) {
    if (!isFinite(duration) || duration <= 0 || !(rate > 0)) return 0;
    return Math.max(0, Math.floor((duration - time) / rate));
}

// 75 -> '1:15', 3725 -> '1:02:05'
export function formatTime(seconds) {
    if (!isFinite(seconds) || seconds < 0) seconds = 0;

    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const mm = h > 0 ? String(m).padStart(2, '0') : String(m);

    return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}
