import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/base.css'
import { Gallery } from './ui/Gallery'

const prefersDark =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-color-scheme: dark)').matches

document.documentElement.dataset.theme = prefersDark ? 'dark' : 'light'

const showGallery = import.meta.env.DEV && window.location.hash === '#gallery'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>{showGallery ? <Gallery /> : <main>Actum</main>}</StrictMode>
  )
}
