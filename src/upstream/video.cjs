const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, spawn } = require("node:child_process");
const { MAX } = require("./zip.cjs");
// Import-time conversion. No shell, no external inputs, no audio duplication.
function bundledTool(name) {
  const resources = process.resourcesPath || process.env.KARAJOY_RESOURCES_PATH;
  if (process.platform !== "win32" || !resources) return null;
  const p = path.join(resources, "ffmpeg", name + ".exe");
  return fs.existsSync(p) ? p : null;
}
const ffmpeg = () =>
  process.env.KARAJOY_FFMPEG || bundledTool("ffmpeg") || "ffmpeg";
function args(input, output) {
  return [
    "-nostdin",
    "-hide_banner",
    "-loglevel",
    "error",
    "-protocol_whitelist",
    "file",
    "-i",
    input,
    "-map",
    "0:v:0",
    "-an",
    "-sn",
    "-dn",
    "-map_metadata",
    "-1",
    "-vf",
    "scale=w=min(1280\\,iw):h=min(720\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2",
    "-c:v",
    "libvpx",
    "-deadline",
    "realtime",
    "-cpu-used",
    "5",
    "-threads",
    "4",
    "-b:v",
    "1200k",
    "-crf",
    "12",
    "-fs",
    String(MAX),
    "-f",
    "webm",
    output,
  ];
}
function temp(bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "karajoy-video-"));
  const input = path.join(dir, "input.bin"),
    output = path.join(dir, "output.webm");
  try {
    fs.writeFileSync(input, bytes);
    return { dir, input, output };
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}
function finish(output) {
  const result = fs.readFileSync(output);
  if (
    result.length >= MAX - 1048576 ||
    result.length < 4 ||
    result.readUInt32BE(0) !== 0x1a45dfa3
  )
    throw Error("Invalid or oversized WebM");
  return result;
}
function error(message) {
  return Error("FFmpeg: " + message + " (install FFmpeg with libvpx)");
}
function transcodeVideo(bytes) {
  const { dir, input, output } = temp(bytes);
  try {
    const r = spawnSync(ffmpeg(), args(input, output), {
      timeout: 180000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    if (r.error || r.status !== 0)
      throw error(
        r.error?.message || r.stderr?.toString().trim() || "conversion failed",
      );
    return finish(output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
function probeDuration(input) {
  const configured = process.env.KARAJOY_FFMPEG;
  const probe =
    process.env.KARAJOY_FFPROBE ||
    (!configured && bundledTool("ffprobe")) ||
    (configured && path.dirname(configured) !== "."
      ? path.join(
          path.dirname(configured),
          process.platform === "win32" ? "ffprobe.exe" : "ffprobe",
        )
      : "ffprobe");
  const r = spawnSync(
    probe,
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "file",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=duration:format=duration",
      "-of",
      "json",
      input,
    ],
    { timeout: 10000, maxBuffer: 65536, windowsHide: true },
  );
  if (r.error || r.status !== 0) return null;
  try {
    const d = JSON.parse(r.stdout.toString());
    for (const value of [d.streams?.[0]?.duration, d.format?.duration]) {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) return n;
    }
  } catch {}
  return null;
}
// FFmpeg out_time_us and legacy out_time_ms are both microseconds.
// A complete progress record may span multiple stdout chunks.
function progressParser(duration, report) {
  let pending = "",
    fields = {},
    seconds = 0;
  return (chunk) => {
    pending += chunk.toString();
    let i;
    while ((i = pending.indexOf("\n")) !== -1) {
      const line = pending.slice(0, i).trim();
      pending = pending.slice(i + 1);
      const eq = line.indexOf("=");
      if (eq < 0) continue;
      const key = line.slice(0, eq),
        value = line.slice(eq + 1);
      if (key === "progress") {
        const raw = Number(fields.out_time_us ?? fields.out_time_ms);
        if (Number.isFinite(raw)) seconds = Math.max(seconds, raw / 1e6);
        report(
          duration ? Math.min(0.99, seconds / duration) : null,
          seconds,
          duration,
        );
        fields = {};
      } else if (key === "out_time_us" || key === "out_time_ms")
        fields[key] = value;
    }
    if (pending.length > 65536) pending = "";
  };
}
async function transcodeVideoAsync(bytes, report = () => {}) {
  const { dir, input, output } = temp(bytes);
  try {
    const duration = probeDuration(input);
    report(duration ? 0 : null, 0, duration);
    await new Promise((resolve, reject) => {
      const child = spawn(
        ffmpeg(),
        [
          "-progress",
          "pipe:1",
          "-stats_period",
          "0.25",
          ...args(input, output),
        ],
        { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
      );
      let stderr = "",
        timedOut = false,
        spawnError = null;
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, 180000);
      child.stdout.on("data", progressParser(duration, report));
      child.stderr.on("data", (b) => {
        stderr = (stderr + b.toString()).slice(-65536);
      });
      child.once("error", (e) => {
        spawnError = e;
      });
      child.once("close", (code) => {
        clearTimeout(timer);
        if (spawnError || timedOut || code !== 0)
          reject(
            error(
              spawnError?.message ||
                (timedOut
                  ? "conversion timeout"
                  : stderr.trim() || "conversion failed"),
            ),
          );
        else resolve();
      });
    });
    const result = finish(output);
    report(1, duration ?? null, duration);
    return result;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
module.exports = { transcodeVideo, transcodeVideoAsync, progressParser };
