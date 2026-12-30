import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const source = "public/images/rhinosapp-symbol-v2.svg";
const faviconSource = "public/images/rhinosapp-favicon-v2.svg";
const background = "#f8fafc";

async function createIcon(size, maskable = false) {
  const padding = maskable ? Math.round(size * 0.2) : Math.round(size * 0.1);
  const iconSize = size - padding * 2;
  const suffix = maskable ? "-maskable" : "";

  const logo = await sharp(source)
    .resize(iconSize, iconSize, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background,
    },
  })
    .composite([{ input: logo, gravity: "center" }])
    .png()
    .toFile(`public/icons/pwa-v2-${size}x${size}${suffix}.png`);
}

async function createFavicon() {
  const sizes = [16, 32, 48];
  const images = await Promise.all(
    sizes.map((size) =>
      sharp(faviconSource)
        .resize(size, size, { fit: "contain", background })
        .png()
        .toBuffer()
    )
  );
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  images.forEach((image, index) => {
    const entry = 6 + index * 16;
    header[entry] = sizes[index];
    header[entry + 1] = sizes[index];
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  await writeFile("src/app/favicon.ico", Buffer.concat([header, ...images]));
}

await Promise.all([
  createFavicon(),
  createIcon(192),
  createIcon(512),
  createIcon(192, true),
  createIcon(512, true),
]);

console.log("Generated PWA icons and favicon.ico");
