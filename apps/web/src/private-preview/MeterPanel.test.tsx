import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MeterPanel, ProviderStatus } from './MeterPanel'
import type { Meter, MeterSnapshot } from './meterClient'

describe('meter availability evidence', () => {
  it('shows stale vacancy with its observation time in the historical view', () => {
    const meter: Meter = {
      id: 'synthetic-1', point: [-118.447, 34.062], status: 'STALE', reported: 'VACANT',
      observedAt: '2026-12-06T18:00:00Z', blockface: 'Synthetic', meterType: '', rateType: 'TOD', rateRange: '$1.00 - $3.00', timeLimit: '2HR',
    }
    const view: MeterSnapshot = {
      inventorySHA256: 'a'.repeat(64), inventoryAsOf: '2026-12-06T12:00:00Z',
      evidenceKind: 'SYNTHETIC', asOf: '2026-12-06T21:30:00Z', freshSeconds: 300,
    }
    const { rerender } = render(<MeterPanel meter={meter} view={view} lastReported={false} canRoute={false} pending={false} close={() => {}} />)
    expect(screen.getByText('Stale observation')).toBeInTheDocument()
    expect(screen.getByText('TOD · $1.00 - $3.00')).toBeInTheDocument()
    expect(screen.getByText('2HR')).toBeInTheDocument()
    expect(screen.getByText('Unknown charging schedule')).toBeInTheDocument()
    expect(screen.queryByText('Fresh sensor-reported vacancy')).not.toBeInTheDocument()
    rerender(<MeterPanel meter={meter} view={view} lastReported canRoute={false} pending={false} close={() => {}} />)
    expect(screen.getByText('Last report: vacant')).toBeInTheDocument()
    expect(screen.getByText('Age at last refresh')).toBeInTheDocument()
    expect(screen.getByText('3 h 30 min')).toBeInTheDocument()
    expect(screen.getByText('Dec 6, 10:00 AM PST').closest('time')).toHaveAttribute('datetime', meter.observedAt)
    expect(screen.getByText('Predicted availability')).toBeInTheDocument()
  })

  it('reports an unavailable provider separately from its last successful poll', () => {
    render(<ProviderStatus provider={{
      status: 'PROVIDER_UNAVAILABLE', checkedAt: '2026-12-06T19:00:00Z',
      lastSuccessAt: '2026-12-06T18:55:00Z',
    }} />)
    const status = within(screen.getByRole('status'))
    expect(status.getByText(/LADOT feed unavailable/)).toBeInTheDocument()
    expect(status.getByText('Dec 6, 10:55 AM PST')).toBeInTheDocument()
  })
})
