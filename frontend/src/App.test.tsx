import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

describe('App', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no backend in tests')))
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('falls back to the Setup screen when no shift can be loaded', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Plan Shift' })).toBeInTheDocument()
  })
})
