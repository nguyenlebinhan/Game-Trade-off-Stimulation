import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { GameShell } from './GameShell'

beforeEach(() => {
  window.localStorage.clear()
  window.localStorage.setItem('architecture-run:mission-intro-seen', 'true')
})
afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('campaign level flow', () => {
  it('shows only Flash sale as selectable in the entry menu', () => {
    render(<GameShell />)
    expect(screen.getByRole('dialog', { name: 'What system do you want to work on?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Team chat/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Video platform/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /Flash sale/ }))

    expect(screen.queryByRole('dialog', { name: 'What system do you want to work on?' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Database overload' })).toBeInTheDocument()
    expect(screen.getByText(/FLASH SALE \/ LEVEL 1 OF 4/)).toBeInTheDocument()
    expect(window.localStorage.getItem('architecture-run:selected-learning-scenario')).toBe('flash-sale')
    expect(screen.getByLabelText('Choose the bottleneck')).toBeEnabled()
    expect(screen.getByRole('option', { name: 'Primary database' })).toBeInTheDocument()
  })

  it('keeps the bottleneck selector visible when a saved completion flag is present', () => {
    window.localStorage.setItem('architecture-run:completion:flash-sale', 'true')
    render(<GameShell />)
    fireEvent.click(screen.getByRole('button', { name: /Flash sale/ }))

    expect(screen.getByText('GENERAL LEVEL')).toBeInTheDocument()
    expect(screen.getByLabelText('Choose the bottleneck')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Primary database' })).toBeInTheDocument()
  })

  it('keeps Team chat and Video platform unavailable in the campaign map', () => {
    render(<GameShell />)
    fireEvent.click(screen.getByRole('button', { name: /Flash sale/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Open campaign map' }))

    expect(screen.getByRole('button', { name: /Team chat/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Video platform/ })).toBeDisabled()
    expect(screen.getByRole('dialog', { name: 'Learn architecture by solving systems' })).toBeInTheDocument()
    expect(window.localStorage.getItem('architecture-run:selected-learning-scenario')).toBe('flash-sale')
  })

  it('inspects the selected component in the architecture inspector', () => {
    render(<GameShell />)
    fireEvent.click(screen.getByRole('button', { name: /Flash sale/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Select APP SERVER' }))
    fireEvent.click(screen.getByRole('button', { name: /Inspect component/ }))

    expect(screen.getByRole('region', { name: 'Placed element inspector' })).toBeInTheDocument()
    expect(screen.getByLabelText('Request capacity (requests/sec)')).toHaveValue(500)
    expect(screen.getByText('Focused App Server in the architecture inspector.')).toBeInTheDocument()
  })

  it('unlocks Guided after General, requires a strategy run, then advances to Self-configure', async () => {
    window.localStorage.setItem('architecture-run:completion:flash-sale', 'true')
    render(<GameShell />)

    fireEvent.click(screen.getByRole('button', { name: 'Open campaign map' }))
    fireEvent.click(screen.getByRole('button', { name: /Compare architecture choices/ }))
    expect(screen.getByText('GUIDED TRADE-OFFS LEVEL')).toBeInTheDocument()

    const strategies = within(screen.getByRole('group', { name: 'Guided architecture strategies' }))
    for (const strategy of [/Scale up/, /Read replica/, /Sharding/]) {
      fireEvent.click(strategies.getByRole('button', { name: strategy }))
      fireEvent.click(screen.getByRole('button', { name: 'Step simulation' }))
      await waitFor(() => expect(strategies.getByRole('button', { name: strategy })).toHaveTextContent('TESTED'))
    }

    expect(screen.queryByRole('dialog', { name: /Continue to Self-configure/ })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Guided strategy comparison' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'I reviewed the comparison' }))

    expect(await screen.findByRole('dialog', { name: 'Continue to Self-configure?' })).toBeInTheDocument()
    expect(window.localStorage.getItem('architecture-run:completion:flash-sale:2')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Start Self-configure' }))

    await waitFor(() => expect(screen.getByText(/LEVEL 3 OF 4/)).toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'Design within constraints' })).toBeInTheDocument()
  })
})
