import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const publicDir = path.resolve(process.cwd(), "public");
const svgPath = path.join(publicDir, "icon.svg");

const targets = [
  { name: "icon-192.png", size: 192 },
  { name: "icon-512.png", size: 512 },
  { name: "apple-touch-icon.png", size: 180 },
];

async function generateIcons() {
  if (!fs.existsSync(svgPath)) {
    throw new Error(`Missing source SVG at ${svgPath}`);
  }

  const svgBuffer = fs.readFileSync(svgPath);

  for (const target of targets) {
    const outputPath = path.join(publicDir, target.name);
    await sharp(svgBuffer, { density: 300 })
      .resize(target.size, target.size, {
        fit: "contain",
        background: { r: 6, g: 6, b: 14, alpha: 1 },
      })
      .png({ compressionLevel: 9, palette: false })
      .toFile(outputPath);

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
}

generateIcons().catch((error) => {
  console.error("Failed to generate icons:", error);
  process.exit(1);
});
