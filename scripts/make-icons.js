// Generates the PWA icons in public/icons from public/image/rthk_logo.png.
// Run once (or after changing the logo):   node scripts/make-icons.js
// sharp is already installed as a dependency of Next.js.

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const root = path.join(__dirname, '..');
const source = path.join(root, 'public', 'image', 'rthk_logo.png');
const outDir = path.join(root, 'public', 'icons');

// white tile + logo, so the icon looks right on any home screen background
async function makeIcon(size, logoRatio, file) {
    const logoSize = Math.round(size * logoRatio);
    const logo = await sharp(source)
        .resize(logoSize, logoSize, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
        .toBuffer();

    await sharp({ create: { width: size, height: size, channels: 4, background: '#ffffff' } })
        .composite([{ input: logo, gravity: 'center' }])
        .png()
        .toFile(path.join(outDir, file));

    console.log('wrote', file);
}

(async () => {
    fs.mkdirSync(outDir, { recursive: true });

    await makeIcon(192, 0.82, 'icon-192.png');
    await makeIcon(512, 0.82, 'icon-512.png');
    // maskable icons are cropped to a circle / squircle: keep the logo inside the central 60%
    await makeIcon(512, 0.6, 'icon-maskable-512.png');
    await makeIcon(180, 0.82, 'apple-touch-icon.png');
})();
