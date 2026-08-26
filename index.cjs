/**
 * blur-region — blur or pixelate a rectangle of a canvas, with hard edges.
 *
 * Built for redaction: hiding a name, an address or an API key in a screenshot.
 * It deliberately does NOT use the Canvas2D `filter: blur()` shortcut — that filter
 * fades out its alpha at the edges of the region, so the original pixels show
 * through the border and small text stays readable. This implementation runs a
 * box blur over the region's own pixels, so what is covered is covered, and not a
 * single pixel outside the rectangle changes.
 *
 * Zero dependencies. Works in the browser and in Node: pass in a function that
 * creates a canvas (document.createElement / @napi-rs/canvas createCanvas).
 * Extracted from HaruOffice (https://www.webharu.com/office/blur-image/).
 *
 * MIT License / Web春 Inc. (Webharu Inc.)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else root.blurRegion = factory()
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict'

  var STRENGTH = { weak: 1, medium: 2, strong: 4 } // 領域サイズに対する相対係数

  /** 矩形を画像内にクランプして整数化。小さすぎる選択はnull */
  function clampRect(rect, W, H) {
    var x = Math.max(0, Math.round(Math.min(rect.x, rect.x + rect.w)))
    var y = Math.max(0, Math.round(Math.min(rect.y, rect.y + rect.h)))
    var x2 = Math.min(W, Math.round(Math.max(rect.x, rect.x + rect.w)))
    var y2 = Math.min(H, Math.round(Math.max(rect.y, rect.y + rect.h)))
    var w = x2 - x
    var h = y2 - y
    if (w < 4 || h < 4) return null
    return { x: x, y: y, w: w, h: h }
  }

  /**
   * canvas（編集対象・原寸）の矩形領域にぼかし or モザイクを適用する。
   * createCanvas: (w, h) => canvas を注入（ブラウザ: document.createElement / Node: @napi-rs/canvas）
   * mode: 'blur' | 'mosaic'／strength: 'weak' | 'medium' | 'strong'
   * 返り値: 適用した矩形（クランプ済み）。選択が小さすぎたらnull（何もしない）
   */
  function applyRegion(canvas, createCanvas, rect, mode, strength) {
    var r = clampRect(rect, canvas.width, canvas.height)
    if (!r) return null
    var k = STRENGTH[strength] || STRENGTH.medium
    var ctx = canvas.getContext('2d')

    if (mode === 'mosaic') {
      // 領域を縮小→補間なし拡大。ブロックサイズは領域の長辺に比例（強いほど粗い）
      var block = Math.max(4, Math.round((Math.max(r.w, r.h) / 40) * k))
      var sw = Math.max(1, Math.round(r.w / block))
      var sh = Math.max(1, Math.round(r.h / block))
      var small = createCanvas(sw, sh)
      var sctx = small.getContext('2d')
      sctx.drawImage(canvas, r.x, r.y, r.w, r.h, 0, 0, sw, sh)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(small, 0, 0, sw, sh, r.x, r.y, r.w, r.h)
      ctx.imageSmoothingEnabled = true
      return r
    }

    /* blur: 自前のbox blur 3パス（ガウス近似）。canvasのfilter='blur()'は使わない——
       filterはぼかし範囲の端でアルファが減衰し、書き戻し時に下のくっきりした元画像が
       透けて写る（2026-08-26実測・「We」が読めた事故）。自前実装ならエッジクランプで
       画像端も正しく、アルファは常に255＝透けない。Node/ブラウザで挙動も完全一致 */
    var radius = Math.max(3, Math.round((Math.max(r.w, r.h) / 32) * k))
    var pad = radius + 1
    var sx = Math.max(0, r.x - pad)
    var sy = Math.max(0, r.y - pad)
    var sw2 = Math.min(canvas.width, r.x + r.w + pad) - sx
    var sh2 = Math.min(canvas.height, r.y + r.h + pad) - sy
    var id = ctx.getImageData(sx, sy, sw2, sh2)
    boxBlur3(id.data, sw2, sh2, radius)
    ctx.putImageData(id, sx, sy, r.x - sx, r.y - sy, r.w, r.h) // 書き戻しは選択領域のみ
    return r
  }

  /** RGBAバッファへ水平/垂直のbox blurを3回（ガウス近似）。エッジはクランプ・αは触らない */
  function boxBlur3(d, w, h, radius) {
    var tmp = new Uint8ClampedArray(d.length)
    for (var pass = 0; pass < 3; pass++) {
      boxPass(d, tmp, w, h, radius, true)   // 水平: d→tmp
      boxPass(tmp, d, w, h, radius, false)  // 垂直: tmp→d
    }
  }

  function boxPass(src, dst, w, h, radius, horizontal) {
    var lineLen = horizontal ? w : h
    var lines = horizontal ? h : w
    var stride = horizontal ? 4 : w * 4
    var lineStride = horizontal ? w * 4 : 4
    var win = radius * 2 + 1
    for (var line = 0; line < lines; line++) {
      var base = line * lineStride
      for (var ch = 0; ch < 3; ch++) { // RGBのみ（αは維持）
        var o = base + ch
        var sum = 0
        for (var i = -radius; i <= radius; i++) {
          sum += src[o + Math.min(lineLen - 1, Math.max(0, i)) * stride]
        }
        for (var p = 0; p < lineLen; p++) {
          dst[o + p * stride] = sum / win
          var addI = Math.min(lineLen - 1, p + radius + 1)
          var subI = Math.max(0, p - radius)
          sum += src[o + addI * stride] - src[o + subI * stride]
        }
      }
      // αはそのままコピー
      for (var q = 0; q < lineLen; q++) dst[base + 3 + q * stride] = src[base + 3 + q * stride]
    }
  }

  return { applyRegion: applyRegion, clampRect: clampRect }
})
