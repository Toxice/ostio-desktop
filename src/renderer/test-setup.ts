import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Runs after the afterEach of the test file. A file that resets timers, the store or the
// bridge there must call cleanup() first itself.
afterEach(cleanup)
