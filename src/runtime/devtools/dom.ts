type Child = Node | string | false | null | undefined
type Props = { [name: string]: string | number | boolean | undefined | ((event: any) => unknown) }

function build<T extends Element>(element: T, props: Props, children: Child[]) {
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue
    if (typeof value === 'function') element.addEventListener(name.slice(2), value)
    else element.setAttribute(name, value === true ? '' : String(value))
  }
  element.append(...children.filter((child): child is Node | string => Boolean(child)))
  return element
}

export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]) =>
  build(document.createElement(tag), props, children)

const svg = (tag: string, props: Props, ...children: Child[]) =>
  build(document.createElementNS('http://www.w3.org/2000/svg', tag), props, children)

const paths = {
  left: 'M10 3.5 5.5 8l4.5 4.5',
  right: 'M6 3.5 10.5 8 6 12.5',
  cross: 'm3.5 3.5 9 9m0-9-9 9',
  copy: 'M10.5 5.5v-3h-8v8h3m0-5h8v8h-8z',
  check: 'm3 8.5 3.5 3.5L13 4.5',
  code: 'M5 4 1.5 8 5 12m6-8 3.5 4L11 12M9.5 2.5l-3 11',
  fold: 'm4.5 6 3.5-3.5L11.5 6m-7 4L8 13.5l3.5-3.5',
  settings: 'M2 4.5h7m3 0h2m-12 7h2m3 0h7M10.5 3v3m-5 4v3',
}

export const icon = (name: keyof typeof paths) =>
  svg('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true' },
    svg('path', { d: paths[name], fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }))

const arm = 'M17 27 60 2 103 27 86 37 60 22 34 37Z'
const cube = 'M60 31 84 45 60 59 36 45ZM36 53 56.5 65V89L36 77ZM84 53 63.5 65V89L84 77Z'

export const logo = () =>
  svg('svg', { viewBox: '0 0 120 120', width: 20, height: 20, 'aria-hidden': 'true' },
    svg('defs', {}, svg('linearGradient', { id: 'cyan', x1: 0, y1: 0, x2: 0.75, y2: 1 },
      svg('stop', { 'stop-color': '#00dcf6' }), svg('stop', { offset: 1, 'stop-color': '#0086dc' }))),
    svg('g', { class: 'shape' }, ...[0, 120, 240].map((turn) => svg('path', { d: arm, transform: `rotate(${turn} 60 60)` })), svg('path', { d: cube })))
