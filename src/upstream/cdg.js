(function (root) {
  class CDG {
    constructor(bytes) {
      this.bytes = bytes;
      this.reset();
    }
    reset() {
      this.pos = 0;
      this.pixels = new Uint8Array(300 * 216);
      this.palette = Array.from({ length: 16 }, () => [0, 0, 0]);
      this.transparent = -1;
      this.h = 0;
      this.v = 0;
    }
    advance(ms) {
      const n = Math.min(
        Math.floor(Math.max(0, ms) * 0.3),
        Math.floor(this.bytes.length / 24),
      );
      if (n < this.pos) this.reset();
      while (this.pos < n) {
        this.packet(this.bytes.subarray(this.pos * 24, ++this.pos * 24));
      }
    }
    packet(p) {
      if ((p[0] & 63) !== 9) return;
      const cmd = p[1] & 63,
        d = p.subarray(4, 20),
        c = d[0] & 15;
      if (cmd === 1) {
        if ((d[1] & 15) === 0) this.pixels.fill(c);
      } else if (cmd === 2) {
        for (let y = 0; y < 216; y++)
          for (let x = 0; x < 300; x++)
            if (x < 6 || x >= 294 || y < 12 || y >= 204)
              this.pixels[y * 300 + x] = c;
      } else if (cmd === 6 || cmd === 38) {
        const y = (d[2] & 31) * 12,
          x = (d[3] & 63) * 6;
        if (y >= 216 || x >= 300) return;
        for (let j = 0; j < 12; j++)
          for (let i = 0; i < 6; i++) {
            const idx = (y + j) * 300 + x + i,
              col = d[(d[4 + j] >> (5 - i)) & 1] & 15;
            this.pixels[idx] = cmd === 38 ? this.pixels[idx] ^ col : col;
          }
      } else if (cmd === 30 || cmd === 31) {
        for (let i = 0; i < 8; i++) {
          const v = ((d[i * 2] & 63) << 6) | (d[i * 2 + 1] & 63);
          this.palette[(cmd === 31 ? 8 : 0) + i] = [
            ((v >> 8) & 15) * 17,
            ((v >> 4) & 15) * 17,
            (v & 15) * 17,
          ];
        }
      } else if (cmd === 28) {
        this.transparent = c;
      } else if (cmd === 20 || cmd === 24) {
        this.h = Math.min(d[1] & 7, 5);
        this.v = Math.min(d[2] & 15, 11);
        const hc = (d[1] >> 4) & 3,
          vc = (d[2] >> 4) & 3,
          dx = hc === 1 ? 6 : hc === 2 ? -6 : 0,
          dy = vc === 1 ? 12 : vc === 2 ? -12 : 0;
        if (dx || dy) {
          const old = this.pixels.slice();
          for (let y = 0; y < 216; y++)
            for (let x = 0; x < 300; x++) {
              let sx = x - dx,
                sy = y - dy;
              this.pixels[y * 300 + x] =
                cmd === 24
                  ? old[((sy + 216) % 216) * 300 + ((sx + 300) % 300)]
                  : sx < 0 || sx >= 300 || sy < 0 || sy >= 216
                    ? c
                    : old[sy * 300 + sx];
            }
        }
      }
    }
    rgba() {
      const a = new Uint8ClampedArray(288 * 192 * 4);
      for (let y = 0; y < 192; y++)
        for (let x = 0; x < 288; x++) {
          const c = this.pixels[(y + 12 + this.v) * 300 + x + 6 + this.h],
            i = (y * 288 + x) * 4;
          a.set(this.palette[c], i);
          a[i + 3] = c === this.transparent ? 0 : 255;
        }
      return a;
    }
  }
  if (typeof module !== "undefined") module.exports = CDG;
  else root.CDG = CDG;
})(globalThis);
