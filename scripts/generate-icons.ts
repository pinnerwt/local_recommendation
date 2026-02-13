/**
 * One-off script to generate extension icon PNGs from the landing page favicon SVG.
 *
 * Produces two color variants at four sizes each:
 *   - active  (#64e1d7 teal)  → public/icons/active-{16,32,48,128}.png
 *   - inactive (#6b7280 gray) → public/icons/inactive-{16,32,48,128}.png
 *
 * Usage: bun scripts/generate-icons.ts
 */

import sharp from 'sharp';
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

const ROOT = join(dirname(new URL(import.meta.url).pathname), '..');
const SVG_PATH = join(ROOT, 'landing_page', 'favicon.svg');
const OUTPUT_DIR = join(ROOT, 'public', 'icons');

const SIZES = [16, 32, 48, 128] as const;

const VARIANTS: Record<string, { from: string; to: string }> = {
  active: { from: '#64e1d7', to: '#64e1d7' },
  inactive: { from: '#64e1d7', to: '#6b7280' },
};

async function generateIcons(): Promise<void> {
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const svgSource = readFileSync(SVG_PATH, 'utf-8');

  for (const [variant, { from, to }] of Object.entries(VARIANTS)) {
    const svg = svgSource.replaceAll(from, to);
    const svgBuffer = Buffer.from(svg);

    for (const size of SIZES) {
      const outputPath = join(OUTPUT_DIR, `${variant}-${size}.png`);

      await sharp(svgBuffer)
        .resize(size, size)
        .png()
        .toFile(outputPath);

      console.log(`  ${variant}-${size}.png`);
    }
  }

  console.log(`\nGenerated ${Object.keys(VARIANTS).length * SIZES.length} icons in ${OUTPUT_DIR}`);
}

await generateIcons();
