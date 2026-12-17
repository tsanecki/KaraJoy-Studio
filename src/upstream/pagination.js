(function (root) {
  "use strict";
  const count = (v) => Number.isInteger(v) && v >= 1 && v <= 64;
  const checks = {
    lineCount: count,
    fixed: (v) => typeof v === "boolean",
    preview: (v) => typeof v === "boolean",
  };
  function validate(p) {
    if (
      !p ||
      typeof p !== "object" ||
      Array.isArray(p) ||
      !count(p.lineCount) ||
      !checks.fixed(p.fixed) ||
      !checks.preview(p.preview)
    )
      throw Error("Invalid pagination");
    if (
      p.events !== undefined &&
      (!Array.isArray(p.events) ||
        p.events.length > 4096 ||
        p.events.some(
          (e, i) =>
            !e ||
            !Object.hasOwn(checks, e.property) ||
            !checks[e.property](e.value) ||
            !Number.isFinite(e.t) ||
            e.t < 0 ||
            (i && e.t < p.events[i - 1].t),
        ))
    )
      throw Error("Invalid pagination events");
  }
  function state(p, t) {
    const s = { lineCount: p.lineCount, fixed: p.fixed, preview: p.preview };
    for (const e of p.events || []) {
      if (e.t > t) break;
      s[e.property] = e.value;
    }
    return s;
  }
  // All positions are derived from the song time, never from previous frames.
  // A page is selected by a live row, preferably one being sung. Never hold a
  // completed row through a gap just because the next page has not begun.
  function layout(l, t) {
    const rows = l.lines || [],
      look = l.lookAhead ?? 1000,
      hold = l.hold ?? 200;
    const visible = (r) => t >= r.start - look && t <= r.end + hold;
    const live = rows.map((r, i) => ({ r, i })).filter(({ r }) => visible(r));
    if (!l.pagination) {
      const a = live.slice(0, l.lineCount || live.length);
      return a.map(({ r }, i) => ({
        row: r,
        slot: i,
        slots: a.length,
        preview: false,
      }));
    }
    const p = state(l.pagination, t);
    if (!live.length) return [];
    // In preview mode two alternating blocks share the configured screen budget.
    const split = p.preview && p.lineCount > 1,
      first = split ? Math.ceil(p.lineCount / 2) : p.lineCount,
      second = split ? p.lineCount - first : first;
    const pair = first + second;
    const pageOf = (i) =>
      split
        ? Math.floor(i / pair) * 2 + (i % pair >= first ? 1 : 0)
        : Math.floor(i / first);
    const startOf = (page) =>
      split
        ? Math.floor(page / 2) * pair + (page % 2 ? first : 0)
        : page * first;
    const sizeOf = (page) => (split && page % 2 ? second : first);
    const anchor = live.find(({ r }) => t >= r.start && t <= r.end) || live[0],
      page = pageOf(anchor.i),
      begin = startOf(page),
      size = sizeOf(page);
    const list = [];
    for (let i = begin; i < Math.min(rows.length, begin + size); i++) {
      const r = rows[i];
      if (t <= r.end + hold)
        list.push({
          row: r,
          index: i,
          slot: i - begin + (split && page % 2 ? first : 0),
          preview: t < r.start,
        });
    }
    if (split) {
      const next = page + 1,
        b = startOf(next),
        n = sizeOf(next);
      for (let i = b; i < Math.min(rows.length, b + n); i++) {
        const r = rows[i];
        if (t <= r.end + hold)
          list.push({
            row: r,
            index: i,
            slot: i - b + (next % 2 ? first : 0),
            preview: t < r.start,
          });
      }
    }
    const slots = split || p.fixed ? p.lineCount : list.length;
    return list.map((a, i) => ({
      ...a,
      slot: split || p.fixed ? a.slot : i,
      slots,
    }));
  }
  const api = { validate, state, layout };
  if (typeof module !== "undefined") module.exports = api;
  else root.Pagination = api;
})(globalThis);
