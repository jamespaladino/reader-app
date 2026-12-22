import { createRoot } from 'react-dom/client'
import { App } from './App'
import { renameStoredKeys } from './lib/renamed-storage'
import './styles.css'

try { renameStoredKeys() } catch { /* storage unavailable: nothing to move */ }
// Saves covers on the device; without it they load from Open Library as usual.
navigator.serviceWorker?.register(import.meta.env.BASE_URL + 'covers-sw.js').catch(() => {})
createRoot(document.getElementById('root')!).render(<App />)
