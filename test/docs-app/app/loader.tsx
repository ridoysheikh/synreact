// Plain HTML, drawn at build time. It shows until the first page does, and not at all
// where the server or the build has already made the page.
export default function Loader() {
  return <p style={{ font: '16px system-ui', padding: 24 }}>Starting…</p>
}
