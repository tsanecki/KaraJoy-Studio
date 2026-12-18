(function (root) {
  "use strict";
  // All times are absolute song milliseconds. Union every voice before detecting gaps.
  // A missing lyric timeline is not evidence that the whole song is instrumental.
  function compile(scene, manifest = {}) {
    const layers = scene?.layers || [];
    if (layers.some((l) => l.type === "cdg"))
      return { intervals: [], outro: false };
    const intervals = [];
    for (const l of layers) {
      if (l.type !== "lyrics") continue;
      for (const r of l.lines || [])
        for (const p of r.segments || []) {
          if (
            typeof p.text !== "string" ||
            !p.text.trim() ||
            !Number.isFinite(p.start) ||
            !Number.isFinite(p.end)
          )
            continue;
          const start = Math.max(0, l.start ?? 0, p.start),
            end = Math.min(l.end ?? Infinity, p.end);
          if (end > start) intervals.push({ start, end });
        }
    }
    intervals.sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [];
    for (const a of intervals) {
      const last = merged.at(-1);
      if (last && a.start <= last.end) last.end = Math.max(last.end, a.end);
      else merged.push(a);
    }
    // Do not announce a final instrumental when the importer knows some text lacks times.
    return {
      intervals: merged,
      outro: !manifest.extensions?.timingIssues?.length,
    };
  }
  function state(
    timeline,
    t,
    {
      minSeconds = 10,
      durationMs = null,
      rate = 1,
      visibleLyrics = false,
    } = {},
  ) {
    const rows = timeline?.intervals;
    if (
      !rows?.length ||
      !Number.isFinite(t) ||
      t < 0 ||
      !Number.isFinite(minSeconds) ||
      minSeconds <= 0 ||
      visibleLyrics
    )
      return null;
    const knownDuration = Number.isFinite(durationMs) && durationMs > 0;
    if (knownDuration && t >= durationMs) return null;
    // First merged interval ending after t. Binary search works after arbitrary seeks.
    let lo = 0,
      hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rows[mid].end <= t) lo = mid + 1;
      else hi = mid;
    }
    const next = rows[lo];
    if (next && next.start <= t) return null;
    const start = lo ? rows[lo - 1].end : 0;
    if (!next && (!timeline.outro || !knownDuration)) return null;
    if (next && knownDuration && next.start >= durationMs) return null;
    const end = next ? next.start : durationMs;
    if (end - start < minSeconds * 1000 || t < start || t >= end) return null;
    const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
    return {
      kind: next ? (lo ? "break" : "intro") : "outro",
      start,
      end,
      progress: (t - start) / (end - start),
      remainingSeconds: Math.ceil((end - t) / 1000 / safeRate),
    };
  }
  function draw(ctx, width, height, s) {
    if (!s || !(width > 0 && height > 0)) return;
    const unit = Math.min(width / 1280, height / 720),
      w = width * 0.6,
      h = 12 * unit,
      x = (width - w) / 2,
      y = height * 0.83;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
    ctx.fillStyle = "#101624d9";
    ctx.fillRect(x - 18 * unit, y - 50 * unit, w + 36 * unit, 82 * unit);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${24 * unit}px sans-serif`;
    ctx.fillStyle = "#ffffff";
    const label =
      s.kind === "intro"
        ? "Wstęp"
        : s.kind === "outro"
          ? "Zakończenie"
          : "Przerwa instrumentalna";
    ctx.fillText(label, x, y - 23 * unit);
    ctx.textAlign = "right";
    ctx.font = `600 ${22 * unit}px sans-serif`;
    const n = s.remainingSeconds,
      clock = Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
    ctx.fillText(
      (s.kind === "outro" ? "Do końca: " : "Do tekstu: ") + clock,
      x + w,
      y - 23 * unit,
    );
    ctx.fillStyle = "#ffffff55";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#55dfc1";
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, s.progress)), h);
    ctx.restore();
  }
  const api = { compile, state, draw };
  if (typeof module !== "undefined") module.exports = api;
  else root.InstrumentalBreaks = api;
})(globalThis);
