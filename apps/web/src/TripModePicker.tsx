import { useId } from 'react'

export type TripMode = 'home' | 'out'

const options = [
  { id: 'home', label: 'Going Home', description: 'Residential, free, and overnight street parking.' },
  { id: 'out', label: 'Going Out', description: 'Metered street parking, cost, and walking distance.' },
] as const

export function TripModePicker({ mode, onChange, showDescription = true }: {
  mode: TripMode
  onChange(mode: TripMode): void
  showDescription?: boolean
}) {
  const field = useId()
  return <fieldset aria-describedby={showDescription ? `${field}-description` : undefined}>
    <legend>Trip mode</legend>
    <div className="mode-options">
      {options.map((option) => <label className="mode-option" key={option.id}>
        <input
          type="radio"
          name={field}
          value={option.id}
          checked={option.id === mode}
          onChange={() => onChange(option.id)}
        />
        <span className={`mode-symbol mode-symbol--${option.id}`} aria-hidden="true" />
        <span className="mode-label">{option.label}</span>
        <span className="mode-selection" aria-hidden="true" />
      </label>)}
    </div>
    {showDescription && <p className="mode-description" id={`${field}-description`} aria-live="polite">{options.find(({ id }) => id === mode)?.description}</p>}
  </fieldset>
}
