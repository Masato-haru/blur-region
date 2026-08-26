/**
 * Acceptance tests — run with: node test/acceptance.mjs
 * Requires @napi-rs/canvas (dev only — the library itself has no dependencies).
 *
 * The claims worth proving for a redaction tool:
 *   1. nothing outside the rectangle changes — not one pixel
 *   2. inside the rectangle, the content is actually destroyed (not just softened
 *      at the middle while the edges stay legible, which is what canvas filter blur does)
 *   3. the edges of the region are covered as thoroughly as the centre
 */
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const { applyRegion, clampRect } = require(join(here, '..', 'index.cjs'))

let canvasMod
try {
  canvasMod = require('@napi-rs/canvas')
} catch {
  console.error('These tests need a canvas implementation: npm install --no-save @napi-rs/canvas')
  process.exit(1)
}
const createCanvas = (w, h) => canvasMod.createCanvas(w, h)

let failed = 0
function check(name, cond, detail = '') {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
  if (!cond) failed++
}

/** A test image: white background, black vertical stripes (stands in for text). */
function striped(w, h) {
  const c = createCanvas(w, h)
  const x = c.getContext('2d')
  x.fillStyle = '#fff'
  x.fillRect(0, 0, w, h)
  x.fillStyle = '#000'
  for (let i = 0; i < w; i += 6) x.fillRect(i, 0, 3, h)
  return c
}
const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data
/**
 * How much fine detail is left in a band: the number of light/dark transitions.
 * Stripes give many; a blur gives almost none; a mosaic gives only its block edges.
 * (Plain min/max contrast cannot judge a mosaic — its blocks stay pure black and white.)
 */
function detail(data, w, x0, y0, bw, bh) {
  let edges = 0
  for (let y = y0; y < y0 + bh; y++) {
    for (let x = x0; x < x0 + bw - 1; x++) {
      const a = data[(y * w + x) * 4]
      const b = data[(y * w + x + 1) * 4]
      if (Math.abs(a - b) > 40) edges++
    }
  }
  return Math.round(edges / bh) // transitions per row
}

const W = 200, H = 120
const RECT = { x: 40, y: 30, w: 80, h: 50 }

for (const mode of ['blur', 'mosaic']) {
  const canvas = striped(W, H)
  const before = pixels(canvas).slice()
  const applied = applyRegion(canvas, createCanvas, RECT, mode, 'strong')
  const after = pixels(canvas)

  check(`${mode}: returns the clamped rectangle`, applied && applied.w === RECT.w && applied.h === RECT.h,
    JSON.stringify(applied))

  // 1. Nothing outside the rectangle may change.
  let outsideChanged = 0
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inside = x >= RECT.x && x < RECT.x + RECT.w && y >= RECT.y && y < RECT.y + RECT.h
      if (inside) continue
      const i = (y * W + x) * 4
      if (before[i] !== after[i] || before[i + 1] !== after[i + 1] || before[i + 2] !== after[i + 2]) outsideChanged++
    }
  }
  check(`${mode}: not one pixel outside the region changed`, outsideChanged === 0, `${outsideChanged} changed`)

  // 2. Inside, the stripes must be gone. What "gone" looks like differs by mode:
  //    a blur leaves a smooth area (no transitions at all), while a mosaic legitimately
  //    keeps its own block edges — but never anything finer than one block.
  const band = RECT.w - 8
  const inBefore = detail(before, W, RECT.x + 4, RECT.y + 4, band, RECT.h - 8)
  const inAfter = detail(after, W, RECT.x + 4, RECT.y + 4, band, RECT.h - 8)
  const limit = mode === 'blur' ? 1 : Math.floor(band / 4) // 4px is the engine's smallest block
  check(`${mode}: the original content is destroyed`, inAfter <= limit && inAfter < inBefore / 2,
    `${inBefore} → ${inAfter} transitions per row (allowed for ${mode}: ${limit})`)

  // 3. The edge of the region must be covered as well as the middle — this is the
  //    exact failure mode of canvas filter blur, where borders stay readable.
  const edge = detail(after, W, RECT.x, RECT.y, 8, RECT.h)
  const middle = detail(after, W, Math.round(RECT.x + RECT.w / 2 - 4), RECT.y, 8, RECT.h)
  check(`${mode}: the edge is covered as well as the middle`, edge <= middle + 1,
    `${edge} vs ${middle} transitions per row (canvas filter blur fails here)`)
}

/* ---------- rectangle handling ---------- */

check('clampRect keeps a rectangle inside the image',
  JSON.stringify(clampRect({ x: -20, y: -20, w: 100, h: 100 }, 50, 50)) === JSON.stringify({ x: 0, y: 0, w: 50, h: 50 }))
check('clampRect rejects a selection that is too small to mean anything',
  clampRect({ x: 0, y: 0, w: 2, h: 2 }, 50, 50) === null)
check('applyRegion does nothing for a too-small selection',
  applyRegion(striped(W, H), createCanvas, { x: 0, y: 0, w: 2, h: 2 }, 'blur', 'medium') === null)

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed')
process.exit(failed ? 1 : 0)
