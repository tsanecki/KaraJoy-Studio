const { pack, unpack, valid } = require("./zip.cjs");
const { createHash } = require("node:crypto");
const mime = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
  m4a: "audio/mp4",
  aac: "audio/aac",
  mp4: "video/mp4",
  webm: "video/webm",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  cdg: "application/x-cdg",
  milk: "application/x-milkdrop",
  ini: "application/octet-stream",
};
const supported = new Set([
  "lyrics",
  "image",
  "video",
  "cdg",
  "text",
  "solid",
  "sprite",
  "visualization",
]);
const sha = (b) => createHash("sha256").update(b).digest("hex");
function create(title, artist = "", genre = "") {
  const cleanGenre = typeof genre === "string" ? genre.trim().slice(0, 128) : "";
  return {
    manifest: {
      format: "KJ",
      version: "1.3",
      title,
      artist,
      ...(cleanGenre ? { genre: cleanGenre } : {}),
      scene: "scene.json",
      assets: [],
      audio: [],
      requiredFeatures: [],
      extensions: {},
    },
    scene: { width: 1280, height: 720, background: "#10182c", layers: [] },
    files: new Map(),
  };
}
function asset(k, name, bytes) {
  const ext =
      name
        .split(".")
        .pop()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 8) || "bin",
    id = "a" + k.manifest.assets.length,
    path = "assets/" + id + "." + ext;
  const a = {
    id,
    path,
    name,
    mime: mime[ext] || "application/octet-stream",
    size: bytes.length,
    sha256: sha(bytes),
  };
  k.manifest.assets.push(a);
  k.files.set(path, bytes);
  return id;
}
function validate(k) {
  const { manifest: m, scene: s, files } = k;
  if (
    m.format !== "KJ" ||
    !/^1\.\d+$/.test(m.version) ||
    m.scene !== "scene.json"
  )
    throw Error("Unsupported KJ version");
  if (
    typeof m.title !== "string" ||
    (m.genre !== undefined &&
      (typeof m.genre !== "string" || m.genre.length > 128)) ||
    !Array.isArray(m.assets) ||
    !Array.isArray(m.audio) ||
    !Array.isArray(m.requiredFeatures) ||
    !Array.isArray(s.layers) ||
    !Number.isInteger(s.width) ||
    !Number.isInteger(s.height) ||
    s.width < 1 ||
    s.height < 1 ||
    s.width > 4096 ||
    s.height > 4096 ||
    s.layers.length > 256
  )
    throw Error("Invalid manifest/scene");
  if (
    m.requiredFeatures.some(
      (f) =>
        ![
          "cdg-packets",
          "timeline-v1",
          "lyrics-v1",
          "visual-style-v1",
          "text-effects-v1",
          "pagination-v1",
          "sprites-v1",
          "media-effects-v1",
          "media-transitions-v2",
          "kfn-motion-v2",
          "kfn-separated-pairs-v1",
          "milkdrop-v1",
          "text-particles-v1",
        ].includes(f),
    )
  )
    throw Error("Unsupported required feature");
  const ids = new Map(),
    paths = new Set();
  for (const a of m.assets) {
    if (
      typeof a.id !== "string" ||
      !/^[-a-zA-Z0-9_]{1,64}$/.test(a.id) ||
      !Object.values(mime).includes(a.mime) ||
      ids.has(a.id) ||
      paths.has(a.path) ||
      !valid(a.path) ||
      !a.path.startsWith("assets/") ||
      !files.has(a.path) ||
      a.size !== files.get(a.path).length ||
      sha(files.get(a.path)) !== a.sha256
    )
      throw Error("Invalid asset: " + a.id);
    ids.set(a.id, a);
    paths.add(a.path);
  }
  if (
    !m.audio.length ||
    m.audio.some(
      (a) =>
        !ids.get(a.asset)?.mime.startsWith("audio/") ||
        !Number.isFinite(a.gain ?? 1),
    )
  )
    throw Error("Missing/invalid audio");
  const num = (x) => typeof x === "number" && Number.isFinite(x);
  const range = (o) =>
    num(o.start) && num(o.end) && o.start >= 0 && o.end >= o.start;
  const layerIds = new Set();
  const props = new Set(["x", "y", "scaleX", "scaleY", "rotation", "opacity"]);
  for (const l of s.layers) {
    if (typeof l.id !== "string" || layerIds.has(l.id))
      throw Error("Missing/duplicate layer ID");
    layerIds.add(l.id);
    if (!supported.has(l.type)) {
      if (l.optional === true) continue;
      throw Error("Unsupported layer: " + l.type);
    }
    if (
      (l.asset && !ids.has(l.asset)) ||
      (l.fontAsset && !ids.get(l.fontAsset)?.mime.startsWith("font/"))
    )
      throw Error("Unknown asset");
    if (
      ["image", "video", "cdg"].includes(l.type) &&
      (!l.asset ||
        !(l.type === "cdg"
          ? ids.get(l.asset)?.mime === "application/x-cdg"
          : ids.get(l.asset)?.mime.startsWith(l.type + "/")))
    )
      throw Error("Missing layer asset");
    if (l.mediaEffects !== undefined) {
      if (
        !m.requiredFeatures.includes("media-effects-v1") ||
        Number(m.version.split(".")[1]) < 4
      )
        throw Error("Missing media-effects-v1 feature");
      const M = require("./media-effects.js");
      M.validate(l, ids);
      if (l.mediaEffects.events.some(e => M.travelTransitions.includes(e.transition)) &&
          !m.requiredFeatures.includes("media-transitions-v2"))
        throw Error("Missing media-transitions-v2 feature");
    }
    if (l.type === "visualization") {
      if (
        !m.requiredFeatures.includes("milkdrop-v1") ||
        Number(m.version.split(".")[1]) < 5
      )
        throw Error("Missing milkdrop-v1 feature");
      require("./milkdrop.js").validate(l, ids);
    }
    if (l.type === "sprite") {
      if (
        !m.requiredFeatures.includes("sprites-v1") ||
        Number(m.version.split(".")[1]) < 3
      )
        throw Error("Missing sprites-v1 feature");
      if (!ids.get(l.asset)?.mime.startsWith("image/"))
        throw Error("Missing sprite image");
      require("./sprite.js").validate(l);
    }
    if (l.pagination !== undefined) {
      if (
        l.type !== "lyrics" ||
        !m.requiredFeatures.includes("pagination-v1") ||
        Number(m.version.split(".")[1]) < 3
      )
        throw Error("Missing pagination-v1 feature");
      require("./pagination.js").validate(l.pagination);
    }
    if (
      l.type === "video" &&
      ((l.sourceOffset !== undefined &&
        (!num(l.sourceOffset) || l.sourceOffset < 0)) ||
        (l.fit !== undefined && !["contain", "stretch"].includes(l.fit)) ||
        ["loop", "holdLastFrame"].some(
          (p) => l[p] !== undefined && typeof l[p] !== "boolean",
        ))
    )
      throw Error("Invalid video settings");
    if (
      l.particles !== undefined ||
      (l.lines || []).some(
        (r) =>
          r.particles !== undefined ||
          r.segments?.some((p) => p.particles !== undefined),
      )
    ) {
      if (
        l.type !== "lyrics" ||
        !m.requiredFeatures.includes("text-particles-v1") ||
        Number(m.version.split(".")[1]) < 6
      )
        throw Error("Missing text-particles-v1 feature");
      require("./text-particles.js").validate(l);
    }
    if (l.type === "lyrics" && l.textEffects !== undefined) {
      if (
        m.version === "1.0" ||
        m.version === "1.1" ||
        !m.requiredFeatures.includes("text-effects-v1")
      )
        throw Error("Missing text-effects-v1 feature");
      require("./text-effects.js").validate(l);
    }
    if (l.type === "lyrics" && l.kfnLayout === "voicePairSeparated") {
      if (!m.requiredFeatures.includes("kfn-separated-pairs-v1") ||
          !Array.isArray(l.lines) || l.lines.length < 4 || l.lines.length % 2 ||
          !num(l.fontSize) || l.fontSize <= 0 ||
          !num(l.y) || m.extensions?.source?.format !== "KFN")
        throw Error("Invalid kfn-separated-pairs-v1 lyric style");
    }
    if (l.type === "lyrics" && ["fall", "perspectiveTravel"].includes(l.kfnLayout)) {
      if (!m.requiredFeatures.includes("kfn-motion-v2") ||
          !num(l.kfnSpeed) || l.kfnSpeed < 0.25 || l.kfnSpeed > 4 ||
          !num(l.lookAhead) || l.lookAhead < 0 || l.lookAhead > 60000 ||
          (l.kfnLayout === "perspectiveTravel" &&
            (!num(l.kfnDepthFactor) || l.kfnDepthFactor < 0.25 || l.kfnDepthFactor > 4)))
        throw Error("Invalid kfn-motion-v2 lyric style");
    }
    if (
      l.type === "lyrics" &&
      ((l.fontStyle !== undefined &&
        !["normal", "italic"].includes(l.fontStyle)) ||
        (l.kfnLayout === "diagonal" &&
          (!l.kfnMotion ||
            !num(l.kfnMotion.x) ||
            !num(l.kfnMotion.y) ||
            Math.abs(l.kfnMotion.x) > 128 ||
            Math.abs(l.kfnMotion.y) > 192 ||
            !num(l.lookAhead) ||
            l.lookAhead < 0 ||
            l.lookAhead > 20000)) ||
        (l.fontFamily !== undefined &&
          (typeof l.fontFamily !== "string" ||
            !/^[\p{L}\p{N} _.-]{1,80}$/u.test(l.fontFamily))) ||
        (l.alignment !== undefined &&
          !["left", "right", "center"].includes(l.alignment)) ||
        ["fadeIn", "fadeOut"].some(
          (p) => l[p] !== undefined && (!num(l[p]) || l[p] < 0 || l[p] > 60000),
        ) ||
        ["enterOffsetY", "exitOffsetY"].some(
          (p) => l[p] !== undefined && !num(l[p]),
        ))
    )
      throw Error("Invalid lyric style");
    if (
      l.type === "image" &&
      l.fit !== undefined &&
      !["contain", "stretch"].includes(l.fit)
    )
      throw Error("Invalid image fit");
    if (
      l.type === "lyrics" &&
      (!Array.isArray(l.lines) ||
        l.lines.some(
          (r) =>
            !range(r) ||
            !Array.isArray(r.segments) ||
            r.segments.some(
              (p) =>
                !range(p) ||
                typeof p.text !== "string" ||
                p.start < r.start ||
                p.end > r.end,
            ),
        ))
    )
      throw Error("Invalid lyrics");
    for (const p of props)
      if (l[p] !== undefined && !num(l[p])) throw Error("Invalid transform");
    if (
      (l.start !== undefined && (!num(l.start) || l.start < 0)) ||
      (l.end !== undefined && (!num(l.end) || l.end < (l.start ?? 0)))
    )
      throw Error("Invalid layer interval");
    for (const item of [
      l,
      ...(l.type === "lyrics" ? l.lines.flatMap((r) => r.segments) : []),
    ]) {
      if (item.animations && !Array.isArray(item.animations))
        throw Error("Invalid animation");
      for (const a of item.animations || []) {
        if (!props.has(a.property)) {
          if (a.optional === true) continue;
          throw Error("Unsupported animation: " + a.property);
        }
        if (
          !Array.isArray(a.keys) ||
          !a.keys.length ||
          a.keys.some(
            (p, i) =>
              !num(p.t) ||
              p.t < 0 ||
              !num(p.value) ||
              (i && p.t <= a.keys[i - 1].t),
          )
        )
          throw Error("Invalid keyframes");
      }
    }
  }
  if (s.layers.filter((l) => l.type === "visualization").length > 4)
    throw Error("Too many visualization layers");
  return k;
}
function encode(k) {
  validate(k);
  const files = new Map(k.files);
  files.set("manifest.json", Buffer.from(JSON.stringify(k.manifest, null, 2)));
  files.set("scene.json", Buffer.from(JSON.stringify(k.scene, null, 2)));
  return pack(files);
}
function decode(b) {
  const files = unpack(b);
  function json(n) {
    const v = files.get(n);
    if (!v || v.length > 16 * 1024 * 1024)
      throw Error("Missing/oversized " + n);
    return JSON.parse(v.toString("utf8"));
  }
  const k = validate({
    manifest: json("manifest.json"),
    scene: json("scene.json"),
    files,
  });
  if (k.manifest.extensions?.source?.format === "KFN")
    k.scene.layers.sort(
      (a, b) => (a.type === "solid" ? 0 : 1) - (b.type === "solid" ? 0 : 1),
    );
  return k;
}
module.exports = { create, asset, encode, decode, validate, mime };
