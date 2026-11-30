// Loads hls.js, which desktop Chrome / Edge / Firefox need to play HLS streams.
// Safari, iOS and most Android browsers play HLS natively, so they work without it.
//
// hls.js is NOT installed yet (package install was blocked in this session). After running
//     npm install hls.js
// replace the body below with:
//     const mod = await import('hls.js');
//     return mod.default;
export default async function loadHls()
{
    return null;
}
