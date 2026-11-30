import axios from "axios";
import { getDateBeforeDays } from "./DateTime";
import { getStorageItem, setStorageItem } from "./LocalStorage";

// "New episode" detection for bookmarks. RTHK has no "latest episode" API, so we ask the CDN
// which of the last few days have an episode (the same HEAD check the episode page uses).
//
// seen = { [program folder]: 'YYYY-MM-DD' }   the newest episode the user already knows about

const SEEN_KEY = 'seenEpisodes';
const LOOKBACK_DAYS = 8;

async function episodeExists(channel, folder, date)
{
    const url = `https://rthkaod2022.akamaized.net/m4a/radio/archive/${channel}/${folder}/m4a/${date.replaceAll('-', '')}.m4a/index_0_a.m3u8`;

    try
    {
        await axios.head(url, { validateStatus: (status) => status < 400, timeout: 4000 });
        return true;
    }
    catch
    {
        return false;
    }
}

// Newest episode date within the last LOOKBACK_DAYS days, or null.
export async function findLatestEpisode(channel, folder)
{
    const dates = Array.from({ length: LOOKBACK_DAYS }, (_, i) => getDateBeforeDays(i));
    const results = await Promise.all(dates.map((date) => episodeExists(channel, folder, date)));
    const index = results.findIndex(Boolean);

    return index === -1 ? null : dates[index];
}

export async function getSeenEpisodes()
{
    return getStorageItem(SEEN_KEY);
}

// updates = { [folder]: date }. Only ever moves a date forward.
export async function markEpisodesSeen(updates)
{
    const seen = await getStorageItem(SEEN_KEY);
    let changed = false;

    for (const [folder, date] of Object.entries(updates))
    {
        if (date && (!seen[folder] || date > seen[folder]))
        {
            seen[folder] = date;
            changed = true;
        }
    }

    if (changed) await setStorageItem(SEEN_KEY, seen);
}

export function markEpisodeSeen(folder, date)
{
    return markEpisodesSeen({ [folder]: date });
}
