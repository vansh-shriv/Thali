/**
 * Just enough of the ZIP format to put photos into one file and get them back. They are stored as they are, since a JPEG
 * does not get smaller. Any computer or phone can open the file, so a backup is useful without this app too.
 */
export type Entry = { name: string; read: () => Promise<Blob> };

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function checksum(bytes: Uint8Array) {
  let sum = 0xffffffff;
  for (const byte of bytes) sum = TABLE[(sum ^ byte) & 255] ^ (sum >>> 8);
  return (sum ^ 0xffffffff) >>> 0;
}
/** A header: numbers of 2 or 4 bytes, one after the other */
function header(...fields: [value: number, size: 2 | 4][]) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [, size]) => sum + size, 0)));
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return view.buffer;
}

export async function writeZip(entries: Entry[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  const index: BlobPart[] = [];
  let offset = 0;
  let indexed = 0;
  for (const { name, read } of entries) {
    const label = new TextEncoder().encode(name);
    // Only one photo at a time is in memory. What is finished stays where the browser keeps its files.
    const data = await read();
    const sum = checksum(new Uint8Array(await data.arrayBuffer()));
    // Version 2.0, names in UTF-8, stored, 1 January 1980
    const about: [number, 2 | 4][] = [
      ...([20, 0x800, 0, 0, 33].map((value) => [value, 2]) as [number, 2][]),
      ...([sum, data.size, data.size].map((value) => [value, 4]) as [number, 4][]),
      [label.length, 2],
      [0, 2],
    ];
    parts.push(header([0x04034b50, 4], ...about), label, data);
    index.push(header([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), label);
    offset += 30 + label.length + data.size;
    indexed += 46 + label.length;
  }
  const count = entries.length;
  const end = header([0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [indexed, 4], [offset, 4], [0, 2]);
  return new Blob([...parts, ...index, end], { type: 'application/zip' });
}

/** Also reads a file that was unpacked and packed again by something else, which will have squeezed it */
export async function readZip(file: Blob): Promise<Entry[]> {
  const tail = new DataView(await file.slice(-66_000).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This is not a ZIP file');
  const from = tail.getUint32(end + 16, true);
  const index = new DataView(await file.slice(from, from + tail.getUint32(end + 12, true)).arrayBuffer());
  const entries: Entry[] = [];
  for (let at = 0; at + 46 <= index.byteLength && index.getUint32(at, true) === 0x02014b50;) {
    const method = index.getUint16(at + 10, true);
    const [size, start] = [index.getUint32(at + 20, true), index.getUint32(at + 42, true)];
    const [name, extra, note] = [28, 30, 32].map((field) => index.getUint16(at + field, true));
    entries.push({
      name: new TextDecoder().decode(new Uint8Array(index.buffer, at + 46, name)),
      async read() {
        const local = new DataView(await file.slice(start, start + 30).arrayBuffer());
        const data = start + 30 + local.getUint16(26, true) + local.getUint16(28, true);
        const packed = file.slice(data, data + size);
        if (method === 0) return packed;
        return new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      },
    });
    at += 46 + name + extra + note;
  }
  return entries;
}
