import { z } from 'zod'

// Zod tries eval once to compile its checks, which the Content Security Policy refuses and reports. Imported first in
// main.tsx, before any schema exists, as an import's code runs before the code of the file that imports it.
z.config({ jitless: true })
