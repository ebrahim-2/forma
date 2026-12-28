import { z } from 'zod'

// The Tauri WebView has a strict script policy. Use the interpreter for every
// editor schema, including the ones constructed during module initialization.
z.config({ jitless: true })
