/**
 * The desktop layout is drawn at `--z` of the design's size (styles/mm-app.css). The browser then reports positions in
 * screen pixels, while `left`, `top`, scrollTop and offsetWidth are in the layout's own. These give the layout's own.
 * On the phone the scale is 1.
 */
const z = () => (document.documentElement as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1

/** A length or a position on the screen, in the layout's pixels. */
export const px = (n: number) => n / z()
export const winW = () => window.innerWidth / z()
export const winH = () => window.innerHeight / z()
export function box(el: Element) {
  const r = el.getBoundingClientRect()
  const k = z()
  return { left: r.left / k, top: r.top / k, right: r.right / k, bottom: r.bottom / k, width: r.width / k, height: r.height / k }
}
