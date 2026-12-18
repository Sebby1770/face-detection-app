// PNGs are already compressed. A stored ZIP keeps each original Blob as a
// part, so only one PNG at a time needs a temporary buffer to compute its CRC.
const utf8 = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

async function checksum(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
  return ~crc;
}

/** Add flat, uniquely named files sequentially, then call finish() for a Blob. */
export function createArchive() {
  const parts = [], directory = [], names = new Set();
  let offset = 0, directorySize = 0;
  return {
    async add(name, blob) {
      const path = utf8.encode(name);
      if (!path.length || path.length > 255 || /[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(name) || names.has(name.toLowerCase())) {
        throw new Error('Invalid or duplicate archive filename.');
      }
      const size = offset + directorySize + blob.size + 30 + 46 + path.length * 2 + 22;
      if (size > 256 * 1024 * 1024 || directory.length >= 65534) {
        throw new Error('ZIP limit reached (256 MB). Export a smaller selection.');
      }

      const local = new DataView(new ArrayBuffer(30 + path.length));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true); // ZIP 2.0
      local.setUint16(6, 0x0800, true); // UTF-8 filename
      local.setUint16(12, 0x0021, true); // Jan 1, 1980. Omit source timestamps.
      local.setUint32(14, await checksum(blob), true);
      local.setUint32(18, blob.size, true);
      local.setUint32(22, blob.size, true);
      local.setUint16(26, path.length, true);
      new Uint8Array(local.buffer, 30).set(path);

      const central = new DataView(new ArrayBuffer(46 + path.length));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4, 26));
      central.setUint32(42, offset, true);
      new Uint8Array(central.buffer, 46).set(path);

      names.add(name.toLowerCase());
      parts.push(local, blob);
      directory.push(central);
      offset += local.byteLength + blob.size;
      directorySize += central.byteLength;
    },
    finish() {
      const end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true);
      end.setUint16(8, directory.length, true);
      end.setUint16(10, directory.length, true);
      end.setUint32(12, directorySize, true);
      end.setUint32(16, offset, true);
      return new Blob([...parts, ...directory, end], { type: 'application/zip' });
    },
  };
}
