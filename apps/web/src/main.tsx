import './zodConfig.ts'
import './index.css'

import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { SessionProvider } from './auth/SessionContext.tsx'
import router from './router.tsx'

// A file of the build this tab opened with has gone since a deploy, so load the new build
window.addEventListener('vite:preloadError', () => {
  location.reload()
})

const root = document.getElementById('root')
if (!root) throw new Error('index.html has no #root element')

createRoot(root).render(
  <StrictMode>
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  </StrictMode>,
)
