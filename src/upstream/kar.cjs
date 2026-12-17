"use strict";
// Standard MIDI File (formats 0/1) + Soft Karaoke / MIDI lyric metadata.
// This parser never executes source content and never synthesizes during indexing.
const path = require("node:path");
const K = require("./kj.cjs");
const MAX_KAR = 16 * 1024 * 1024,
  MAX_DURATION_MS = 20 * 60 * 1000,
  MAX_EVENTS = 1000000,
  MAX_TEXT = 1024 * 1024;
function bad(reason) {
  throw Error("KAR/MIDI: " + reason);
}
function parse(bytes) {
  if (
    !Buffer.isBuffer(bytes) ||
    bytes.length < 14 ||
    bytes.length > MAX_KAR ||
    bytes.toString("ascii", 0, 4) !== "MThd"
  )
    bad("nieprawidłowy nagłówek lub rozmiar (maks. 16 MiB)");
  const header = bytes.readUInt32BE(4),
    format = bytes.readUInt16BE(8),
    count = bytes.readUInt16BE(10),
    division = bytes.readUInt16BE(12);
  if (
    header < 6 ||
    header > bytes.length - 8 ||
    ![0, 1].includes(format) ||
    count < 1 ||
    count > 256 ||
    (format === 0 && count !== 1)
  )
    bad("obsługiwane są formaty SMF 0 i 1");
  if (!division || division & 0x8000)
    bad("wymagany jest zegar PPQ; czas SMPTE nie jest obsługiwany");
  let p = 8 + header,
    serial = 0,
    endTick = 0,
    textBytes = 0,
    notes = 0;
  const tracks = [],
    tempos = [];
  for (let tr = 0; tr < count; tr++) {
    if (p + 8 > bytes.length || bytes.toString("ascii", p, p + 4) !== "MTrk")
      bad("brak ścieżki MIDI");
    const end = p + 8 + bytes.readUInt32BE(p + 4);
    p += 8;
    if (end > bytes.length) bad("niepełna ścieżka MIDI");
    const events = [];
    let tick = 0,
      running = 0;
    const byte = () => {
      if (p >= end) bad("niepełne zdarzenie MIDI");
      return bytes[p++];
    };
    const data = () => {
      const v = byte();
      if (v >= 128) bad("nieprawidłowy bajt danych MIDI");
      return v;
    };
    const vlq = () => {
      let n = 0;
      for (let i = 0; i < 4; i++) {
        const v = byte();
        n = n * 128 + (v & 127);
        if (v < 128) return n;
      }
      bad("nieprawidłowy VLQ");
    };
    while (p < end) {
      if (++serial > MAX_EVENTS) bad("za dużo zdarzeń MIDI");
      tick += vlq();
      if (!Number.isSafeInteger(tick)) bad("nieprawidłowy czas MIDI");
      let status = byte();
      if (status < 128) {
        if (!running) bad("brak running status");
        p--;
        status = running;
      }
      if (status < 0xf0) {
        running = status;
        const kind = status & 0xf0,
          a = data(),
          b = kind === 0xc0 || kind === 0xd0 ? 0 : data();
        if (kind === 0x90 && b > 0) notes++;
      } else if (status === 0xff) {
        running = 0;
        const type = byte(),
          len = vlq();
        if (len > end - p) bad("niepełne zdarzenie meta");
        if (type === 0x51) {
          if (len !== 3) bad("nieprawidłowe tempo");
          const tempo = bytes.readUIntBE(p, 3);
          if (!tempo) bad("zerowe tempo");
          tempos.push({ tick, tempo, serial });
        } else if ([1, 3, 5].includes(type)) {
          if (len > 16384) bad("zbyt długie zdarzenie tekstowe");
          textBytes += len;
          if (textBytes > MAX_TEXT) bad("za dużo tekstu MIDI");
          events.push({
            tick,
            type,
            bytes: bytes.subarray(p, p + len),
            serial,
          });
        } else if (type === 0x2f && len !== 0)
          bad("nieprawidłowy koniec ścieżki");
        p += len;
        if (type === 0x2f) {
          if (p !== end) bad("dane po końcu ścieżki");
          break;
        }
      } else if (status === 0xf0 || status === 0xf7) {
        running = 0;
        const len = vlq();
        if (len > end - p) bad("niepełne SysEx");
        p += len;
      } else bad("nieobsługiwane zdarzenie systemowe MIDI");
    }
    endTick = Math.max(endTick, tick);
    tracks.push(events);
  }
  if (p !== bytes.length) bad("nadmiarowe dane po ścieżkach");
  // All tempo events affect every track, including a separate Words track.
  tempos.sort((a, b) => a.tick - b.tick || a.serial - b.serial);
  const map = [{ tick: 0, ms: 0, tempo: 500000 }];
  for (const e of tempos) {
    const prev = map.at(-1),
      ms = prev.ms + ((e.tick - prev.tick) * prev.tempo) / division / 1000;
    if (!Number.isFinite(ms) || ms > MAX_DURATION_MS)
      bad("utwór przekracza 20 minut");
    const item = { tick: e.tick, ms, tempo: e.tempo };
    if (e.tick === prev.tick) map[map.length - 1] = item;
    else map.push(item);
  }
  function time(tick) {
    let lo = 0,
      hi = map.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (map[mid].tick <= tick) lo = mid;
      else hi = mid;
    }
    const e = map[lo];
    return Math.round(e.ms + ((tick - e.tick) * e.tempo) / division / 1000);
  }
  const duration = time(endTick);
  if (duration > MAX_DURATION_MS) bad("utwór przekracza 20 minut");
  return { format, division, tracks, map, time, duration, notes };
}
const utf8 = new TextDecoder("utf-8", { fatal: true });
function decode(b, encoding) {
  try {
    return utf8.decode(b).replace(/\0/g, "");
  } catch {
    return new TextDecoder(encoding).decode(b).replace(/\0/g, "");
  }
}
function metadata(parsed, name) {
  const all = parsed.tracks.flat(),
    language =
      all
        .map((e) => e.bytes.toString("ascii"))
        .find((s) => /^@L/i.test(s))
        ?.slice(2)
        .trim()
        .slice(0, 80) || "";
  const encoding = /^(POL|PL|CES|CZE|CRO|HR|HUN|HU|SLK|SLO|SLV|RO)/i.test(
    language,
  )
    ? "windows-1250"
    : /^(RUS|RU|UKR|UK|BUL|BG|BEL|SRB)/i.test(language)
      ? "windows-1251"
      : "windows-1252";
  const tags = all
    .filter((e) => e.type === 1 || e.type === 5)
    .map((e) => decode(e.bytes, encoding))
    .filter((s) => /^@T/i.test(s))
    .map((s) => s.slice(2).trim())
    .filter(Boolean);
  const genre =
    all
      .map((e) => decode(e.bytes, encoding))
      .find((s) => /^@G/i.test(s))
      ?.slice(2)
      .trim()
      .slice(0, 128) || "";
  const base = path.basename(name, path.extname(name)),
    sep = base.indexOf(" - ");
  return {
    title: (tags[0] || (sep > 0 ? base.slice(sep + 3) : base)).slice(0, 240),
    artist: (tags[1] || (sep > 0 ? base.slice(0, sep) : "")).slice(0, 240),
    genre,
    language,
    encoding,
  };
}
function selectTrack(parsed, encoding) {
  const choices = [];
  const karaokeHeader = parsed.tracks.some((track) =>
    track.some(
      (e) =>
        e.type === 1 &&
        /^@K(?:MIDI KARAOKE FILE|KARAOKE)/i.test(
          decode(e.bytes, encoding).trim(),
        ),
    ),
  );
  for (const [index, track] of parsed.tracks.entries()) {
    const name = track
      .filter((e) => e.type === 3)
      .map((e) => decode(e.bytes, encoding))
      .join(" ");
    const words = /\b(words?|lyrics?|karaoke|tekst|paroles|letra)\b/i.test(
      name,
    );
    for (const type of [5, 1]) {
      const events = track
        .filter((e) => e.type === type)
        .map((e) => ({ ...e, text: decode(e.bytes, encoding) }))
        .filter((e) => e.text && !/^\s*@/.test(e.text));
      const nonblank = events.filter((e) =>
        e.text.replace(/[\/\\\r\n]/g, "").trim(),
      );
      if (!nonblank.length) continue;
      const control = events.some((e) => /[\/\\\r\n]/.test(e.text));
      // Ordinary MIDI files often put multiline credits in FF 01 text events
      // at tick zero. Newlines alone do not make those annotations lyrics.
      // Preserve explicitly named Words tracks, FF 05 lyrics, or the rare
      // single tick-zero lyric in a tagged KAR track with a line/verse marker.
      if (type === 1 && !words) {
        const timed = nonblank.some((e) => e.tick > 0);
        const explicitKaraoke =
          karaokeHeader && nonblank.some((e) => /^[\/\\]/u.test(e.text));
        if (!timed && !explicitKaraoke) continue;
        if (!control && nonblank.length < 2) continue;
      }
      choices.push({
        index,
        type,
        events,
        score:
          (words ? 1e9 : 0) +
          (type === 5 ? 1e8 : 0) +
          (control ? 1e7 : 0) +
          nonblank.length,
      });
    }
  }
  return (
    choices.sort((a, b) => b.score - a.score || a.index - b.index)[0] || null
  );
}
// Some sequencers emit one word per event, with a final hyphen marking
// the syllables which continue into the next event. They omit ALL spaces.
// Detect positive evidence of this convention within a line. Do not guess
// word boundaries for ordinary syllable tracks (especially Soft Karaoke).
const lineBreak = /^[\/\\\r\n]+$/u;
const syllableEnd = /(?<=[\p{L}\p{M}])[-]$/u;
function spacingMode(events) {
  let explicitSpace = false,
    continuations = 0,
    previous = "";
  for (const e of events)
    for (const text of e.text.split(/([\/\\\r\n]+)/u)) {
      if (lineBreak.test(text)) {
        previous = "";
        continue;
      }
      if (!text) continue;
      if (/\s/u.test(text)) explicitSpace = true;
      if (syllableEnd.test(previous) && /^[\p{L}\p{M}]/u.test(text))
        continuations++;
      previous = text;
    }
  return !explicitSpace && continuations > 0 ? "hyphenated-words" : "literal";
}
function lyrics(parsed, meta) {
  const choice = selectTrack(parsed, meta.encoding);
  if (!choice)
    return { lines: [], track: null, kind: null, spacing: "literal" };
  const spacing = spacingMode(choice.events),
    explicitLines = choice.events.some((e) => /[\/\\\r\n]/u.test(e.text)),
    raw = [];
  let row = [],
    length = 0,
    continuing = false;
  function flush() {
    if (row.some((s) => s.text.trim())) raw.push(row);
    row = [];
    length = 0;
    continuing = false;
  }
  function add(text, start) {
    text = text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
    if (!text) return;
    if (row.length && start - row.at(-1).start > 5000) flush();
    // This format uses a single trailing hyphen as a control character.
    // Punctuation before the marker (e.g. "word,-") ends a word/line.
    // Hyphens inside a single event and literal double hyphens are untouched.
    if (spacing === "hyphenated-words") {
      const joinNext = syllableEnd.test(text),
        marker = /(?<=[\p{L}\p{M}\p{N}\p{P}])(?<!-)-$/u.test(text);
      if (marker) text = text.slice(0, -1);
      if (!text) return;
      const attach = /^[,.;:!?%)\]}…]/u.test(text);
      const newWord = !!row.length && !continuing && !attach;
      if (!explicitLines && length >= 36 && newWord) flush();
      else if (newWord) text = " " + text;
      continuing = joinNext;
    } else if (
      length >= 36 &&
      (/^\s/u.test(text) || length >= 56) &&
      text.trim()
    )
      flush();
    const previous = row.at(-1);
    if (previous?.start === start) previous.text += text;
    else row.push({ text, start });
    length += [...text].length;
  }
  for (const e of choice.events) {
    const t = parsed.time(e.tick);
    for (const s of e.text.split(/([\/\\\r\n]+)/u)) {
      if (lineBreak.test(s)) flush();
      else add(s, t);
    }
  }
  flush();
  if (raw.length > 10000 || raw.reduce((n, r) => n + r.length, 0) > 50000)
    bad("za dużo wierszy lub sylab");
  // KAR stores onsets, not end times. Infer from the next onset, with a
  // bounded tail at line boundaries so instrumental gaps are not highlighted.
  const lines = raw.map((r, i) => {
    const segments = r.map((s, j) => {
      const next = r[j + 1]?.start ?? raw[i + 1]?.[0].start;
      const end = Math.max(
        s.start,
        Math.min(
          next ?? Infinity,
          j === r.length - 1 ? s.start + 1600 : Infinity,
          Math.max(parsed.duration, s.start + 120),
        ),
      );
      return { ...s, end };
    });
    return { start: segments[0].start, end: segments.at(-1).end, segments };
  });
  return {
    lines,
    track: choice.index,
    kind: choice.type === 5 ? "lyric" : "text",
    spacing,
  };
}
function inspect(bytes, name) {
  const parsed = parse(bytes),
    meta = metadata(parsed, name),
    l = lyrics(parsed, meta);
  return {
    ...meta,
    durationMs: parsed.duration,
    notes: parsed.notes,
    lyricTrack: l.track,
    lyricEvent: l.kind,
    lyricSpacing: l.spacing,
    lines: l.lines,
  };
}
function build(bytes, name, info, rendered) {
  const k = K.create(info.title, info.artist, info.genre),
    warnings = [];
  const audio = K.asset(k, rendered.filename, rendered.bytes);
  k.manifest.audio.push({
    asset: audio,
    role: "primary",
    gain: 1,
    name: "Podkład MIDI",
  });
  if (info.lines.length) {
    k.manifest.requiredFeatures.push(
      "lyrics-v1",
      "visual-style-v1",
      "pagination-v1",
    );
    const longest = Math.max(
      1,
      ...info.lines.map(
        (r) => [...r.segments.map((s) => s.text).join("")].length,
      ),
    );
    const fontSize = Math.max(
      12,
      Math.min(56, Math.floor(1130 / (longest * 0.7))),
    );
    k.scene.layers.push({
      id: "lyrics",
      type: "lyrics",
      x: 640,
      y: 360,
      fontSize,
      fontWeight: "bold",
      fontFamily: "Arial",
      alignment: "center",
      fill: "#ffffff",
      highlight: "#ffe25a",
      outline: "#000000",
      outlineWidth: 4,
      lookAhead: 2500,
      hold: 200,
      pagination: { lineCount: 2, fixed: true, preview: true },
      lines: info.lines,
    });
    if (info.lyricSpacing === "hyphenated-words")
      warnings.push(
        "KAR: odtworzono odstępy na podstawie znaczników sylab w źródle.",
      );
    warnings.push(
      "KAR: czasy początku sylab pochodzą z MIDI; końce i podział stron są przybliżone.",
    );
  } else
    warnings.push(
      "KAR: w pliku źródłowym nie znaleziono rozpoznawalnego zsynchronizowanego tekstu; zaimportowano wyłącznie podkład MIDI.",
    );
  if (rendered.warning) warnings.push(rendered.warning);
  k.files.set("source/original.kar", bytes);
  k.manifest.extensions.source = {
    format: "KAR",
    name,
    originalKar: "source/original.kar",
    warnings,
  };
  k.manifest.extensions.karMetadata = {
    language: info.language,
    legacyEncoding: info.encoding,
    lyricTrack: info.lyricTrack,
    lyricEvent: info.lyricEvent,
    lyricSpacing: info.lyricSpacing || "literal",
    durationMs: info.durationMs,
    synth: rendered.synth,
    soundfont: rendered.soundfont,
  };
  return k;
}
function importKar(bytes, name, options = {}, report = () => {}) {
  report({ stage: "read", percent: 5 });
  const info = inspect(bytes, name);
  if (!info.notes) bad("brak nut do syntezy");
  report({ stage: "lyrics", percent: 20 });
  const rendered = require("./midi-audio.cjs").render(
    bytes,
    info.durationMs,
    options,
    report,
  );
  return build(bytes, name, info, rendered);
}
module.exports = {
  parse,
  inspect,
  metadata,
  lyrics,
  build,
  importKar,
  MAX_KAR,
  MAX_DURATION_MS,
};
