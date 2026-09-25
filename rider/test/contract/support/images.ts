/**
 * Real image bytes for the upload steps: a genuine JPEG and a genuine PNG,
 * written to a temp directory and handed to the app's upload modules as
 * `{ uri: "file://…", name, type }` — the shape an image-picker result has.
 *
 * `sharp` is borrowed from `server/node_modules` (the rider app has no image
 * library and needs none), and it is the same library the server re-encodes
 * with, so "the bytes decode" is not in doubt.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const SERVER_DIR = path.resolve(__dirname, "../../../../server");

interface Sharp {
  (options: { create: { width: number; height: number; channels: 3; background: string } }): {
    jpeg(): { toBuffer(): Promise<Buffer> };
    png(): { toBuffer(): Promise<Buffer> };
  };
}

function loadSharp(): Sharp {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require(path.join(SERVER_DIR, "node_modules", "sharp")) as Sharp;
}

export interface ImageAsset {
  uri: string;
  name: string;
  type: string;
}

let dir: string | null = null;

function scratchDir(): string {
  if (!dir) {
    dir = path.join(tmpdir(), `hk-rider-contract-${process.pid}-${Date.now().toString(36)}`);
    mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export async function jpegAsset(name: string, colour: string): Promise<ImageAsset> {
  const bytes = await loadSharp()({ create: { width: 48, height: 48, channels: 3, background: colour } }).jpeg().toBuffer();
  const file = path.join(scratchDir(), `${name}.jpg`);
  writeFileSync(file, bytes);
  return { uri: `file://${file}`, name: `${name}.jpg`, type: "image/jpeg" };
}

export async function pngAsset(name: string, colour: string): Promise<ImageAsset> {
  const bytes = await loadSharp()({ create: { width: 48, height: 48, channels: 3, background: colour } }).png().toBuffer();
  const file = path.join(scratchDir(), `${name}.png`);
  writeFileSync(file, bytes);
  return { uri: `file://${file}`, name: `${name}.png`, type: "image/png" };
}

/** A file of arbitrary bytes in the same scratch directory, e.g. text named `.jpg` to prove the server checks the bytes. */
export function scratchFile(name: string, contents: string): string {
  const file = path.join(scratchDir(), name);
  writeFileSync(file, contents);
  return file;
}

/** Removes the directory every asset above was written to. Safe to call when nothing was written. */
export function removeScratchImages(): void {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
}
