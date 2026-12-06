import { Nav } from './Nav.jsx'
import { ProjectCard } from './ProjectCard.jsx'

const PROJECTS = [
  { title: 'Tidepool', year: 2024 },
  { title: 'Lantern', year: 2025 },
]

export default function App() {
  return (
    <>
      <Nav />
      <section className="hero">
        <h1 style={{ fontSize: 64, margin: 0 }}>Designer and engineer.</h1>
        <p>I build calm, fast interfaces.</p>
      </section>
      <section id="work" className="cards">
        {PROJECTS.map((p) => (
          <ProjectCard key={p.title} title={p.title} year={p.year} />
        ))}
        <ProjectCard title="Atlas" year={2023} />
      </section>
    </>
  )
}
