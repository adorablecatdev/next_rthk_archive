// The play history is the saved playback progress (see PlayerContext.js):
//
//   progress  { [channel/program/episode]: { time, duration, done, updatedAt, programName? } }
//
// `updatedAt` is when the episode was last listened to, so one entry per episode is enough, and listening to an
// episode again moves it to the new day. Entries saved before the program name was recorded have no `programName`;
// `names` (folder -> { title, producer }) fills those in.

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

// local calendar day of a time stamp: 'YYYY-MM-DD'
export function dayOf(timestamp) {
    const date = new Date(timestamp);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${date.getFullYear()}-${month}-${day}`;
}

// '2026-11-29' -> '2026年11月29日 星期日'; today and yesterday get their own name
export function formatDayLabel(day, now = Date.now()) {
    if (day === dayOf(now)) return '今日';

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (day === dayOf(yesterday)) return '昨日';

    const [year, month, date] = day.split('-').map(Number);
    const weekday = WEEKDAYS[new Date(year, month - 1, date).getDay()];

    return `${year}年${month}月${date}日 星期${weekday}`;
}

// '14:05' (24 hour clock, like the rest of the app)
export function formatClock(timestamp) {
    const date = new Date(timestamp);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// Newest first, grouped by the day they were listened to: [{ day, items: [{ key, channel, program, episode, ... }] }]
export function buildHistoryGroups(progress, names = {}) {
    const items = [];

    for (const [key, data] of Object.entries(progress ?? {})) {
        const [channel, program, episode] = key.split('/');
        if (!channel || !program || !episode || !data?.updatedAt) continue;

        items.push({
            key,
            channel,
            program,
            episode,
            programName: data.programName || names[program]?.title || program,
            producer: names[program]?.producer ?? '',
            progress: data,
            updatedAt: data.updatedAt,
        });
    }

    items.sort((a, b) => b.updatedAt - a.updatedAt);

    const groups = [];
    for (const item of items) {
        const day = dayOf(item.updatedAt);
        const last = groups[groups.length - 1];

        if (last && last.day === day) last.items.push(item);
        else groups.push({ day, items: [item] });
    }

    return groups;
}
