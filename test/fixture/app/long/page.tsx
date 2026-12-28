// Slow in the browser only: each part notes the timer's count as it renders.
function Part({ index }: { index: number }) {
  if (typeof window !== 'undefined') {
    const seen = window as unknown as { ticks?: number; parts?: number[] }
    ;(seen.parts ??= []).push(seen.ticks ?? 0)
    for (const end = performance.now() + 2; performance.now() < end; );
  }
  return <li>Part {index}</li>
}

export default function Long() {
  return <ul>{Array.from({ length: 100 }, (_, index) => <Part key={index} index={index} />)}</ul>
}
