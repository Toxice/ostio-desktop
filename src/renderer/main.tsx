import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/base.css'
import './styles/app.css'
import { App } from './App'
import { Gallery } from './ui/Gallery'

const media =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null

document.documentElement.dataset.theme = media?.matches ? 'dark' : 'light'

const showGallery = import.meta.env.DEV && window.location.hash === '#gallery'

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>{showGallery ? <Gallery /> : <App />}</StrictMode>
  )
}
