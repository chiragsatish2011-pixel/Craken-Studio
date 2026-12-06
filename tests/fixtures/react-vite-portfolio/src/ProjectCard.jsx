export function ProjectCard({ title, year }) {
  return (
    <article className="card">
      <h3>{title}</h3>
      <p style={{ opacity: 0.7 }}>Shipped in {year}</p>
    </article>
  )
}
