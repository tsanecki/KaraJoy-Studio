const { inflateRawSync } = require("node:zlib");
const MAX = 256 * 1024 * 1024;
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
function crc(b) {
  let c = 0xffffffff;
  for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function valid(n) {
  return (
    typeof n === "string" &&
    n.length <= 512 &&
    !n.includes("\\") &&
    !n.includes("\0") &&
    !n.includes(":") &&
    n.split("/").every((p) => p && p !== "." && p !== "..")
  );
}
function pack(entries) {
  let offset = 0,
    local = [],
    central = [];
  if (entries.size > 4096) throw Error("Too many entries");
  for (const [name, b] of entries) {
    if (!valid(name) || !Buffer.isBuffer(b) || b.length > MAX)
      throw Error("Invalid entry");
    const n = Buffer.from(name),
      c = crc(b),
      h = Buffer.alloc(30),
      d = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x800, 6);
    h.writeUInt32LE(c, 14);
    h.writeUInt32LE(b.length, 18);
    h.writeUInt32LE(b.length, 22);
    h.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50);
    d.writeUInt16LE(20, 4);
    d.writeUInt16LE(20, 6);
    d.writeUInt16LE(0x800, 8);
    d.writeUInt32LE(c, 16);
    d.writeUInt32LE(b.length, 20);
    d.writeUInt32LE(b.length, 24);
    d.writeUInt16LE(n.length, 28);
    d.writeUInt32LE(offset, 42);
    local.push(h, n, b);
    central.push(d, n);
    offset += h.length + n.length + b.length;
    if (offset > MAX) throw Error("Archive too large");
  }
  const dir = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.size, 8);
  end.writeUInt16LE(entries.size, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dir, end]);
}
function unpack(b, onlyName) {
  if (b.length > MAX || b.length < 22) throw Error("Invalid ZIP size");
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
    if (
      b.readUInt32LE(i) === 0x06054b50 &&
      i + 22 + b.readUInt16LE(i + 20) === b.length
    ) {
      e = i;
      break;
    }
  if (e < 0) throw Error("ZIP directory missing");
  const count = b.readUInt16LE(e + 10),
    size = b.readUInt32LE(e + 12),
    start = b.readUInt32LE(e + 16);
  if (
    b.readUInt32LE(e + 4) !== 0 ||
    b.readUInt16LE(e + 8) !== count ||
    count > 4096 ||
    start + size !== e
  )
    throw Error("Unsupported ZIP directory");
  let p = start,
    total = 0;
  const out = new Map(),
    seen = new Set();
  for (let i = 0; i < count; i++) {
    if (p + 46 > e || b.readUInt32LE(p) !== 0x02014b50)
      throw Error("Bad ZIP entry");
    const flags = b.readUInt16LE(p + 8),
      method = b.readUInt16LE(p + 10),
      c = b.readUInt32LE(p + 16),
      z = b.readUInt32LE(p + 20),
      n = b.readUInt32LE(p + 24),
      nl = b.readUInt16LE(p + 28),
      xl = b.readUInt16LE(p + 30),
      cl = b.readUInt16LE(p + 32),
      o = b.readUInt32LE(p + 42);
    if (
      p + 46 + nl + xl + cl > e ||
      o + 30 > start ||
      b.readUInt32LE(o) !== 0x04034b50 ||
      flags & 1 ||
      ![0, 8].includes(method)
    )
      throw Error("Unsupported ZIP entry");
    const name = b.subarray(p + 46, p + 46 + nl).toString("utf8");
    p += 46 + nl + xl + cl;
    const off = o + 30 + b.readUInt16LE(o + 26) + b.readUInt16LE(o + 28);
    total += n;
    if (total > MAX || off + z > start || off < o + 30)
      throw Error("ZIP bounds exceeded");
    if (name.endsWith("/") && n === 0) continue;
    if (!valid(name) || seen.has(name)) throw Error("Invalid ZIP path");
    seen.add(name);
    if (onlyName && !onlyName(name)) continue;
    const data =
      method === 0
        ? b.subarray(off, off + z)
        : inflateRawSync(b.subarray(off, off + z), {
            maxOutputLength: Math.max(1, n),
          });
    if (data.length !== n || crc(data) !== c)
      throw Error("ZIP checksum mismatch");
    out.set(name, data);
  }
  if (p !== e) throw Error("ZIP directory size mismatch");
  return out;
}
module.exports = { pack, unpack, MAX, valid, crc };
