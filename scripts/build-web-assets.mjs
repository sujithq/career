import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "assets", "brand");
const output = path.join(root, "public");
await mkdir(output, { recursive: true });

const sourceSvg = async (name) => readFile(path.join(source, name));

const favicon = await sourceSvg("favicon.svg");
const appIcon = await sourceSvg("app-icon.svg");
const maskableIcon = await sourceSvg("maskable-icon.svg");
const socialPreview = await sourceSvg("social-preview.svg");

const generatedPngs = [
  ["favicon-16x16.png", favicon, 16],
  ["favicon-32x32.png", favicon, 32],
  ["apple-touch-icon.png", appIcon, 180],
  ["icon-192.png", appIcon, 192],
  ["icon-512.png", appIcon, 512],
  ["icon-maskable-512.png", maskableIcon, 512]
];

for (const [filename, svg, size] of generatedPngs) {
  await writeFile(
    path.join(output, filename),
    await sharp(svg).resize(size, size, { fit: "cover" }).png().toBuffer()
  );
}
await writeFile(
  path.join(output, "social-preview.png"),
  await sharp(socialPreview).resize(1200, 630, { fit: "cover" }).png().toBuffer()
);
await copyFile(path.join(source, "favicon.svg"), path.join(output, "favicon.svg"));
await copyFile(
  path.join(source, "site.webmanifest"),
  path.join(output, "site.webmanifest")
);
for (const locale of ["nl-BE", "fr-BE", "de-BE"]) {
  await copyFile(
    path.join(source, `site.${locale}.webmanifest`),
    path.join(output, `site.${locale}.webmanifest`)
  );
}

const pngFrames = await Promise.all(
  [16, 32, 48, 64].map((size) =>
    sharp(favicon).resize(size, size, { fit: "cover" }).png().toBuffer()
  )
);
const frameSizes = [16, 32, 48, 64];
const headerLength = 6 + 16 * pngFrames.length;
let imageOffset = headerLength;
const directory = Buffer.alloc(headerLength);
directory.writeUInt16LE(0, 0);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(pngFrames.length, 4);
for (const [index, frame] of pngFrames.entries()) {
  const offset = 6 + 16 * index;
  const size = frameSizes[index];
  directory.writeUInt8(size === 256 ? 0 : size, offset);
  directory.writeUInt8(size === 256 ? 0 : size, offset + 1);
  directory.writeUInt8(0, offset + 2);
  directory.writeUInt8(0, offset + 3);
  directory.writeUInt16LE(1, offset + 4);
  directory.writeUInt16LE(32, offset + 6);
  directory.writeUInt32LE(frame.length, offset + 8);
  directory.writeUInt32LE(imageOffset, offset + 12);
  imageOffset += frame.length;
}
await writeFile(
  path.join(output, "favicon.ico"),
  Buffer.concat([directory, ...pngFrames])
);

console.log("Generated favicon, app, maskable, and social web assets.");
