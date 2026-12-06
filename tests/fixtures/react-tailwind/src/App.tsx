import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Hero } from './Hero'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Hero name="Ada" />} />
        <Route path="/about" element={<Hero name="About" />} />
      </Routes>
    </BrowserRouter>
  )
}
