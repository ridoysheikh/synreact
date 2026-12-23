export type Piece = { text: string; colour?: string; bold?: boolean }

const colours = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']

// Text coloured for a terminal, as pieces of one colour each. Other codes are dropped.
export function parseAnsi(text: string): Piece[] {
  let colour: string | undefined
  let bold = false
  const pieces: Piece[] = []
  for (const [i, part] of text.split(/\u001b\[([0-9;]*)m/).entries()) {
    if (i % 2 === 0) {
      if (part) pieces.push({ text: part, ...(colour && { colour }), ...(bold && { bold }) })
      continue
    }
    for (const code of part.split(';').map(Number)) {
      if (code === 0) [colour, bold] = [undefined, false]
      else if (code === 1) bold = true
      else if (code === 22) bold = false
      else if (code === 39) colour = undefined
      else if (code >= 30 && code <= 37) colour = colours[code - 30]
      else if (code === 90) colour = 'grey'
    }
  }
  return pieces
}

export const withoutAnsi = (text: string) => text.replace(/\u001b\[[0-9;]*m/g, '')
