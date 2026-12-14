import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { RotateCcw, SlidersHorizontal, ChartNoAxesColumn, Globe, MapPin } from 'lucide-react'
import scenarios from '../entyre/scenarios.json'
import { startEngine, useEngineStatus } from './engine'
import type {
  Project,
  ProjectEvaluation,
  ProjectStability,
  ProjectRobustness,
  MethodResult,
  ProjectMethod,
} from './api/types'
import { useApiPost } from './hooks'
import './entyre.css'
import { ResearchCharts } from './ResearchCharts'

const profiles = { Equal: 'Equal', Hier: 'Hierarchy', Econ: 'Economic', Enviro: 'Environmental', Tech: 'Technological' }
const methods: ProjectMethod[] = [
  { method: 'weighted_sum' },
  { method: 'topsis', basis: 'values', ideal: 'data' },
  { method: 'compromise_programming', p: 2, ideal: 'data' },
]
type Scenario = { project: Project; ranking: MethodResult['alternatives'] }
const datasets: Record<string, Scenario> = scenarios as unknown as Record<string, Scenario>
const percent = (value: number) => (value * 100).toFixed(2) + '%'

export function Research() {
  const [region, setRegion] = useState('G')
  const [profile, setProfile] = useState('Equal')
  const id = profile + '_' + region
  return (
    <main>
      <header>
        <div>
          <small>ENTYRE / MCDA</small>
          <h1>Pathway analysis</h1>
        </div>
        <div className="regions">
          {['G', 'L'].map((code) => (
            <button key={code} aria-pressed={region === code} onClick={() => setRegion(code)}>
              {code === 'G' ? <Globe /> : <MapPin />}
              {code === 'G' ? 'Global' : 'Local'}
            </button>
          ))}
        </div>
      </header>
      <nav aria-label="Weight scenario">
        {Object.entries(profiles).map(([key, label]) => (
          <button key={key} aria-pressed={profile === key} onClick={() => setProfile(key)}>
            {label}
          </button>
        ))}
      </nav>
      <Dashboard key={id} id={id} scenario={datasets[id]} />
    </main>
  )
}

function Dashboard({ scenario, id }: { scenario: Scenario; id: string }) {
  const base = scenario.project
  const initial = base.weighting.within._root.weights
  const [weights, setWeights] = useState(initial)
  const [method, setMethod] = useState(0)
  const [view, setView] = useState('Ranking')
  const { phase } = useEngineStatus()
  const total = Object.values(weights).reduce((a, b) => a + b, 0)
  const project: Project = {
    ...base,
    meta: { ...base.meta, name: 'ENTYRE V7 ' + id },
    weighting: { ...base.weighting, within: { _root: { ...base.weighting.within._root, weights } } },
    analysis: { ...base.analysis, methods: method ? [methods[0], methods[method]] : [methods[0]] },
  }
  const baseline = weights === initial && method === 0
  const evaluation = useApiPost<ProjectEvaluation>('/projects/evaluate', baseline || !total ? null : project, 150)
  const stability = useApiPost<ProjectStability>(
    '/projects/stability',
    view === 'Sensitivity' && total ? { project, scope: 'top1' } : null,
  )
  const robustness = useApiPost<ProjectRobustness>(
    '/projects/robustness',
    view === 'Robustness' && total ? project : null,
  )
  const result = evaluation.data?.results.at(-1)
  const ranking = baseline ? scenario.ranking : result?.alternatives.slice().sort((a, b) => a.rank - b.rank)
  const scoreMax = Math.max(...(ranking ?? []).map((a) => a.score), Number.EPSILON)
  const busy = evaluation.loading || stability.loading || robustness.loading
  const error = evaluation.error || stability.error || robustness.error
  return (
    <>
      <div className="grid">
        <aside>
          <div className="row">
            <h2>
              <SlidersHorizontal />
              Weights
            </h2>
            <button onClick={() => setWeights(initial)}>
              <RotateCcw />
              Reset
            </button>
          </div>
          <p>Relative weights · shares sum to 100%</p>
          <div className="scroll">
            {base.criteria.map((c) => (
              <label key={c.id}>
                {c.name}
                <strong>{total ? percent(weights[c.id] / total) : '—'}</strong>
                <input
                  aria-label={c.name}
                  type="range"
                  min="0"
                  max="1"
                  step="0.0001"
                  value={weights[c.id]}
                  onChange={(event) => setWeights({ ...weights, [c.id]: event.target.valueAsNumber })}
                />
              </label>
            ))}
          </div>
        </aside>
        <section>
          <div className="row">
            <h2>
              <ChartNoAxesColumn />
              {view === 'Ranking' ? 'Pathway ranking' : view}
            </h2>
            <select
              hidden={view !== 'Ranking'}
              aria-label="Ranking method"
              value={method}
              onChange={(e) => setMethod(Number(e.target.value))}
            >
              <option value="0">Weighted sum</option>
              <option value="1">TOPSIS</option>
              <option value="2">Compromise (p = 2)</option>
            </select>
          </div>
          <p>
            7 pathways · 34 criteria ·{' '}
            {view !== 'Ranking'
              ? 'Weighted sum'
              : method === 2
                ? 'Lower distance is better'
                : method === 1
                  ? 'Higher closeness is better'
                  : 'Score out of 100 · bars relative to highest score'}
          </p>
          <div className="tabs">
            {['Ranking', 'Sensitivity', 'Robustness', 'Scenario Comparison', 'Data'].map((name) => (
              <button key={name} aria-pressed={view === name} onClick={() => setView(name)}>
                {name}
              </button>
            ))}
          </div>
          {view === 'Data' ? (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>V7 scores</th>
                    {base.alternatives.map((a) => (
                      <th key={a.id}>{a.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {base.criteria.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      {base.alternatives.map((a) => (
                        <td key={a.id}>{Number(Number(base.data[c.id][a.id]).toPrecision(6))}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !total ? (
            <p role="alert">Set at least one positive weight.</p>
          ) : error ? (
            <p role="alert">Calculation failed. Reset weights or reload.</p>
          ) : busy ? (
            <p role="status">Calculating…</p>
          ) : (
            <>
              {view === 'Ranking' &&
                ranking?.map((a) => (
                  <div className="bar" key={a.id}>
                    <b>{a.rank}</b>
                    <span>{a.name}</span>
                    <div>
                      <i style={{ width: percent(a.score / scoreMax) }} />
                    </div>
                    <strong>{method ? a.score.toFixed(4) : Number((100 * a.score).toPrecision(6))}</strong>
                  </div>
                ))}
              <ResearchCharts
                project={project}
                other={datasets[id.slice(0, -1) + (id.endsWith('G') ? 'L' : 'G')].project}
                view={view}
                stability={stability.data}
                robustness={robustness.data}
              />
              {view === 'Sensitivity' && (
                <div className="scroll">
                  <p>Weight ranges preserving first place · weighted sum</p>
                  <table>
                    <thead>
                      <tr>
                        <th>Criterion</th>
                        <th>Lower</th>
                        <th>Current</th>
                        <th>Upper</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stability.data?.intervals.map((i) => (
                        <tr key={i.criterion_id}>
                          <td>{i.criterion}</td>
                          <td>{percent(i.lower_share)}</td>
                          <td>{percent(weights[i.criterion_id] / total)}</td>
                          <td>{percent(i.upper_share)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {view === 'Robustness' && (
                <>
                  <p>Chance of ranking first · weighted sum · {robustness.data?.settings.samples} simulations</p>
                  {robustness.data?.alternatives.map((a) => (
                    <div key={a.id} className="bar">
                      <span>{a.name}</span>
                      <div>
                        <i style={{ width: percent(a.p_best) }} />
                      </div>
                      <strong>{percent(a.p_best)}</strong>
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </section>
      </div>
      <footer>
        <div>
          MCDA ELT V7 · {id} · Engine {base.app_version}
          <p>
            {phase === 'failed'
              ? 'Engine unavailable. Reload to retry.'
              : phase !== 'ready'
                ? 'Loading interactive analysis…'
                : 'Switching dataset or scenario restores its original weights.'}
          </p>
        </div>
      </footer>
      <details>
        <summary>Methodology</summary>
        <p>
          Original V7 scores use a fixed 0–100 benefit scale. Weighted sum uses each criterion’s share of total weight.
          TOPSIS and compromise programming use observed ideals. Sensitivity varies one weight at a time. Robustness
          samples around the current weights with log-normal noise (σ = 0.2) and seed 1.
        </p>
      </details>
    </>
  )
}
startEngine()
createRoot(document.getElementById('root')!).render(<Research />)
