/**
 * Sticky bars (DS): the parts of a page you keep reaching for (tabs, filters, sort, find) stick under the top
 * bar while you scroll (CSS). This marks the stuck ones (`is-stuck`) so they get the pinned backdrop, shows
 * a page's StickyTitle once its own title (the first h1 after it) has gone under the top bar, and puts one
 * hairline under the lowest pinned piece (`is-edge`). Called on the page scroller's scroll.
 */
const STICKY_SEL = '.sn-lib-sticky, .sn-search-bar, .sn-rl-tools, .sn-rl-sec-head, .sn-pl-tools, .sn-pl-head, .sn-up-toolbar, .sn-set-findwrap, .sn-dl-section-head'

export function markStuck(sc: HTMLElement) {
  const top = sc.getBoundingClientRect().top
  sc.querySelectorAll<HTMLElement>(STICKY_SEL).forEach((el) => {
    const t = parseFloat(getComputedStyle(el).top) || 0
    const on = sc.scrollTop > 0 && el.getBoundingClientRect().top - top <= t + 0.5
    if (el.classList.contains('is-stuck') !== on) el.classList.toggle('is-stuck', on)
  })
  const base = top + (parseFloat(getComputedStyle(sc).getPropertyValue('--stick-base')) || 0)
  sc.querySelectorAll<HTMLElement>('.sn-stitle').forEach((el) => {
    const hs = el.parentNode ? Array.from((el.parentNode as Element).querySelectorAll('h1')) : []
    const t = hs.find((h) => !el.contains(h) && el.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING)
    const on = sc.scrollTop > 0 && (t ? t.getBoundingClientRect().bottom <= base + 4 : sc.scrollTop > 48)
    if (el.classList.contains('is-shown') !== on) el.classList.toggle('is-shown', on)
  })
  let edge: Element | null = null
  let low = -1
  sc.querySelectorAll('.is-stuck, .sn-stitle.is-shown').forEach((el) => {
    const b = el.getBoundingClientRect().bottom
    if (b > low) {
      low = b
      edge = el
    }
  })
  sc.querySelectorAll('.is-edge').forEach((el) => el !== edge && el.classList.remove('is-edge'))
  if (edge) (edge as Element).classList.add('is-edge')
  if (edge) sc.setAttribute('data-stuck', '')
  else sc.removeAttribute('data-stuck')
}
