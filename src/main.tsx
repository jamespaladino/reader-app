import { createRoot } from 'react-dom/client'
import { App } from './App'
import { renameStoredKeys } from './lib/renamed-storage'
import './styles.css'

try { renameStoredKeys() } catch { /* storage unavailable: nothing to move */ }
createRoot(document.getElementById('root')!).render(<App />)
