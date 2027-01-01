import fs from 'node:fs'

const read = (file: string) => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

// Proportional memory of every process in a group, in MB.
export function memory(group: number) {
  let kb = 0
  for (const pid of fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p))) {
    if (read(`/proc/${pid}/stat`).split(') ').pop()!.split(' ')[2] !== String(group)) continue
    for (const m of read(`/proc/${pid}/smaps_rollup`).matchAll(/^(?:Pss|SwapPss):\s+(\d+)/gm)) kb += Number(m[1])
  }
  return Math.round(kb / 1024)
}
