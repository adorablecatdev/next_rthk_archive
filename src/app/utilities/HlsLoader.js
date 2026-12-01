// Loads hls.js, which desktop Chrome / Edge / Firefox need to play HLS streams.
// Safari, iOS and most Android browsers play HLS natively, so they work without it.
// Imported lazily so it only downloads when the user actually plays something.
export default async function loadHls()
{
    try
    {
        const mod = await import('hls.js');
        return mod.default;
    }
    catch
    {
        return null;
    }
}
