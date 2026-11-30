import axios from "axios";

// Every program of every channel, in one response, for the client-side search.
//
// RTHK has no search API and its list endpoint is paged (10 per page, ~37 pages for all 5 channels),
// so we walk all the pages here. The response is cached by the CDN (Vercel's edge): only the first
// request after the cache expires pays for the walk, everybody else gets the cached copy.

const CHANNELS = ['radio1', 'radio2', 'radio3', 'radio4', 'radio5'];
const MAX_PAGES = 30;   // safety cap per channel (the real channels have 6-9 pages)

// 24h fresh at the edge; after that the stale copy is served for up to a week while it refreshes
const CACHE_HEADER = 'public, s-maxage=86400, stale-while-revalidate=604800';

// Pages are numbered from 1. The endpoint answers HTTP 500 once we are past the last page,
// so a failed page after the first one means "no more pages", not an error.
async function fetchChannel(channel)
{
    const programs = [];

    for (let segment = 1; segment <= MAX_PAGES; segment++)
    {
        let list;

        try
        {
            const response = await axios.get(
                `https://www.rthk.hk/archive/archive_channel/${channel}_latest/${segment}?_t=${Date.now()}`,
                { timeout: 10000 }
            );
            list = response?.data?.programmes?.programme;
        }
        catch (error)
        {
            if (segment === 1) throw error;   // the first page must work, or something is really wrong
            break;                            // past the last page
        }

        if (!Array.isArray(list) || list.length === 0)
        {
            if (segment === 1) throw new Error(`No programmes returned for ${channel}`);
            break;
        }

        programs.push(...list);
    }

    return programs.map((program) => ({
        channel: program.channel || channel,
        folder: program.folder,
        title: program.title,
        producer: program.producer,
        latestDate: program.latestDate,
    }));
}

async function GET()
{
    try
    {
        // channels in parallel, the pages of one channel one after the other
        const perChannel = await Promise.all(CHANNELS.map(fetchChannel));

        // drop duplicates (the same folder listed twice)
        const seen = new Set();
        const programs = [];
        for (const program of perChannel.flat())
        {
            const key = `${program.channel}/${program.folder}`;
            if (!program.folder || seen.has(key)) continue;
            seen.add(key);
            programs.push(program);
        }

        return new Response(
            JSON.stringify({ result: programs, fetchedAt: new Date().toISOString() }),
            {
                status: 200,
                headers: {
                    "Content-Type": "application/json",
                    "Cache-Control": CACHE_HEADER,
                },
            }
        );
    }
    catch (error)
    {
        console.error('getAllPrograms failed:', error?.message);

        // never let the CDN keep an error
        return new Response(
            JSON.stringify({ error: 'Failed to load the program list' }),
            {
                status: 502,
                headers: {
                    "Content-Type": "application/json",
                    "Cache-Control": "no-store",
                },
            }
        );
    }
}

export { GET }
