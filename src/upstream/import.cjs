const Milk = require("./milkdrop.js"),
  KfnMilk = require("./kfn-milkdrop.cjs");
const { createDecipheriv } = require("node:crypto");
const path = require("node:path");
const { unpack, MAX } = require("./zip.cjs");
const K = require("./kj.cjs");
const Meta = require("./kfn-metadata.cjs"),
  Media = require("./kfn-media.cjs");
const { mapText } = require("./kfn-effects.cjs");
const { mapSprites, mapPagination } = require("./kfn-sprites.cjs");
const { transcodeVideo, transcodeVideoAsync } = require("./video.cjs");
const base = (n) => n.replace(/\\/g, "/").split("/").pop().toLowerCase();
const ext = (n) => base(n).split(".").pop();
function text(b) {
  if (b[0] === 255 && b[1] === 254)
    return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 254 && b[1] === 255)
    return new TextDecoder("utf-16be").decode(b);
  try {
    return new TextDecoder("utf-8", { fatal: true })
      .decode(b)
      .replace(/\0+$/, "");
  } catch {
    return new TextDecoder("windows-1250").decode(b).replace(/\0+$/, "");
  }
}
function readKfnContainer(b, onlyName) {
  if (b.length > MAX) throw Error("KFN too large");
  if (b.subarray(0, 2).toString() === "PK")
    return {
      header: [],
      entries: [...unpack(b, onlyName)].map(([name, data]) => ({ name, data })),
    };
  if (b.subarray(0, 4).toString() !== "KFNB")
    throw Error("Only KFNB and ZIP KFN supported");
  let p = 4;
  const take = (n) => {
    if (n < 0 || p + n > b.length) throw Error("Truncated KFN");
    const x = b.subarray(p, p + n);
    p += n;
    return x;
  };
  const u = () => take(4).readUInt32LE();
  let end = false,
    key,
    header = [];
  for (let i = 0; i < 1024; i++) {
    const tag = take(4).toString(),
      type = take(1)[0],
      n = u();
    if (type === 2) {
      if (n > 1048576) throw Error("Oversized header");
      const x = take(n);
      if (tag === "FLID") {
        key = x;
        header.push({
          tag,
          type,
          keyPresent: x.some((v) => v !== 0),
          length: x.length,
        });
      } else
        header.push({
          tag,
          type,
          value: text(x),
          rawBase64: x.toString("base64"),
        });
    } else if (type === 1) header.push({ tag, type, value: n });
    else throw Error("Unknown header type");
    if (p > 4 * 1024 * 1024) throw Error("Oversized total KFN header");
    if (tag === "ENDH") {
      end = true;
      break;
    }
  }
  if (!end) throw Error("Missing ENDH");
  const count = u();
  if (count > 4096) throw Error("Too many entries");
  let dir = [];
  for (let i = 0; i < count; i++) {
    const n = u();
    if (n < 1 || n > 16384) throw Error("Invalid KFN name");
    dir.push({
      name: text(take(n)),
      kind: u(),
      real: u(),
      offset: u(),
      stored: u(),
      flags: u(),
    });
  }
  let total = 0;
  const entries = dir.flatMap((d) => {
    total += d.stored;
    if (total > MAX || p + d.offset + d.stored > b.length || d.real > d.stored)
      throw Error("KFN asset bounds");
    if (onlyName && !onlyName(d.name)) return [];
    let data = b.subarray(p + d.offset, p + d.offset + d.stored);
    if (d.flags === 1) {
      if (key?.length !== 16 || !key.some((v) => v !== 0) || data.length % 16)
        throw Error("Missing embedded key or invalid AES");
      const c = createDecipheriv("aes-128-ecb", key, null);
      c.setAutoPadding(false);
      data = Buffer.concat([c.update(data), c.final()]);
    } else if (d.flags !== 0 || d.real !== d.stored)
      throw Error("Unsupported KFN asset encoding");
    return [{ ...d, data: data.subarray(0, d.real) }];
  });
  return { header, entries };
}
function readKfn(b) {
  return readKfnContainer(b).entries;
}
// KFN may mix UTF-8 lyric fields with legacy ANSI filename fields.
function iniText(b) {
  if ((b[0] === 255 && b[1] === 254) || (b[0] === 254 && b[1] === 255))
    return text(b);
  return b
    .toString("latin1")
    .split(/\r\n|\n|\r/)
    .map((line) => text(Buffer.from(line, "latin1")))
    .join("\n");
}
function sections(s) {
  let out = new Map(),
    cur = new Map();
  out.set("", cur);
  for (const l of s.split(/\r?\n|\r/)) {
    const t = l.trim();
    if (!t || /^[;#]/.test(t)) continue;
    if (/^\[.*\]$/.test(t)) {
      const n = t.slice(1, -1).toLowerCase();
      cur = out.get(n) || new Map();
      out.set(n, cur);
    } else if (l.includes("=")) {
      const p = l.indexOf("=");
      cur.set(l.slice(0, p).trim().toLowerCase(), l.slice(p + 1).trim());
    }
  }
  return out;
}
const indexed = (m, p) =>
  [...m]
    .filter(([k]) => new RegExp("^" + p + "\\d+$").test(k))
    .sort((a, b) => +a[0].slice(p.length) - +b[0].slice(p.length))
    .map((x) => x[1]);
function tokens(l) {
  return [...l.matchAll(/([^ /]+)([ /]*)/g)].map(([, w, s]) =>
    w === "_"
      ? s
        ? " "
        : ""
      : w.replace(/_/g, " ") + (s.includes(" ") ? " " : ""),
  );
}
// KFN colors are interpreted as RRGGBB[AA]; pixel/layout mapping is approximate.
function color(value, fallback) {
  return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value || "")
    ? value.toUpperCase()
    : fallback;
}
function on(value) {
  return value === "1" || value === "-1";
}
// Calibrated against a 1280x720-normalized KFN capture. Do not override
// changes to the trajectory itself or normal paged lyrics.
function kfnLayout(s) {
  const events = [...s].filter(([key]) => /^anim\d+$/.test(key));
  if (Number(s.get("nbanim") || 0) !== events.length) return;
  if (
    events.length &&
    (s.get("id") !== "1" ||
      events.some(
        ([, raw]) =>
          !raw
            .split("|")
            .slice(1)
            .every((a) =>
              /^(ChgColActiveColor:|ChgSelTextEffect:Trajectory=(LittleShake|NoEffect)(\*|$))/.test(
                a,
              ),
            ),
      ))
  )
    return;
  if (s.get("id") === "1") {
    const [name, ...args] = (s.get("trajectory") || "").split("*");
    if (
      name === "PlainBottomToTop" &&
      Number(args[0] ?? 1) >= 0.25 &&
      Number(args[0] ?? 1) <= 4 &&
      args.slice(1).every((x) => Number(x) === 1) &&
      !["linecount", "preview", "fixed"].some((k) => s.has(k)) &&
      (!s.has("seltexteffect") ||
        s.get("seltexteffect").split("*")[0] === "NoEffect")
    )
      return "scroll";
  }
  if (
    s.get("id") !== "2" ||
    s.get("fixed") !== "0" ||
    s.get("preview") !== "0" ||
    s.has("trajectory")
  )
    return;
  const count = Number(s.get("linecount"));
  if (s.has("activecolor") && s.get("activecolor") !== s.get("inactivecolor")) {
    if (count === 1) return "voice";
    if (count === 2 && s.has("inactivecolor") && on(s.get("isfill")))
      return "voicePair";
    // Some Studio ID=2 backing tracks reserve four (or more) slots but
    // explicitly separate two-line stanzas with empty TextN rows. The
    // empty rows are page boundaries, not timed syllables. Recognize only
    // fully synchronized, repeated pairs below the stage centre; leave
    // ordinary/dynamic pagination and incomplete imports unchanged.
    if (
      Number.isInteger(count) && count > 2 && count <= 64 &&
      Number(s.get("offsety")) < 0 && s.has("inactivecolor") &&
      on(s.get("isfill"))
    ) {
      const rows = indexed(s, "text");
      const groups = rows.join("\n").trim().split(/\n(?:[ \t]*\n)+/);
      const syncCount = indexed(s, "sync").flatMap((x) => x.split(",")).length;
      if (
        groups.length > 1 &&
        groups.every((g) => g.split("\n").length === 2) &&
        rows.flatMap(tokens).length === syncCount
      )
        return "voicePairSeparated";
    }
  }
  if (
    count > 1 &&
    count <= 64 &&
    s.has("activecolor") &&
    s.get("activecolor") === s.get("inactivecolor") &&
    indexed(s, "text").filter((x) => x.trim()).length <= count
  )
    return "caption";
}
// The four legacy diagonal presets are continuous travel through the stage,
// not a normalized interpolation over the length of each row. Limit this
// calibration to static, standard Studio presets (no pagination/animations).
const diagonalDirections = {
  PlainTopToBottom: [0, -48],
  BottomRightToTopLeft: [32, 48],
  BottomLeftToTopRight: [-32, 48],
  TopRightToBottomLeft: [-32, -48],
  TopLeftToBottomRight: [32, -48],
};
function diagonalMotion(s) {
  if (
    s.get("id") !== "1" ||
    ["linecount", "preview", "fixed"].some((k) => s.has(k)) ||
    Number(s.get("nbanim") || 0) !== 0 ||
    [...s.keys()].some((k) => /^anim\d+$/.test(k))
  )
    return;
  const [name, ...args] = (s.get("trajectory") || "").split("*");
  if (
    !Object.hasOwn(diagonalDirections, name) ||
    args.length > 4 ||
    args.slice(1).some((x) => Number(x) !== 1)
  )
    return;
  const speed = Number(args[0] ?? 1);
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) return;
  const [x, y] = diagonalDirections[name];
  return { x: x * speed, y: y * speed };
}
// Studio's packed legacy font value: low byte is the size; 0x100/0x200
// are consistent with bold/italic in the supplied capture (790 = 0x316).
// Unknown flags retain the legacy sizing heuristic instead of being decoded.
function packedFont(raw) {
  const value = Number(raw),
    size = value % 256;
  if (
    !Number.isInteger(value) ||
    value < 256 ||
    value > 1023 ||
    size < 1 ||
    size > 160
  )
    return null;
  return {
    fontSize: Math.max(12, Math.min(160, (size * 42) / 22)),
    fontWeight: value & 256 ? "bold" : "normal",
    fontStyle: value & 512 ? "italic" : "normal",
  };
}
function lyricStyle(s, index) {
  const style = baseLyricStyle(s, index),
    layout = kfnLayout(s),
    motion = diagonalMotion(s);
  const rawFont = (s.get("font") || "").split("*")[1];
  const font = packedFont(rawFont);
  if (font) Object.assign(style, font);
  const [trajectory, ...params] = (s.get("trajectory") || "").split("*");
  const speed = Number(params[0] ?? 1);
  const hasPagination = ["linecount", "preview", "fixed"].some((k) => s.has(k));
  const changesTrajectory = Media.events(s).some((e) => e.cmd === "ChgTrajectory");
  const supportedSpeed =
    params.length <= 4 && Number.isFinite(speed) && speed >= 0.25 && speed <= 4;
  const offsetY = Number(s.get("offsety") || 0);
  const travelY = Math.max(
    70,
    Math.min(650, 360 - (Number.isFinite(offsetY) ? offsetY : 0) * 1.5),
  );
  if (
    s.get("id") === "1" && !hasPagination && !changesTrajectory && supportedSpeed
  ) {
    // Measured vertical travel in the Studio 1.x reference: rows are
    // anchored to the midpoint of their first and last onset, not to
    // the beginning of each row. This is separate from diagonal presets.
    if (
      trajectory === "PlainTopToBottom" && params.slice(1).every((v) => +v === 1)
    ) {
      style.kfnLayout = "fall";
      style.kfnSpeed = speed;
      style.y = travelY;
      style.lookAhead = Math.round(6000 / speed);
      style.hold = 200;
      if (!font && Number.isInteger(+rawFont) && +rawFont > 0 && +rawFont <= 160)
        Object.assign(style, {
          fontSize: Math.max(12, Math.min(160, (+rawFont * 42) / 22)),
          fontWeight: "normal",
        });
      return style;
    }
    const depthFactor = Number(params[3] ?? 1);
    if (
      trajectory === "BackToFront1" && params.slice(1, 3).every((v) => +v === 1) &&
      Number.isFinite(depthFactor) && depthFactor >= 0.25 && depthFactor <= 4
    ) {
      style.kfnLayout = "perspectiveTravel";
      style.kfnSpeed = speed;
      style.kfnDepthFactor = depthFactor;
      style.y = travelY;
      style.lookAhead = Math.round(8000 / speed);
      style.hold = 200;
      if (font)
        style.fontSize = Math.max(12, Math.min(160, ((+rawFont % 256) * 7) / 3));
      return style;
    }
  }
  if (motion) {
    const raw = Number((s.get("font") || "").split("*")[1]);
    if (!font && Number.isInteger(raw) && raw >= 1 && raw <= 160)
      Object.assign(style, {
        fontSize: Math.max(12, Math.min(160, (raw * 42) / 22)),
        fontWeight: "normal",
        fontStyle: "normal",
      });
    style.kfnLayout = "diagonal";
    style.kfnMotion = motion;
    style.lookAhead = Math.round((5000 * 48) / Math.abs(motion.y));
    style.hold = 200;
    if (on(s.get("isfade"))) style.fadeIn = 600;
    return style;
  }
  if (s.get("id") === "1" && (s.get("trajectory") || "").split("*")[0] === "BackToFront1") {
    style.kfnLayout = "perspective";
    style.y = 360;
    style.lookAhead = 5000;
    style.hold = 200;
    return style;
  }
  // Large serialized Studio font values are not pixel sizes. Reference
  // footage for the diagonal text preset gives approximately 42 scene pixels.
  if (!layout) {
    if (!font && Number((s.get("font") || "").split("*")[1]) > 160)
      style.fontSize = 42;
    return style;
  }
  const offset = Number(s.get("offsety") || 0);
  style.y = Math.max(
    60,
    Math.min(660, 360 - (Number.isFinite(offset) ? offset : 0) * 1.5),
  );
  if (!font) {
    style.fontWeight = "normal";
    style.fontSize = Math.max(12, style.fontSize * 0.8);
  }
  style.kfnLayout = layout;
  if (layout === "voicePairSeparated") {
    // Measured in a 720-high scene: the centre of the authored pair at
    // OffsetY=-230 is ~636, and the baselines are ~66 px apart.
    // Stationary text is less horizontally compressed than moving text.
    const halfStep = style.fontSize * 0.75;
    style.y = Math.max(halfStep + style.fontSize / 2,
      Math.min(720 - halfStep - style.fontSize / 2,
        360 - (Number.isFinite(offset) ? offset : 0) * 1.2));
  }
  if (layout === "scroll")
    style.kfnSpeed = Number(s.get("trajectory").split("*")[1] ?? 1);
  style.lookAhead =
    layout === "scroll" ? Math.round(5000 / style.kfnSpeed) :
      layout === "voicePairSeparated" ? 1300 : 1500;
  return style;
}
function baseLyricStyle(s, index) {
  const [family, rawSize] = (s.get("font") || "").split("*");
  const size = Number(rawSize);
  const offsetX = Number(s.get("offsetx") || 0),
    offsetY = Number(s.get("offsety") || 0);
  const frame = /^Frame(\d+)$/i.exec(s.get("frametype") || "");
  const credits = s.get("id") === "2";
  const trajectory = (s.get("trajectory") || "").split("*")[0];
  return {
    x: 640 + (Number.isFinite(offsetX) ? offsetX : 0),
    y: Math.max(
      70,
      Math.min(
        650,
        (credits ? 360 : 360 + index * 110) +
          (Number.isFinite(offsetY) ? offsetY : 0),
      ),
    ),
    fontSize:
      Number.isFinite(size) && size > 0
        ? Math.min(160, Math.max(12, size * 2.5))
        : 56,
    ...(family && /^[\p{L}\p{N} _.-]{1,80}$/u.test(family)
      ? { fontFamily: family }
      : {}),
    fill: color(s.get("inactivecolor"), "#FFFFFF"),
    highlight: color(s.get("activecolor"), "#FFE25A"),
    outline: color(
      s.get("inactiveframecolor") || s.get("framecolor"),
      "#000000",
    ),
    activeOutline: color(s.get("framecolor"), "#000000"),
    outlineWidth: frame ? Math.min(12, +frame[1] * 2) : 5,
    alignment:
      { left: "left", right: "right", center: "center" }[
        (s.get("alignment") || "").toLowerCase()
      ] || "center",
    lookAhead: 1500,
    hold: 200,
    ...(on(s.get("isfade")) ? { fadeIn: 400, fadeOut: 200 } : {}),
    ...(trajectory === "PlainBottomToTop"
      ? { enterOffsetY: 50, exitOffsetY: -50 }
      : {}),
    ...(credits ? { lookAhead: 0 } : {}),
  };
}
// Legacy opacity-only helper retained for API/regression tests. The importer now uses kfn-media.cjs.
function mediaOpacity(s, field, effect, n, warnings) {
  const initial = color(s.get(field), "#FFFFFFFF");
  const alpha = (c) => (c.length === 9 ? parseInt(c.slice(7), 16) / 255 : 1);
  let keys = [{ t: 0, value: alpha(initial) }],
    events = [];
  if (initial.slice(1, 7) !== "FFFFFF")
    warnings.push(n + ": initial RGB tint not mapped");
  for (const a of indexed(s, "anim")) {
    const m = /^(\d+)\|([^:]+):(.*)$/.exec(a);
    const params = new Map(
      (m?.[3] || "").split(",").map((p) => p.split("=").map((x) => x.trim())),
    );
    const target = params.get("TargetColor"),
      fade = Number(params.get("FadeTime"));
    if (
      !m ||
      m[2] !== effect ||
      !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(target || "") ||
      !params.has("FadeTime") ||
      !Number.isFinite(fade) ||
      fade < 0 ||
      fade > 3600 ||
      !Number.isSafeInteger(Number(m[1]) * 10)
    ) {
      warnings.push(n + ": unmapped media animation " + a.slice(0, 100));
      continue;
    }
    if (target.slice(1, 7).toUpperCase() !== "FFFFFF")
      warnings.push(n + ": animated RGB tint not mapped");
    events.push({
      t: Number(m[1]) * 10,
      d: Math.round(fade * 1000),
      v: alpha(target),
    });
  }
  const { sample } = require("./timeline.js");
  for (const { t, d, v } of events.sort((a, b) => a.t - b.t)) {
    const current = sample(keys, t);
    const before = t > 0 ? sample(keys, t - 1) : current;
    keys = keys.filter((k) => k.t < t);
    if (d) {
      keys.push({ t, value: current }, { t: t + d, value: v });
    } else {
      if (t > 0) {
        if (keys.at(-1)?.t === t - 1) {
          keys.at(-1).easing = "step";
        } else {
          keys.push({ t: t - 1, value: before, easing: "step" });
        }
      }
      keys.push({ t, value: v });
    }
  }
  if (events.length)
    warnings.push(
      n +
        ": alpha animations mapped; FadeTime assumed seconds, reference playback pending",
    );
  return {
    opacity: alpha(initial),
    ...(events.length ? { animations: [{ property: "opacity", keys }] } : {}),
  };
}
// KFN SyncN contains onset markers, not reliable explicit note-off times.
// A blank source row is a stronger break cue; do not cap intra-line notes,
// static title/credit layers, native KJ, or normal short line transitions.
function shortenKfnLineEnds(lines, rowIndices, rows, section) {
  const voice = ["voice", "voicePair", "voicePairSeparated"].includes(kfnLayout(section));
  const staticLabels =
    section.get("id") === "2" &&
    section.get("linecount") === "1" &&
    section.get("preview") === "0" &&
    !section.has("trajectory") &&
    section.has("activecolor") &&
    section.get("activecolor") === section.get("inactivecolor");
  if (
    !staticLabels &&
    !voice &&
    (section.get("id") !== "1" ||
      (section.get("trajectory") || "").split("*")[0] === "Still")
  )
    return [];
  const changes = [];
  for (let i = 0; i < lines.length; i++) {
    const r = lines[i],
      last = r.segments.at(-1),
      next = lines[i + 1];
    if (!last || !next) continue;
    const blank = rows
      .slice(rowIndices[i] + 1, rowIndices[i + 1])
      .some((x) => !x.trim());
    const gap = last.end - last.start;
    if (gap < (blank ? 3000 : 6000)) continue;
    // A split, unhighlighted "Instr/umental" followed by a blank row
    // uses its second sync as a release cue. Keep the importer's minimum
    // segment duration and the normal display hold. Leave credits alone.
    if (staticLabels && (
      !blank || r.segments.length !== 2 ||
      last.start <= r.start ||
      !/^instrumental$/i.test(rows[rowIndices[i]].replace("/", "").trim())
    )) continue;
    const end = staticLabels
      ? last.start + 40
      : Math.min(last.end, last.start + 1500, next.start);
    if (end <= last.start || end === last.end) continue;
    changes.push({
      rowIndex: rowIndices[i],
      start: last.start,
      originalEnd: last.end,
      end,
      blankRow: blank,
    });
    last.end = end;
    r.end = Math.max(...r.segments.map((p) => p.end));
  }
  return changes;
}
function dropAsset(k, id) {
  const a = k.manifest.assets.find((x) => x.id === id);
  if (!a) return;
  k.manifest.assets = k.manifest.assets.filter((x) => x.id !== id);
  k.files.delete(a.path);
  k.manifest.audio = k.manifest.audio.filter((x) => x.asset !== id);
}
function* kfnSteps(b, name) {
  yield { stage: "read", percent: 5 };
  const { entries, header } = readKfnContainer(b),
    song = entries.find((e) => base(e.name) === "song.ini");
  if (!song) throw Error("Missing Song.ini");
  const sec = sections(iniText(song.data)),
    g = sec.get("general") || new Map(),
    meta = Meta.metadata(header, g),
    rawGenre = meta.fields.genre ?? meta.fields.genreid,
    genre =
      rawGenre !== undefined &&
      rawGenre !== null &&
      !["", "-1", "4294967295"].includes(String(rawGenre).trim())
        ? String(rawGenre).trim()
        : "",
    k = K.create(
      String(meta.fields.title || path.parse(name).name),
      String(meta.fields.artist || ""),
      genre,
    );
  k.scene.background = "#000000";
  k.manifest.extensions.kfnMetadata = meta.fields;
  k.manifest.extensions.kfnMetadataOrigins = meta.origins;
  if (header.length) k.manifest.extensions.kfnHeader = header;
  const warnings = [
    "KFN: approximate text timing and layout; unsupported effects retained in source.",
  ];
  const order = new Map([...sec.keys()].map((n, i) => [n, i]));
  const layerOrder = new Map();
  const add = (n, l) => {
    layerOrder.set(l.id, order.get(n));
    k.scene.layers.push(l);
  };
  yield { stage: "assets", percent: 10 };
  let ai = 0;
  for (const e of entries) {
    const id = K.asset(k, e.name, e.data);
    e.id = id;
    const a = k.manifest.assets.at(-1);
    if (a.mime.startsWith("audio/"))
      k.manifest.audio.push({
        asset: id,
        role: "alternate",
        gain: 1,
        name: e.name,
      });
    yield {
      stage: "assets",
      percent: 10 + 10 * (++ai / entries.length),
      index: ai,
      total: entries.length,
    };
  }
  const resolve = Meta.resolver(entries),
    assetFor = (filename, mime) => {
      const id = resolve(filename)?.id;
      return (
        k.manifest.assets.find((a) => a.id === id && a.mime.startsWith(mime))
          ?.id ?? null
      );
    };
  if (!k.manifest.audio.length) throw Error("No supported audio in KFN");
  k.manifest.extensions.kfnAudio = Meta.audio(
    k,
    g,
    sec.get("mp3music") || new Map(),
    header,
    resolve,
    warnings,
  );
  const videoExt = new Set([
    "avi",
    "mpg",
    "mpeg",
    "wmv",
    "mov",
    "mkv",
    "flv",
    "mp4",
    "webm",
    "m4v",
  ]);
  let vi = 0,
    converted = 0,
    convertedSourceIds = [];
  const videoTotal = [...sec.values()].filter((s) => {
    const filename = s.get("videofile");
    if (!filename || s.get("enabled") === "0") return false;
    const e = resolve(filename);
    return e && videoExt.has(ext(e.name)) && ext(e.name) !== "webm";
  }).length;
  for (const [n, s] of sec) {
    const filename = s.get("videofile");
    if (!filename || s.get("enabled") === "0") continue;
    const e = resolve(filename);
    if (!e || !videoExt.has(ext(e.name))) {
      warnings.push(n + ": missing or unsupported video " + filename);
      continue;
    }
    let id = e.id;
    if (ext(e.name) !== "webm") {
      try {
        id = K.asset(
          k,
          path.parse(e.name).name + ".webm",
          yield {
            video: e.data,
            name: e.name,
            index: ++converted,
            total: videoTotal,
          },
        );
        convertedSourceIds.push(e.id);
        warnings.push(n + ": video converted to WebM");
      } catch (err) {
        warnings.push(n + ": " + err.message);
        continue;
      }
    }
    const zoom = Number(s.get("zoomscale") || 100) / 100;
    const offsetX = Number(s.get("offsetx") || 0),
      offsetY = Number(s.get("offsety") || 0);
    add(n, {
      id: "video" + vi++,
      type: "video",
      asset: id,
      ...Media.map(s, "video", null, () => null, n, warnings).style,
      x: 640 + (Number.isFinite(offsetX) ? offsetX : 0),
      y: 360 + (Number.isFinite(offsetY) ? offsetY : 0),
      width: 1280,
      height: 720,
      scaleX: Number.isFinite(zoom) && zoom > 0 ? zoom : 1,
      scaleY: Number.isFinite(zoom) && zoom > 0 ? zoom : 1,
      fit: "contain",
      start: 0,
      sourceOffset: Math.max(0, Number(s.get("seektime") || 0) * 10) || 0,
      loop: s.get("loopvideo") === "1" || s.get("loopvideo") === "-1",
      holdLastFrame:
        s.get("displaylastframe") === "1" || s.get("displaylastframe") === "-1",
    });
    if (s.get("playatstart") === "0")
      warnings.push(n + ": delayed video start not mapped");
  }
  for (const id of new Set(convertedSourceIds)) dropAsset(k, id);
  let mi = 0;
  for (const [n, s] of sec) {
    if (s.get("id") !== "53" || s.get("enabled") === "0") continue;
    if (mi >= 4) {
      warnings.push(n + ": MilkDrop layer limit");
      continue;
    }
    const l = KfnMilk.map(
      s,
      n,
      (f) => {
        const id = assetFor(f, "application/x-milkdrop");
        return (
          k.manifest.assets.find((a) => a.id === id && a.size <= 262144)?.id ??
          null
        );
      },
      warnings,
    );
    if (!l) continue;
    for (const id of new Set(
      [
        l.visualization.presetAsset,
        ...l.visualization.events
          .filter((e) => e.property === "preset")
          .map((e) => e.value),
      ].filter(Boolean),
    )) {
      try {
        const a = k.manifest.assets.find((a) => a.id === id);
        const b = k.files.get(a.path);
        if (b.length > 262144) throw Error("preset too large");
        for (const issue of Milk.parsePreset(iniText(b), { butterchurn: true })
          .warnings)
          warnings.push(n + ": " + a.name + ": " + issue);
      } catch (e) {
        warnings.push(n + ": MilkDrop preset not renderable: " + e.message);
      }
    }
    add(n, { id: "milk" + mi++, ...l });
  }
  yield { stage: "lyrics", percent: 82 };
  let imageCount = 0,
    solidCount = 0;
  for (const [n, s] of sec) {
    if (s.get("enabled") === "0") continue;
    const filename = s.get("libimage"),
      switches = Media.events(s).some((e) => e.cmd === "ChgBgImg"),
      bgColor = Media.events(s).some((e) => e.cmd === "ChgColColor");
    if (!filename && !switches && !bgColor) {
      if (s.get("id") === "51" && s.has("color")) {
        const fill = color(s.get("color"), "#000000");
        add(n, {
          id: "solid" + solidCount++,
          type: "solid",
          x: 640,
          y: 360,
          width: 1280,
          height: 720,
          fill,
        });
      }
      continue;
    }
    const initial = assetFor(filename, "image/");
    if (filename && !initial)
      warnings.push(n + ": missing or ambiguous image " + filename);
    const mapped = Media.map(
      s,
      "image",
      initial,
      (f) => assetFor(f, "image/"),
      n,
      warnings,
    );
    if (mapped.fill)
      add(n, {
        id: "solid" + solidCount++,
        type: "solid",
        x: 640,
        y: 360,
        width: 1280,
        height: 720,
        fill: color(s.get("color"), "#000000"),
        mediaEffects: mapped.fill,
      });
    if (mapped.firstImage) {
      const x = Number(s.get("offsetx") || 0),
        y = Number(s.get("offsety") || 0);
      add(n, {
        id: "bg" + imageCount++,
        type: "image",
        asset: mapped.firstImage,
        ...mapped.style,
        x: 640 + (Number.isFinite(x) ? x : 0),
        y: 360 + (Number.isFinite(y) ? y : 0),
        width: 1280,
        height: 720,
        // Studio ID=51 stretches the picture over its authored stage;
        // fitting each differently shaped photo separately changes the framing.
        fit: s.get("id") === "51" ? "stretch" : "contain",
      });
      k.scene.background = color(s.get("color"), "#000000");
    }
  }
  let si = 0;
  const spriteAssets = new Set();
  for (const [n, s] of sec) {
    if (s.get("enabled") === "0") continue;
    for (const l of mapSprites(
      s,
      n,
      (filename) => {
        return assetFor(filename, "image/");
      },
      warnings,
    )) {
      spriteAssets.add(l.asset);
      if (k.scene.layers.length >= 256) {
        warnings.push(n + ": sprite layer limit reached");
        break;
      }
      add(n, { id: "sprite" + si++, ...l });
    }
  }
  if (si) k.manifest.requiredFeatures.push("sprites-v1");
  const fallbackImage = k.manifest.assets.find(
    (a) => a.mime.startsWith("image/") && !spriteAssets.has(a.id),
  );
  if (
    fallbackImage &&
    !vi &&
    !imageCount &&
    !solidCount &&
    ![...sec.values()].some(
      (s) =>
        s.get("enabled") !== "0" &&
        (s.get("id") === "51" ||
          s.get("libimage") ||
          s.get("videofile") ||
          Media.events(s).some((e) => e.cmd === "ChgBgImg")),
    )
  )
    k.scene.layers.push({
      id: "bg",
      type: "image",
      asset: fallbackImage.id,
      x: 640,
      y: 360,
      width: 1280,
      height: 720,
      opacity: 0.65,
    });
  let li = 0;
  const timingIssues = [],
    inferredLineEnds = [];
  for (const [n, s] of sec) {
    if (s.get("enabled") === "0") continue;
    const rows = indexed(s, "text"),
      ts = indexed(s, "sync")
        .flatMap((x) => x.split(","))
        .map((x) => Number(x.trim()) * 10);
    if (!rows.length || !ts.length) continue;
    if (
      ts.some((x, i) => !Number.isFinite(x) || x < 0 || (i && x < ts[i - 1]))
    ) {
      warnings.push(n + ": invalid timestamps");
      continue;
    }
    const rowTiming =
      rows.length === ts.length && rows.flatMap(tokens).length !== ts.length;
    let i = 0,
      lines = [],
      rowIndices = [],
      unmapped = [];
    for (const [rowIndex, row] of rows.entries()) {
      let segments = [],
        missing = [];
      for (const token of rowTiming ? [row.replace(/_/g, " ")] : tokens(row)) {
        if (i >= ts.length) {
          missing.push(token);
          continue;
        }
        const start = ts[i],
          end = Math.max(start + 40, ts[++i] ?? start + 600);
        segments.push({ text: token, start, end });
      }
      if (missing.length)
        unmapped.push({
          rowIndex,
          text: missing.join(""),
          segmentCount: missing.length,
        });
      if (segments.length && segments.some((p) => p.text.trim())) {
        lines.push({
          start: segments[0].start,
          end: Math.max(...segments.map((p) => p.end)),
          segments,
        });
        rowIndices.push(rowIndex);
      }
    }
    if (!rowTiming && rows.flatMap(tokens).length !== ts.length) {
      const count = rows.flatMap(tokens).length;
      warnings.push(
        `${n}: ${count} text segments / ${ts.length} timestamps; ${unmapped.length} rows with unmapped text; no times invented`,
      );
      timingIssues.push({
        section: n,
        segmentCount: count,
        timestampCount: ts.length,
        unmapped,
        unusedTimestamps: ts.slice(i),
      });
    }
    if (lines.length) {
      const changes = shortenKfnLineEnds(lines, rowIndices, rows, s);
      if (changes.length) {
        inferredLineEnds.push({ section: n, layer: "lyrics" + li, changes });
        warnings.push(
          n +
            ": " +
            changes.length +
            " inferred line ends shortened at long gaps (heuristic)",
        );
      }
      const pagination = mapPagination(s, n, warnings);
      if (pagination && !k.manifest.requiredFeatures.includes("pagination-v1"))
        k.manifest.requiredFeatures.push("pagination-v1");
      const family = (s.get("font") || "").split("*")[0],
        fontAsset = assetFor(family, "font/");
      if (!fontAsset && /\.(ttf|otf|woff2?)$/i.test(family))
        warnings.push(n + ": embedded font missing or ambiguous " + family);
      const style = lyricStyle(s, li);
      add(n, {
        id: "lyrics" + li++,
        type: "lyrics",
        ...style,
        ...(fontAsset ? { fontAsset } : {}),
        textEffects: mapText(s, n, warnings, style.kfnLayout),
        ...(pagination ? { pagination } : {}),
        lines,
      });
    }
  }
  k.scene.layers.sort(
    (a, b) =>
      (a.type === "solid" ? 0 : 1) - (b.type === "solid" ? 0 : 1) ||
      (layerOrder.get(a.id) ?? -1) - (layerOrder.get(b.id) ?? -1),
  );
  if (k.scene.layers.some((l) => l.animations?.length))
    k.manifest.requiredFeatures.push("timeline-v1");
  if (li || imageCount) {
    k.manifest.version = "1.3";
    k.manifest.requiredFeatures.push("visual-style-v1");
  }
  if (li) {
    k.manifest.requiredFeatures.push("text-effects-v1");
    if (k.scene.layers.some((l) => l.kfnLayout === "voicePairSeparated")) {
      k.manifest.requiredFeatures.push("kfn-separated-pairs-v1");
      warnings.push("KFN: explicit two-line backing stanzas use reference-calibrated size, position and timing.");
    }
    warnings.push(
      "KFN: text presets and style transitions use provisional coordinate/time conventions.",
    );
    if (k.scene.layers.some((l) => l.kfnLayout === "diagonal"))
      warnings.push(
        "KFN: static diagonal travel and escape timing use an empirical reference calibration, not exact Studio semantics.",
      );
  }
  if (k.scene.layers.some((l) => l.mediaEffects)) {
    k.manifest.version = "1.4";
    k.manifest.requiredFeatures.push("media-effects-v1");
  }
  if (
    k.scene.layers.some((l) =>
      l.mediaEffects?.events.some((e) =>
        ["fade", "zoom-in", "zoom-out", "zoom-in-fade", "zoom-out-fade"].includes(e.transition),
      ),
    )
  )
    k.manifest.requiredFeatures.push("media-transitions-v2");
  if (k.scene.layers.some((l) => ["fall", "perspectiveTravel"].includes(l.kfnLayout))) {
    k.manifest.requiredFeatures.push("kfn-motion-v2");
    warnings.push(
      "KFN: calibrated vertical/perspective travel and syllable motion; exact Studio projection and color timing remain approximate.",
    );
  }
  if (mi) {
    k.manifest.version = "1.5";
    k.manifest.requiredFeatures.push("milkdrop-v1");
  }
  if (timingIssues.length) k.manifest.extensions.timingIssues = timingIssues;
  if (inferredLineEnds.length)
    k.manifest.extensions.inferredLineEnds = inferredLineEnds;
  for (const [n, s] of sec)
    if (s.get("enabled") !== "0")
      for (const e of Media.events(s))
        if (
          e.cmd === "Countdown" ||
          (s.get("id") !== "53" && ["ChgMDPreset", "ChgMDWave"].includes(e.cmd))
        )
          warnings.push(n + ": unsupported source event " + e.cmd);
  if (!li) warnings.push("No recognized timed lyrics");
  k.files.set("source/Song.ini", song.data);
  k.manifest.extensions.source = {
    format: "KFN",
    name,
    originalIni: "source/Song.ini",
    warnings,
  };
  return k;
}
// Share the same import logic between CLI (sync) and GUI (async).
function importKfn(b, name) {
  const steps = kfnSteps(b, name);
  let next = steps.next();
  while (!next.done) {
    const item = next.value;
    if (item.video) {
      let result;
      try {
        result = transcodeVideo(item.video);
      } catch (e) {
        next = steps.throw(e);
        continue;
      }
      next = steps.next(result);
    } else next = steps.next();
  }
  return next.value;
}
async function importKfnAsync(b, name, report = () => {}) {
  const steps = kfnSteps(b, name);
  let next = steps.next();
  while (!next.done) {
    const item = next.value;
    if (item.video) {
      const { index, total, name } = item;
      const start = 20 + (60 * (index - 1)) / total,
        end = 20 + (60 * index) / total;
      const update = (fraction, seconds, duration) =>
        report({
          stage: "video",
          percent: fraction === null ? null : start + (end - start) * fraction,
          index,
          total,
          name,
          seconds,
          duration,
        });
      update(null, 0, null);
      let result;
      try {
        result = await transcodeVideoAsync(item.video, update);
      } catch (e) {
        report({ stage: "videoSkipped", percent: end, index, total, name });
        next = steps.throw(e);
        continue;
      }
      next = steps.next(result);
    } else {
      report(item);
      next = steps.next();
    }
  }
  return next.value;
}
// Inspect the same decoded container without running FFmpeg or creating a KJ.
function inspectKfn(b, name = "input.kfn") {
  const { header, entries } = readKfnContainer(b),
    song = entries.find((e) => base(e.name) === "song.ini");
  if (!song) throw Error("Missing Song.ini");
  const sec = sections(iniText(song.data)),
    g = sec.get("general") || new Map(),
    meta = Meta.metadata(header, g),
    warnings = [];
  const assets = entries.map((e, i) => {
    e.id = "a" + i;
    return {
      id: e.id,
      name: e.name,
      kind: e.kind ?? null,
      flags: e.flags ?? null,
      storedBytes: e.stored ?? e.data.length,
      decodedBytes: e.data.length,
      mime: K.mime[ext(e.name)] || "application/octet-stream",
    };
  });
  const k = {
    manifest: {
      audio: assets
        .filter((a) => a.mime.startsWith("audio/"))
        .map((a) => ({
          asset: a.id,
          name: a.name,
          role: "alternate",
          gain: 1,
        })),
    },
  };
  const audio = Meta.audio(
    k,
    g,
    sec.get("mp3music") || new Map(),
    header,
    Meta.resolver(entries),
    warnings,
  );
  return {
    name,
    header,
    metadata: meta.fields,
    metadataOrigins: meta.origins,
    assets,
    audio: { ...audio, selectable: k.manifest.audio },
    effects: [...sec]
      .filter(([n]) => /^eff\d+$/.test(n))
      .map(([section, s]) => ({
        section,
        id: s.get("id") ?? null,
        enabled: s.get("enabled") !== "0",
        font: s.get("font") ?? null,
        initialImage: s.get("libimage") ?? null,
        video: s.get("videofile") ?? null,
        textRows: indexed(s, "text").length,
        syncFields: indexed(s, "sync").length,
        commands: Media.events(s).map((e) => ({
          t: e.t ?? null,
          command: e.cmd ?? null,
          raw: e.raw,
        })),
      })),
    warnings,
  };
}
function importCdg(graphics, audio, cdgName, audioName) {
  if (graphics.length % 24) throw Error("CDG must contain 24-byte packets");
  const k = K.create(path.parse(cdgName).name);
  const a = K.asset(k, audioName, audio),
    c = K.asset(k, cdgName, graphics);
  k.manifest.audio.push({ asset: a, role: "primary", gain: 1 });
  k.manifest.requiredFeatures.push("cdg-packets");
  k.scene.layers.push({
    id: "cdg",
    type: "cdg",
    asset: c,
    x: 640,
    y: 360,
    width: 960,
    height: 720,
  });
  k.manifest.extensions.source = {
    format: "CDG",
    name: cdgName,
    warnings: [
      "CDG preserves original graphics packets; text is not editable.",
    ],
  };
  return k;
}
module.exports = {
  importKar: require("./kar.cjs").importKar,
  inspectKar: require("./kar.cjs").inspect,
  readKfn,
  readKfnContainer,
  inspectKfn,
  importKfn,
  importKfnAsync,
  importCdg,
  tokens,
  sections,
  iniText,
  mediaOpacity,
};
