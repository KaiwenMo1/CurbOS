import { useMemo, useRef, useState } from 'react'
import { PrivateEvidenceMap } from '../MapViewport'
import { SourceEvidenceDetails } from '../discovery/SourceEvidenceDetails'
import { qaStates, readBundle } from './bundle'

type Bundle = Awaited<ReturnType<typeof readBundle>>

export function Preview() {
  const [bundle, setBundle] = useState<Bundle>()
  const [selectedId, select] = useState('')
  const [status, setStatus] = useState<{ kind: 'loading' | 'error'; message: string }>()
  const revision = useRef(0)
  const picker = useRef<HTMLInputElement>(null)
  const selector = useRef<HTMLSelectElement>(null)
  const features = useMemo(() => bundle?.features.map(({ properties, ...feature }) =>
    ({ ...feature, color: qaStates[properties.qa].color })) ?? [], [bundle])
  const selected = bundle?.features.find(({ id }) => id === selectedId)

  function clear() {
    revision.current++
    setBundle(undefined)
    select('')
    setStatus(undefined)
  }

  async function load(file: File) {
    clear()
    const current = revision.current
    setStatus({ kind: 'loading', message: 'Reading source evidence…' })
    try {
      const result = await readBundle(file)
      if (revision.current !== current) return
      setBundle(result)
      setStatus(undefined)
    } catch (error) {
      if (revision.current !== current) return
      setStatus({ kind: 'error', message: error instanceof Error ? error.message : 'Could not read this bundle.' })
    }
  }

  return <main className="private-preview">
    <header className="preview-header">
      <div>
        <p className="preview-context">CurbOS / Local workspace</p>
        <h1>Private curb evidence</h1>
        <p>Review source Zones and their evidence. Legal eligibility is UNKNOWN.</p>
      </div>
      <div className="preview-load">
        <label htmlFor="private-bundle">Open a private bundle</label>
        <input id="private-bundle" type="file" accept=".json,.geojson" ref={picker} onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void load(file)
        }} />
        {(bundle || status) && <button type="button" onClick={() => { clear(); picker.current?.focus() }}>Clear</button>}
      </div>
    </header>

    {status && <p className="preview-status" role={status.kind === 'error' ? 'alert' : 'status'}>{status.message}</p>}
    {!bundle && !status && <section className="preview-empty" aria-labelledby="preview-empty">
      <h2 id="preview-empty">No evidence loaded</h2>
      <p>Choose a scoped GeoJSON bundle. The file stays in this browser tab and clears when the page reloads.</p>
    </section>}

    {bundle && <>
      <section className="preview-source" aria-label="Source summary">
        <div>
          <h2>{bundle.metadata.title}</h2>
          <p>{bundle.metadata.kind === 'SYNTHETIC_FIXTURE' ? 'Synthetic fixture' : 'Private source data'} · {features.length} source Zones</p>
        </div>
        <p><strong>Conditional CRS84 preview</strong><br />{bundle.metadata.crsEvidence}</p>
      </section>
      <div className="preview-workspace">
        <div className="preview-map">
          <PrivateEvidenceMap bounds={bundle.bounds} evidence={{ features, onSelect: select }} selectedId={selectedId} />
          <ul className="preview-legend" aria-label="Structural QA legend">
            {Object.entries(qaStates).map(([state, { label, color }]) =>
              <li key={state}><span aria-hidden="true" style={{ backgroundColor: color }} />{label}</li>)}
          </ul>
        </div>
        <section className="discovery-panel preview-details" aria-labelledby="source-zones">
          <h2 id="source-zones">Source Zones</h2>
          <label className="evidence-selector">Source segment
            <select ref={selector} value={selectedId} onChange={(event) => select(event.target.value)}>
              <option value="">Choose a source segment</option>
              {bundle.features.map(({ id, properties: p }) =>
                <option key={id} value={id}>{p.street} · {qaStates[p.qa].label} · {id.slice(0, 8)}</option>)}
            </select>
          </label>
          {!selected && <p>Pick a line on the map or choose a source segment.</p>}
          {selected && <section className="evidence-detail" aria-labelledby="segment-detail">
            <div className="evidence-detail-header">
              <h3 id="segment-detail">Source segment details</h3>
              <button type="button" onClick={() => { select(''); selector.current?.focus() }}>Close details</button>
            </div>
            <SourceEvidenceDetails id={selected.id} publisher={bundle.metadata.publisher}
              sourceAsOf={bundle.metadata.artifacts.find(({ role }) => role === 'zones')?.sourceAsOf ?? null}
              side={selected.properties.side} roadReference={selected.properties.roadReference}
              policyStatus={selected.properties.policyStatus} policyIds={selected.properties.policyIds}
              qaCodes={selected.properties.reasons}>
              <dt>Street</dt><dd>{selected.properties.street}</dd>
              <dt>Structural QA under display CRS</dt><dd>{qaStates[selected.properties.qa].label}</dd>
              <dt>Original structural QA</dt><dd>{qaStates[selected.properties.originalQA].label}</dd>
              <dt>Original QA reasons</dt><dd>{selected.properties.originalReasons.join(', ') || 'None recorded'}</dd>
              <dt>Source record index</dt><dd>{selected.properties.sourceIndex}</dd>
            </SourceEvidenceDetails>
          </section>}
        </section>
      </div>
      <footer className="preview-provenance">
        <p><strong>Source attribution</strong> {bundle.metadata.attribution}</p>
        <details>
          <summary>Artifact provenance and QA report</summary>
          <dl>
            <dt>Original QA report SHA-256</dt><dd><code>{bundle.metadata.qaReportSha256}</code></dd>
            {bundle.metadata.artifacts.map((a) => <ArtifactProvenance key={a.role} {...a} />)}
          </dl>
        </details>
      </footer>
    </>}
  </main>
}

function ArtifactProvenance({ role, reference, sourceAsOf, sha256 }: Bundle['metadata']['artifacts'][number]) {
  return <>
    <dt>{role} · {sourceAsOf}</dt>
    <dd>{reference}<br /><code>{sha256}</code></dd>
  </>
}
