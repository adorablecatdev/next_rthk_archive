// ---------- encoded episode link ----------
// The four values of a program are packed into ONE parameter: ?q=<base64url of a JSON array>,
// so the address bar shows no readable words. This only hides the text, it is not security:
// anyone can decode it, so whatever is read back is still validated (isValidChannel / isValidFolder).

function toBase64Url(text)
{
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });

    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text)
{
    const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));

    return new TextDecoder().decode(bytes);
}

// Link to the episode list of a program ({ channel, folder, title, producer }).
export function episodeHref(program)
{
    const packed = toBase64Url(JSON.stringify([
        program?.channel ?? '',
        program?.folder ?? '',
        program?.title ?? '',
        program?.producer ?? '',
    ]));

    return `/pages/selectEpisode?q=${packed}`;
}

// Reads { channel, program, programName, producer } from the page's search params.
// Understands the encoded `q` link, and still the old plain links (?channel=..&program=..) so
// links that were already shared keep working. Values are NOT validated here.
export function readEpisodeParams(searchParams)
{
    const empty = { channel: '', program: '', programName: '', producer: '' };

    const packed = searchParams.get('q');
    if (packed)
    {
        try
        {
            const [channel, program, programName, producer] = JSON.parse(fromBase64Url(packed));
            return {
                channel: String(channel ?? ''),
                program: String(program ?? ''),
                programName: String(programName ?? ''),
                producer: String(producer ?? ''),
            };
        }
        catch
        {
            return empty;   // a damaged link
        }
    }

    return {
        channel: searchParams.get('channel') ?? '',
        program: searchParams.get('program') ?? '',
        programName: searchParams.get('programName') ?? '',
        producer: searchParams.get('producer') ?? '',
    };
}

// ---------- validation of values that come from the URL ----------
// `channel` and `program` end up inside RTHK / CDN URLs and storage keys, and anyone can craft a link
// with other values. Only accept what real data looks like.

const CHANNEL_IDS = ['radio1', 'radio2', 'radio3', 'radio4', 'radio5'];

export function isValidChannel(channel)
{
    return CHANNEL_IDS.includes(channel);
}

// folder names are letters, digits, "_", "-" and "." (e.g. "chinavibe3.0"); must not start with a dot
export function isValidFolder(folder)
{
    return typeof folder === 'string' && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}$/.test(folder);
}
