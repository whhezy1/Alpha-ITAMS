/**
 * Server-side signature ink check for canvas-captured PNG signatures.
 *
 * A blank canvas still produces a valid (fully transparent) PNG data URL, so
 * presence/prefix checks cannot tell "signed" from "never drew". This parses
 * the PNG, inflates the IDAT stream with the built-in zlib, undoes the
 * per-row filters, and reports whether any pixel actually has ink (alpha > 0
 * for RGBA/gray+alpha, any non-zero channel otherwise). Malformed or
 * unsupported input fails closed (false). Canvas `toDataURL` output is
 * always non-interlaced 8-bit RGBA, which is the path exercised here.
 */
import { inflateSync } from "node:zlib";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function hasInkInPngDataUrl(dataUrl: string | null | undefined): boolean {
  if (!dataUrl) return false;
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) return false;

  let png: Buffer;
  try {
    png = Buffer.from(match[1], "base64");
  } catch {
    return false;
  }
  if (png.length < 33 || !PNG_SIGNATURE.every((byte, i) => png[i] === byte)) return false;

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let interlace = 0;
  const idatParts: Buffer[] = [];

  let offset = 8;
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > png.length) return false;

    if (type === "IHDR") {
      width = png.readUInt32BE(dataStart);
      height = png.readUInt32BE(dataStart + 4);
      bitDepth = png[dataStart + 8];
      colorType = png[dataStart + 9];
      interlace = png[dataStart + 12];
    } else if (type === "IDAT") {
      idatParts.push(png.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4; // skip CRC
  }

  if (!width || !height || bitDepth !== 8 || interlace !== 0) return false;
  // colorType: 0 gray (1ch), 2 RGB (3ch), 4 gray+alpha (2ch), 6 RGBA (4ch)
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : 0;
  if (!channels) return false;
  if (idatParts.length === 0) return false;

  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(idatParts));
  } catch {
    return false;
  }

  const stride = width * channels;
  const expected = height * (stride + 1);
  if (raw.length < expected) return false;

  // Undo PNG per-row filters (bpp = bytes per pixel at 8-bit depth).
  const bpp = channels;
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const row = raw.subarray(rowStart + 1, rowStart + 1 + stride);
    const outRow = y * stride;
    const prevRow = outRow - stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= bpp ? pixels[outRow + x - bpp] : 0;
      const up = y > 0 ? pixels[prevRow + x] : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[prevRow + x - bpp] : 0;
      let predictor = 0;
      switch (filter) {
        case 0:
          predictor = 0;
          break;
        case 1:
          predictor = left;
          break;
        case 2:
          predictor = up;
          break;
        case 3:
          predictor = Math.floor((left + up) / 2);
          break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          break;
        }
        default:
          return false;
      }
      pixels[outRow + x] = (row[x] + predictor) & 0xff;
    }
  }

  if (colorType === 6) {
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0) return true;
    return false;
  }
  if (colorType === 4) {
    for (let i = 1; i < pixels.length; i += 2) if (pixels[i] > 0) return true;
    return false;
  }
  for (let i = 0; i < pixels.length; i++) if (pixels[i] !== 0) return true;
  return false;
}
