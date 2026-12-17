// Independent KFN metadata mapping. Preserve original values and distinguish inference.
const tags = {
  TITL: "title",
  ARTS: "artist",
  ALBM: "album",
  COMP: "composer",
  YEAR: "year",
  TRAK: "track",
  COPY: "copyright",
  COMM: "comment",
  LANG: "languageid",
  GNRE: "genreid",
  DIFM: "diffmen",
  DIFW: "diffwomen",
  KFNZ: "karafunization",
  SORC: "source",
  TYPE: "kfntype",
};
const norm = (n) =>
  String(n ?? "")
    .replace(/\\/g, "/")
    .toLowerCase();
const base = (n) => norm(n).split("/").pop();
function resolver(entries) {
  return (name) => {
    const key = norm(name);
    if (!key) return null;
    const full = entries.filter((e) => norm(e.name) === key);
    if (full.length === 1) return full[0];
    if (full.length > 1) return null;
    const short = entries.filter((e) => base(e.name) === base(key));
    return short.length === 1 ? short[0] : null;
  };
}
function metadata(header, g) {
  const fields = {},
    origins = {};
  for (const [tag, key] of Object.entries(tags)) {
    const raw = header.findLast((x) => x.tag === tag)?.value,
      h = tag === "GNRE" && raw === 4294967295 ? -1 : raw;
    const v = g.get(key);
    if (v !== undefined && v.trim() !== "") {
      fields[key] = v;
      origins[key] = "Song.ini";
    } else if (h !== undefined && h !== "") {
      fields[key] = h;
      origins[key] = "header";
    }
  }
  for (const key of ["vocalguide", "karaokeversion", "properties"])
    if (g.has(key)) {
      fields[key] = g.get(key);
      origins[key] = "Song.ini";
    }
  return { fields, origins };
}
function sourceName(s) {
  const m = /^\s*\d+,[IR],(.+)$/i.exec(String(s ?? ""));
  return m?.[1].trim() || null;
}
function audio(k, g, mp, header, resolve, warnings) {
  const tracks = k.manifest.audio,
    find = (n) => {
      const a = resolve(n);
      return a && tracks.find((x) => x.asset === a.id);
    };
  const iniSource = sourceName(g.get("source")),
    headerSource = sourceName(header.findLast((x) => x.tag === "SORC")?.value);
  const descriptors = [];
  for (const [key, raw] of [...mp]
    .filter(([key]) => /^track\d+$/.test(key))
    .sort((a, b) => +a[0].slice(5) - +b[0].slice(5))) {
    // Match real asset names first; commas are legal in filenames.
    const candidates = tracks
      .filter(
        (a) =>
          norm(raw).startsWith(norm(a.name) + ",") ||
          norm(raw) === norm(a.name),
      )
      .sort((a, b) => b.name.length - a.name.length);
    let a =
        candidates.length &&
        (!candidates[1] ||
          candidates[1].name.length < candidates[0].name.length)
          ? candidates[0]
          : null,
      name,
      flags;
    if (a) {
      name = raw.slice(0, a.name.length);
      flags =
        raw.length === a.name.length
          ? []
          : raw.slice(a.name.length + 1).split(",");
    } else {
      const m = /^(.+?\.(?:mp3|wav|ogg|flac|m4a|aac|opus))(?:,(.*))?$/i.exec(
        raw,
      );
      name = m?.[1] ?? raw;
      flags = m?.[2]?.split(",") ?? [];
      a = find(name);
    }
    descriptors.push({
      index: +key.slice(5),
      name,
      raw,
      flags,
      ...(a ? { asset: a.asset } : {}),
    });
    if (!a) warnings.push("MP3Music: unresolved track " + key + " " + name);
  }
  const primary = find(iniSource) || find(headerSource) || tracks[0];
  if (iniSource && !find(iniSource))
    warnings.push("KFN: General.Source unresolved: " + iniSource);
  if (!find(iniSource) && headerSource && find(headerSource))
    warnings.push("KFN: audio selected using header SORC");
  if (primary) {
    tracks.sort((a, b) => Number(b === primary) - Number(a === primary));
    primary.role = "primary";
  }
  if (descriptors.length)
    warnings.push(
      "MP3Music: track flags retained; alternatives are selectable, not automatically mixed or replaced",
    );
  const count = mp.get("numtracks");
  if (count !== undefined && Number(count) !== descriptors.length)
    warnings.push("MP3Music: NumTracks differs from parsed entries");
  return {
    source: g.get("source") ?? null,
    headerSource: header.findLast((x) => x.tag === "SORC")?.value ?? null,
    selection: find(iniSource)
      ? "Song.ini"
      : find(headerSource)
        ? "header"
        : "fallback",
    declaredCount: count ?? null,
    tracks: descriptors,
  };
}
module.exports = { metadata, resolver, audio };
