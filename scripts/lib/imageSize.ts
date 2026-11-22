import { closeSync, openSync, readSync } from 'node:fs'

export type ImageInfo = { width: number; height: number; type: string }

/** Reads width/height from a PNG, WebP or JPEG header without decoding the image. */
export function imageInfo(buf: Uint8Array): ImageInfo | null {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const ascii = (at: number, len: number) => String.fromCharCode(...buf.subarray(at, at + len))
  // PNG: signature, then the IHDR chunk holds big-endian width/height.
  if (buf.length >= 24 && v.getUint32(0) === 0x89504e47 && ascii(12, 4) === 'IHDR')
    return { width: v.getUint32(16), height: v.getUint32(20), type: 'image/png' }
  if (buf.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4)
    if (chunk === 'VP8X') return { width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)), height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)), type: 'image/webp' }
    if (chunk === 'VP8 ') return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff, type: 'image/webp' }
    if (chunk === 'VP8L') {
      const bits = v.getUint32(21, true)
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, type: 'image/webp' }
    }
    return null
  }
  // JPEG: walk the segments to the first start-of-frame marker.
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue }
      const marker = buf[i + 1]
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
        return { width: v.getUint16(i + 7), height: v.getUint16(i + 5), type: 'image/jpeg' }
      i += 2 + v.getUint16(i + 2)
    }
  }
  return null
}

/** imageInfo() for a file on disk; reads only the first 64 KB. Null when the file is missing or unrecognised. */
export function imageFileInfo(path: string): ImageInfo | null {
  let fd: number | null = null
  try {
    fd = openSync(path, 'r')
    const buf = new Uint8Array(65536)
    return imageInfo(buf.subarray(0, readSync(fd, buf, 0, buf.length, 0)))
  } catch {
    return null
  } finally {
    if (fd !== null) closeSync(fd)
  }
}
