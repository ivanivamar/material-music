/**
 * The DJ's picture outside the app (media notification, lock screen) while it talks: the same blue tile with
 * its voice bars that stands in for the cover in the player.
 */
const BARS = [14, 26, 36, 26, 14]

function draw(ctx: CanvasRenderingContext2D, px: number) {
  const g = ctx.createLinearGradient(px * 0.33, 0, px * 0.67, px)
  g.addColorStop(0, '#5b8dff')
  g.addColorStop(1, '#2b50c0')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, px, px)
  // a little smaller than in the app: the system may crop the edges
  const u = (px / 60) * 0.86
  const x0 = px / 2 - 20.5 * u
  ctx.fillStyle = '#fff'
  BARS.forEach((h, i) => {
    ctx.beginPath()
    ctx.roundRect(x0 + i * 9 * u, px / 2 - (h / 2) * u, 5 * u, h * u, 2.5 * u)
    ctx.fill()
  })
}

let memo: Promise<string | null> | null = null

/** The tile as a 512px PNG data URL. */
export function markPng(): Promise<string | null> {
  memo ??= Promise.resolve().then(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    draw(ctx, 512)
    return canvas.toDataURL('image/png')
  }).catch(() => null)
  return memo
}
