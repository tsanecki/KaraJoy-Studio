"use strict";
// MIDI is rendered offline, never via an audible MIDI-out device. The result
// is ordinary embedded audio and can play on another computer without MIDI tools.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { spawnSync } = require("node:child_process"),
  { MAX } = require("./zip.cjs");
const bankExt = /\.(sf2|sf3|dls)$/i;
const maxBankBytes = 1024 * 1024 * 1024;
function preferences(raw) {
  const p = raw?.soundfont;
  return {
    soundfont:
      typeof p === "string" &&
      p.length <= 4096 &&
      path.isAbsolute(p) &&
      !p.includes("\0") &&
      bankExt.test(p)
        ? path.normalize(p)
        : "",
  };
}
function validateBank(p) {
  if (!p || !path.isAbsolute(p) || !bankExt.test(p))
    throw Error("Wybierz plik SoundFont SF2/SF3 lub DLS.");
  let fd;
  try {
    fd = fs.openSync(p, "r");
    const st = fs.fstatSync(fd),
      h = Buffer.alloc(12);
    if (
      !st.isFile() ||
      st.size < 12 ||
      st.size > maxBankBytes ||
      fs.readSync(fd, h, 0, 12, 0) !== 12 ||
      h.toString("ascii", 0, 4) !== "RIFF" ||
      !["sfbk", "DLS "].includes(h.toString("ascii", 8, 12))
    )
      throw Error("Nieprawidłowy nagłówek lub rozmiar banku dźwięków.");
    if (/\.dls$/i.test(p) !== (h.toString("ascii", 8, 12) === "DLS "))
      throw Error("Rozszerzenie banku nie odpowiada jego zawartości.");
    return p;
  } catch (e) {
    throw Error(
      "SoundFont: " +
        (e.code === "ENOENT"
          ? "Nie znaleziono pliku. Wybierz inny lub przywróć ustawienie automatyczne."
          : e.message),
    );
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
function executable(p) {
  try {
    if (!fs.statSync(p).isFile()) return false;
    fs.accessSync(
      p,
      process.platform === "win32" ? fs.constants.F_OK : fs.constants.X_OK,
    );
    return true;
  } catch {
    return false;
  }
}
function searchPath(name) {
  for (const dir of (process.env.PATH || "")
    .split(path.delimiter)
    .filter(Boolean)) {
    const p = path.resolve(dir.replace(/^"|"$/g, ""), name);
    if (executable(p)) return p;
  }
  return null;
}
function fluidsynth(resourcesPath = process.resourcesPath) {
  const override = process.env.KARAJOY_FLUIDSYNTH;
  if (override) {
    if (
      path.isAbsolute(override) ||
      override.includes("/") ||
      override.includes("\\")
    ) {
      const p = path.resolve(override);
      return executable(p) ? p : null;
    }
    return searchPath(override);
  }
  const name = process.platform === "win32" ? "fluidsynth.exe" : "fluidsynth";
  if (process.platform === "win32") {
    // The official Windows release is staged with its DLLs beside the EXE.
    for (const root of [
      resourcesPath && path.join(resourcesPath, "fluidsynth"),
      path.join(__dirname, "../vendor/fluidsynth"),
    ].filter(Boolean)) {
      const p = path.join(root, "bin", name);
      if (executable(p)) return p;
    }
  }
  return searchPath(name);
}
function systemBanks({
  platform = process.platform,
  env = process.env,
  home = os.homedir(),
} = {}) {
  const P = platform === "win32" ? path.win32 : path.posix,
    dirs = [],
    candidates = [];
  if (platform === "win32") {
    const win = env.WINDIR || env.SystemRoot || "C:\\Windows";
    candidates.push(
      P.join(win, "System32", "drivers", "gm.dls"),
      P.join(win, "SysWOW64", "drivers", "gm.dls"),
      P.join(env.SystemDrive || "C:", "\\soundfonts", "default.sf2"),
    );
    if (env.ProgramData) dirs.push(P.join(env.ProgramData, "soundfonts"));
  } else {
    if (platform === "darwin") {
      dirs.push(
        "/Library/Audio/Sounds/Banks",
        P.join(home, "Library/Audio/Sounds/Banks"),
        "/opt/homebrew/share/soundfonts",
        "/usr/local/share/soundfonts",
      );
      candidates.push(
        "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls",
      );
    }
    dirs.push(
      "/usr/share/sounds/sf2",
      "/usr/share/sounds/sf3",
      "/usr/share/soundfonts",
      "/usr/local/share/sounds/sf2",
      "/usr/local/share/sounds/sf3",
      "/usr/local/share/soundfonts",
      P.join(env.XDG_DATA_HOME || P.join(home, ".local/share"), "soundfonts"),
      P.join(env.XDG_DATA_HOME || P.join(home, ".local/share"), "sounds/sf2"),
    );
  }
  const names = [
    "default-GM.sf2",
    "default-GM.sf3",
    "default.sf2",
    "default.sf3",
    "FluidR3_GM.sf2",
    "FluidR3_GM.sf3",
    "TimGM6mb.sf2",
    "GeneralUser_GS.sf2",
    "GeneralUser GS.sf2",
    "GeneralUser GS v1.471.sf2",
    "gs_instruments.dls",
    "gm.dls",
  ];
  for (const dir of dirs)
    for (const name of names) candidates.push(P.join(dir, name));
  return { candidates: [...new Set(candidates)], dirs: [...new Set(dirs)] };
}
function choices() {
  const { candidates, dirs } = systemBanks(),
    custom = process.env.KARAJOY_SOUNDFONT;
  if (custom && path.isAbsolute(custom)) candidates.unshift(custom);
  // Also recognize locally installed banks with nonstandard filenames. Known
  // GM banks are always preferred, and symlinks to the same bank are tried once.
  for (const dir of dirs) {
    try {
      for (const name of fs
        .readdirSync(dir)
        .filter((n) => bankExt.test(n))
        .sort()
        .slice(0, 32))
        candidates.push(path.join(dir, name));
    } catch {}
  }
  const result = [],
    seen = new Set();
  for (const p of new Set(candidates)) {
    try {
      validateBank(p);
      const real = fs.realpathSync(p);
      if (!seen.has(real)) {
        seen.add(real);
        result.push(p);
      }
      if (result.length >= 6) break;
    } catch {}
  }
  return result;
}
// If a custom bank was explicitly selected, fail visibly if it is missing or
// invalid. Only automatic mode tries alternatives (including FluidSynth's own default).
function configuration(raw) {
  const prefs = preferences(raw),
    engine = fluidsynth(raw?.resourcesPath);
  let bank = null,
    problem = null;
  try {
    bank = prefs.soundfont
      ? validateBank(prefs.soundfont)
      : choices()[0] || null;
  } catch (e) {
    problem = e.message;
  }
  return { ...prefs, engine, automatic: !prefs.soundfont, bank, problem };
}
function ffmpeg(resourcesPath = process.resourcesPath) {
  if (process.env.KARAJOY_FFMPEG) return process.env.KARAJOY_FFMPEG;
  if (process.platform === "win32" && resourcesPath) {
    const p = path.join(resourcesPath, "ffmpeg", "ffmpeg.exe");
    if (executable(p)) return p;
  }
  return searchPath(process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
}
function waveInfo(b) {
  if (
    b.length < 44 ||
    b.toString("ascii", 0, 4) !== "RIFF" ||
    b.toString("ascii", 8, 12) !== "WAVE"
  )
    throw Error("FluidSynth nie utworzył poprawnego WAV.");
  let fmt = null,
    data = null;
  for (let p = 12; p + 8 <= b.length;) {
    const key = b.toString("ascii", p, p + 4),
      n = b.readUInt32LE(p + 4),
      start = p + 8;
    if (start + n > b.length) throw Error("Niepełny plik WAV.");
    if (key === "fmt " && n >= 16)
      fmt = {
        format: b.readUInt16LE(start),
        channels: b.readUInt16LE(start + 2),
        rate: b.readUInt32LE(start + 4),
        bits: b.readUInt16LE(start + 14),
      };
    if (key === "data") data = b.subarray(start, start + n);
    p = start + n + (n & 1);
  }
  if (
    !fmt ||
    fmt.format !== 1 ||
    fmt.bits !== 16 ||
    fmt.channels !== 2 ||
    fmt.rate !== 44100 ||
    !data?.length ||
    data.length % 4
  )
    throw Error("Nieobsługiwany format WAV z FluidSynth.");
  // Never publish a silent conversion, e.g. when FluidSynth did not load a bank.
  if (!data.some((v) => v !== 0))
    throw Error("Synteza zwróciła ciszę. Sprawdź bank dźwięków i plik MIDI.");
  return {
    ...fmt,
    durationMs:
      (data.length / (fmt.channels * fmt.rate * (fmt.bits / 8))) * 1000,
  };
}
const detail = (r) =>
  r.error?.message ||
  String(r.stderr || r.stdout || "")
    .trim()
    .slice(-800) ||
  "kod " + r.status;
function render(bytes, durationMs, raw = {}, report = () => {}) {
  const cfg = configuration(raw);
  if (!cfg.engine)
    throw Error(
      "Brak FluidSynth. Zainstaluj FluidSynth (na Windows użyj wersji dołączonej do nowego instalatora).",
    );
  if (cfg.problem) throw Error(cfg.problem);
  // Rendering is isolated in the import worker; the two tools never use a shell
  // or network input. An empty config prevents running local FluidSynth shell commands.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "karajoy-midi-"));
  const midi = path.join(dir, "source.mid"),
    wav = path.join(dir, "audio.wav"),
    flac = path.join(dir, "audio.flac"),
    config = path.join(dir, "empty.conf");
  try {
    fs.writeFileSync(midi, bytes);
    fs.writeFileSync(config, "");
    const banks = cfg.automatic ? [...choices(), null] : [cfg.bank];
    let selected = null,
      wave = null,
      lastError = null;
    report({ stage: "midi", percent: null });
    for (const bank of banks) {
      fs.rmSync(wav, { force: true });
      const args = [
        "-n",
        "-i",
        "-f",
        config,
        "-F",
        wav,
        "-T",
        "wav",
        "-O",
        "s16",
        "-r",
        "44100",
        "-o",
        "player.timing-source=sample",
        ...(bank ? [bank] : []),
        midi,
      ];
      const r = spawnSync(cfg.engine, args, {
        timeout: 240000,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        cwd: dir,
      });
      if (
        r.error?.code === "ENOENT" ||
        r.error?.code === "EACCES" ||
        r.error?.code === "ETIMEDOUT"
      )
        throw Error("FluidSynth: " + detail(r));
      try {
        if (r.error || r.status !== 0) throw Error(detail(r));
        if (
          /failed to load (?:the )?soundfont|no soundfont loaded|failed to load dls/i.test(
            String(r.stderr),
          )
        )
          throw Error(detail(r));
        const st = fs.statSync(wav);
        if (!st.isFile() || st.size > MAX - bytes.length - 4 * 1024 * 1024)
          throw Error("Podkład jest zbyt duży dla KJ.");
        const data = fs.readFileSync(wav),
          info = waveInfo(data);
        if (info.durationMs + 150 < durationMs)
          throw Error("Podkład MIDI jest krótszy niż oś czasu utworu.");
        selected = bank;
        wave = data;
        break;
      } catch (e) {
        lastError = e;
        if (!cfg.automatic) break;
      }
    }
    if (!wave)
      throw Error(
        "FluidSynth: " +
          (lastError?.message || "nie udało się załadować banku") +
          (cfg.automatic
            ? " Wybierz poprawny SoundFont SF2/SF3 w ustawieniach; systemowy DLS wymaga FluidSynth z obsługą DLS."
            : ""),
      );
    report({ stage: "midi", percent: 75 });
    // Lossless compression when FFmpeg is installed; WAV remains portable.
    const encoder = ffmpeg(raw?.resourcesPath);
    let output = wave,
      filename = "midi.wav",
      warning = null;
    if (encoder) {
      report({ stage: "midiAudio", percent: null });
      const r = spawnSync(
        encoder,
        [
          "-nostdin",
          "-hide_banner",
          "-loglevel",
          "error",
          "-protocol_whitelist",
          "file",
          "-i",
          wav,
          "-map",
          "0:a:0",
          "-c:a",
          "flac",
          "-map_metadata",
          "-1",
          "-fs",
          String(MAX),
          "-f",
          "flac",
          flac,
        ],
        {
          timeout: 120000,
          maxBuffer: 1024 * 1024,
          windowsHide: true,
          cwd: dir,
        },
      );
      try {
        if (r.error || r.status !== 0) throw Error(detail(r));
        const st = fs.statSync(flac);
        if (st.size < 42 || st.size >= wave.length)
          throw Error("niepoprawny lub większy FLAC");
        const b = fs.readFileSync(flac);
        if (b.toString("ascii", 0, 4) !== "fLaC")
          throw Error("niepoprawny nagłówek FLAC");
        output = b;
        filename = "midi.flac";
      } catch (e) {
        warning = "KAR: kompresja FLAC niedostępna; zachowano WAV.";
      }
    }
    report({ stage: "midiAudio", percent: 85 });
    return {
      bytes: output,
      filename,
      synth: "FluidSynth",
      soundfont: selected
        ? path.basename(selected)
        : "systemowy domyślny FluidSynth",
      warning,
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
module.exports = {
  preferences,
  validateBank,
  systemBanks,
  configuration,
  render,
  waveInfo,
};
