import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { suggestPlaces, type Place } from './searchClient'

type Matches = { query: string; places: Place[]; unavailable?: boolean }

export function PlaceInput({ label, value, selected, enabled, onEdit, onChoose, suggest = suggestPlaces }: {
  label: string
  value: string
  selected: boolean
  enabled: boolean
  onEdit(value: string): void
  onChoose(place: Place): void
  suggest?: typeof suggestPlaces
}) {
  const id = useId()
  const listId = id + '-places'
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [attempt, retry] = useState(0)
  const [matches, setMatches] = useState<Matches>()
  const query = value.trim()
  const eligible = enabled && open && !selected && query.length >= 3
  const current = eligible && matches?.query === query ? matches : undefined
  const choices = current?.places ?? []
  const listOpen = choices.length > 0
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!eligible) return
    const request = new AbortController()
    const timer = window.setTimeout(() => {
      void suggest(query, request.signal).then((places) => {
        if (!request.signal.aborted) setMatches({ query, places })
      }).catch(() => {
        if (!request.signal.aborted) setMatches({ query, places: [], unavailable: true })
      })
    }, 210)
    return () => { window.clearTimeout(timer); request.abort() }
  }, [eligible, query, attempt, suggest])

  function choose(place: Place) {
    onChoose(place)
    setOpen(false)
    setActive(-1)
    field.current?.focus()
  }

  function key(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && open) {
      setOpen(false)
      setActive(-1)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      if (listOpen) {
        const next = event.key === 'ArrowDown' ? (active + 1) % choices.length
          : active <= 0 ? choices.length - 1 : active - 1
        setActive(next)
        document.getElementById(listId + '-' + next)?.scrollIntoView({ block: 'nearest' })
      }
    }
    if (event.key === 'Enter' && listOpen) {
      event.preventDefault()
      if (active >= 0) choose(choices[active])
    }
  }

  return <div className="place-input">
    <label htmlFor={id}>{label}</label>
    <input
      ref={field}
      id={id}
      role={enabled ? 'combobox' : undefined}
      aria-autocomplete={enabled ? 'list' : undefined}
      aria-expanded={enabled ? listOpen : undefined}
      aria-controls={listOpen ? listId : undefined}
      aria-activedescendant={listOpen && active >= 0 ? listId + '-' + active : undefined}
      value={value}
      placeholder={enabled ? 'Street address or place' : 'Select a point on the map'}
      title={selected ? value : undefined}
      readOnly={!enabled}
      autoComplete="off"
      maxLength={120}
      onFocus={() => setOpen(true)}
      onBlur={() => { setOpen(false); setActive(-1) }}
      onChange={(event) => { setMatches(undefined); setActive(-1); setOpen(true); onEdit(event.target.value) }}
      onKeyDown={key}
    />
    {listOpen && <ul role="listbox" id={listId} aria-label={label + ' suggestions'}>
      {choices.map((item, i) => <li key={item.kind + ':' + item.id} id={listId + '-' + i} role="option"
        aria-selected={active === i} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(item)}>
        <span>{item.name}</span>
        <small>{item.kind}{item.label.startsWith(item.name + ', ') ? ' · ' + item.label.slice(item.name.length + 2) :
          item.label !== item.name ? ' · ' + item.label : ''}{item.approximate ? ' · Approximate' : ''}</small>
      </li>)}
    </ul>}
    {eligible && !listOpen && <small className="place-feedback" role="status">
      {current?.unavailable ? 'Local place search unavailable. Pick a point on the map or retry.' :
        current ? 'No local matches. Try a different address or pick on the map.' : 'Searching the local map…'}
    </small>}
    {enabled && !selected && matches?.query === query && matches.unavailable && <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => {
      setMatches(undefined)
      setOpen(true)
      retry((n) => n + 1)
      field.current?.focus()
    }}>Retry address search</button>}
  </div>
}
