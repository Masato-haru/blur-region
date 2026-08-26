# blur-region

Blur or pixelate a **rectangle** of a canvas — with hard edges, for redaction.

The obvious way to blur part of a canvas is `ctx.filter = 'blur(8px)'` and redraw the region. Do that on a screenshot and you get a redaction that leaks: the filter fades its alpha towards the edges of what you draw, so the original pixels show through the border of the box, and small text near the edge stays readable. This library runs a box blur over the region's own pixels instead. What is covered is covered, and **not one pixel outside the rectangle changes**.

- Zero dependencies, one file, ~5 KB. Browser and Node (UMD).
- `blur` and `mosaic` modes, three strengths
- Strength scales with the size of the region, so a small name badge and a full paragraph both end up unreadable
- Never touches pixels outside the rectangle — safe to run repeatedly, easy to undo by keeping the previous canvas

## Install

```bash
npm install blur-region
```

## Use

You pass in the canvas to edit and a function that creates a scratch canvas, because that is the one thing browsers and Node spell differently.

```js
const { applyRegion, clampRect } = require('blur-region')

// Browser
const createCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })

// Node
// const { createCanvas } = require('@napi-rs/canvas')

const rect = applyRegion(
  canvas,                              // the canvas to edit, at its natural size
  createCanvas,
  { x: 120, y: 64, w: 240, h: 40 },    // the area to hide
  'mosaic',                            // 'blur' | 'mosaic'
  'strong'                             // 'weak' | 'medium' | 'strong'
)
// → the rectangle that was actually applied (clamped to the image), or null if the
//   selection was too small to be meaningful
```

`clampRect(rect, width, height)` is exported separately so a drag-to-select UI can show the user the same rectangle the engine will use.

## Tests

```bash
npm install --no-save @napi-rs/canvas
node test/acceptance.mjs
```

The tests draw stripes (standing in for text), redact a rectangle, and assert what a redaction tool must guarantee:

```
OK   blur: not one pixel outside the region changed — 0 changed
OK   blur: the original content is destroyed — 24 → 0 transitions per row
OK   mosaic: the edge is covered as well as the middle — 0 vs 1 transitions per row
```

That last check is the one that fails with canvas `filter: blur()`.

---

## 日本語

canvasの**矩形領域だけ**をぼかす・モザイクにするライブラリです。目隠し（黒塗り）用途に、縁までしっかり潰します。

canvasの一部をぼかすとき `ctx.filter = 'blur(8px)'` で描き直すのが手軽ですが、**目隠しとしては漏れます**。このフィルタは描画の縁に向かってαが薄くなるため、枠の際で元の画像が透けて、端にある小さな文字が読めてしまいます。このライブラリは領域内の画素に対して自前のboxブラーを掛けます。覆った所は確実に覆われ、**矩形の外は1画素も変わりません**。

- 依存ゼロ・1ファイル・約5KB・ブラウザとNode両対応（UMD）
- `blur` と `mosaic`、強さ3段階。強さは領域サイズに比例するので、名札1つでも段落全体でも読めなくなります
- 領域外を触らないので、繰り返し適用しても安全（元canvasを持っておけばundoも簡単）

```js
const { applyRegion } = require('blur-region')
const createCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
applyRegion(canvas, createCanvas, { x: 120, y: 64, w: 240, h: 40 }, 'mosaic', 'strong')
```

テストは縞模様（文字の代わり）を塗りつぶし、「領域外の変化0画素」「領域内の元の内容が消えている」「**縁が中央と同じだけ潰れている**」を実測で確認します。最後の1つが、canvasのfilterブラーでは落ちる項目です。

## License

MIT © Web春 Inc. (Webharu Inc.)

---

Built for [HaruOffice](https://www.webharu.com/office/) — browser-only office tools that never upload your files.
This engine powers [画像 ぼかし](https://www.webharu.com/office/blur-image/).
The full parts pack + AI-integration kit is available free with sign-in at [webharu.com/office/parts/](https://www.webharu.com/office/parts/).
