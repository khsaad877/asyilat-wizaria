import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const publicDir = path.resolve(process.cwd(), "public");
const appDir = path.resolve(process.cwd(), "src", "app");
const svgPath = path.join(publicDir, "icon.svg");

const pngTargets = [
  { name: "icon-192.png", size: 192, opaqueBg: false },
  { name: "icon-512.png", size: 512, opaqueBg: false },
  // iOS Home Screen icons must be fully opaque to avoid black borders
  { name: "apple-touch-icon.png", size: 180, opaqueBg: true },
];

/**
 * Pack one or more PNG buffers into a standard valid Windows/Browser .ico file
 */
function buildIcoFromPngBuffers(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type 1 = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const entry of entries) {
    const dir = Buffer.alloc(16);
    dir.writeUInt8(entry.size >= 256 ? 0 : entry.size, 0); // Width
    dir.writeUInt8(entry.size >= 256 ? 0 : entry.size, 1); // Height
    dir.writeUInt8(0, 2); // Color palette
    dir.writeUInt8(0, 3); // Reserved
    dir.writeUInt16LE(1, 4); // Color planes
    dir.writeUInt16LE(32, 6); // Bits per pixel
    dir.writeUInt32LE(entry.buffer.length, 8); // Image data size
    dir.writeUInt32LE(offset, 12); // Offset
    dirEntries.push(dir);
    offset += entry.buffer.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.buffer)]);
}

async function generateIcons() {
  if (!fs.existsSync(svgPath)) {
    throw new Error(`Missing source SVG at ${svgPath}`);
  }

  const svgBuffer = fs.readFileSync(svgPath);

  for (const target of pngTargets) {
    const outputPath = path.join(publicDir, target.name);
    let pipeline = sharp(svgBuffer, { density: 320 }).resize(
      target.size,
      target.size,
      {
        fit: "contain",
        background: { r: 9, g: 8, b: 27, alpha: 1 },
      }
    );

    if (target.opaqueBg) {
      pipeline = pipeline.flatten({ background: { r: 9, g: 8, b: 27 } });
    }

    await pipeline.png({ compressionLevel: 9, palette: false }).toFile(outputPath);

    const metadata = await sharp(outputPath).metadata();
    const stat = fs.statSync(outputPath);
    if (
      metadata.format !== "png" ||
      metadata.width !== target.size ||
      metadata.height !== target.size ||
      stat.size < 1000
    ) {
      throw new Error(`Generated invalid PNG for ${target.name}`);
    }
    console.log(
      `Generated ${target.name} (${metadata.width}x${metadata.height}, ${stat.size} bytes)`
    );
  }

  // Generate multi-resolution favicon.ico (32x32 + 48x48) in both public/ and src/app/
  const ico32 = await sharp(svgBuffer, { density: 300 })
    .resize(32, 32)
    .png()
    .toBuffer();
  const ico48 = await sharp(svgBuffer, { density: 300 })
    .resize(48, 48)
    .png()
    .toBuffer();

  const icoBuffer = buildIcoFromPngBuffers([
    { size: 32, buffer: ico32 },
    { size: 48, buffer: ico48 },
  ]);

  fs.writeFileSync(path.join(publicDir, "favicon.ico"), icoBuffer);
  if (fs.existsSync(appDir)) {
    fs.writeFileSync(path.join(appDir, "favicon.ico"), icoBuffer);
  }
  console.log(`Generated favicon.ico (${icoBuffer.length} bytes) in public/ and src/app/`);
}

generateIcons().catch((error) => {
  console.error("Failed to generate icons:", error);
  process.exit(1);
});
