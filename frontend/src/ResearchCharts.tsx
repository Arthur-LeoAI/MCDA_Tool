import { useState } from 'react'
import { RadarChart } from 'echarts/charts'
import { RadarComponent } from 'echarts/components'
import { use as registerCharts, type EChartsCoreOption } from 'echarts/core'
import { EChart } from './components/EChart'
import { intervalRows, stabilityChart } from './lib/charts'
import type { Project, ProjectRobustness, ProjectStability } from './api/types'

registerCharts([RadarChart, RadarComponent])
const colors = ['#146e76', '#4055a1', '#c06b21', '#8853ae', '#b74463', '#648636', '#367fc2']
const groups = ['Technological', 'Economic', 'Environmental']
const groupIndex = (index: number) => (index < 5 ? 0 : index < 13 ? 1 : 2)
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const round = (value: number) => Number(value.toPrecision(6))

function Plot({ title, option, height = 340 }: { title: string; option: EChartsCoreOption; height?: number }) {
  return (
    <article>
      <h3>{title}</h3>
      <div className="plot">
        <EChart
          height={height}
          option={{
            animation: false,
            color: colors,
            tooltip: { trigger: 'axis', confine: true },
            legend: { type: 'scroll', top: 0 },
            grid: { left: 10, right: 18, top: 50, bottom: 15, containLabel: true },
            ...option,
          }}
        />
      </div>
    </article>
  )
}

export function ResearchCharts({
  project,
  other,
  view,
  stability,
  robustness,
}: {
  project: Project
  other: Project
  view: string
  stability: ProjectStability | null
  robustness: ProjectRobustness | null
}) {
  const [selected, setSelected] = useState(0)
  const { criteria, alternatives } = project
  const names = alternatives.map((a) => a.name)
  const weights = criteria.map((c) => project.weighting.within._root.weights[c.id])
  const total = sum(weights)
  const values = alternatives.map((a) => criteria.map((c) => Number(project.data[c.id][a.id])))
  const scores = values.map((row) => sum(row.map((v, i) => v * weights[i])) / total)
  const pathways = {
    type: 'category',
    data: names,
    inverse: true,
    axisLabel: { interval: 0, width: 130, overflow: 'truncate' },
  }
  if (view === 'Ranking') {
    const contributions = groups.map((_, g) =>
      values.map((row) => round(sum(row.map((v, i) => (groupIndex(i) === g ? v * weights[i] : 0))) / total)),
    )
    return (
      <>
        <Plot
          title="Weighted sum · contribution by group"
          option={{
            xAxis: { type: 'value' },
            yAxis: pathways,
            series: groups.map((name, g) => ({ name, type: 'bar', stack: 'total', data: contributions[g] })),
          }}
        />
        <Plot
          title="Group performance · unweighted mean of V7 scores"
          height={400}
          option={{
            tooltip: { trigger: 'item', confine: true },
            radar: { indicator: groups.map((name) => ({ name, max: 100 })), radius: '55%', center: ['50%', '53%'] },
            series: [
              {
                type: 'radar',
                data: values.map((row, j) => ({
                  name: names[j],
                  value: groups.map((_, g) => {
                    const subset = row.filter((_, i) => groupIndex(i) === g)
                    return round(sum(subset) / subset.length)
                  }),
                })),
              },
            ],
          }}
        />
      </>
    )
  }
  if (view === 'Scenario Comparison') {
    const paired = alternatives.map((a) =>
      round(sum(criteria.map((c, i) => Number(other.data[c.id][a.id]) * weights[i])) / total),
    )
    const global = project.meta.name?.endsWith('_G')
    return (
      <>
        <p>
          Weighted sums using the same current weights in both datasets. Interpret scores within each dataset’s
          reference scale.
        </p>
        <Plot
          title="Global and Local · score out of 100"
          height={440}
          option={{
            xAxis: { type: 'value', max: 100 },
            yAxis: pathways,
            series: ['Global', 'Local'].map((name, i) => ({
              name,
              type: 'bar',
              data: (global === (i === 0) ? scores : paired).map(round),
            })),
          }}
        />
      </>
    )
  }
  if (view === 'Sensitivity' && stability) {
    const [first, second] = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a])
    // Holding the other weights in proportion makes each score affine in the chosen share.
    function remainder(row: number[], index: number) {
      const others = weights.map((w, i) => (i === index ? 0 : w))
      const rest = sum(others)
      return rest ? sum(row.map((v, i) => v * others[i])) / rest : (sum(row) - row[index]) / (row.length - 1)
    }
    const impacts = criteria
      .map((criterion, i) => {
        const slope = values[first][i] - values[second][i] - remainder(values[first], i) + remainder(values[second], i)
        const share = weights[i] / total
        const low = -Math.min(share, 0.1) * slope
        const high = Math.min(1 - share, 0.1) * slope
        return { name: criterion.name, low, high, span: Math.abs(high - low) }
      })
      .sort((a, b) => b.span - a.span)
      .slice(0, 10)
    const intervals = intervalRows(stability.intervals, true)
    return (
      <>
        <h3>Score sensitivity · weighted sum</h3>
        <select
          aria-label="Sensitivity criterion"
          value={selected}
          onChange={(event) => setSelected(Number(event.target.value))}
        >
          {criteria.map((c, i) => (
            <option key={c.id} value={i}>
              {c.name}
            </option>
          ))}
        </select>
        <p>
          Other weights retain their proportions, or split equally when all are zero. Current share{' '}
          {round((weights[selected] / total) * 100)}%.
        </p>
        <Plot
          title="Score vs criterion share"
          option={{
            xAxis: { type: 'value', min: 0, max: 100, axisLabel: { formatter: '{value}%' } },
            yAxis: { type: 'value' },
            series: values.map((row, j) => {
              const start = remainder(row, selected)
              return {
                type: 'line',
                name: names[j],
                showSymbol: false,
                data: Array.from({ length: 101 }, (_, x) => [x, round(start + ((row[selected] - start) * x) / 100)]),
              }
            }),
          }}
        />
        <Plot
          title="Tornado · change in the lead (points)"
          height={410}
          option={{
            xAxis: { type: 'value' },
            yAxis: { ...pathways, data: impacts.map((r) => r.name) },
            series: (['low', 'high'] as const).map((key, i) => ({
              name: i ? '+10 pp' : '−10 pp',
              type: 'bar',
              barGap: '-100%',
              data: impacts.map((r) => round(r[key])),
            })),
          }}
        />
        <p>
          {names[first]} minus {names[second]}. Top ten by gap variation when one share moves ±10 percentage points,
          clipped to 0–100%.
        </p>
        <Plot
          title="First-place stability · dots mark current shares"
          height={intervals.length * 27 + 35}
          option={stabilityChart(intervals, { current: 'Current', unbounded: 'Unbounded' })}
        />
      </>
    )
  }
  if (view === 'Robustness' && robustness) {
    const rows = robustness.alternatives
    const ranks = names.map((_, i) => 'Rank ' + (i + 1))
    const axis = { ...pathways, data: rows.map((a) => a.name) }
    return (
      <>
        <Plot
          title="Rank probability (%)"
          option={{
            legend: { show: false },
            tooltip: {
              trigger: 'item',
              confine: true,
              formatter: ({ value: [x, y, v] }: { value: number[] }) =>
                axis.data[y] + ' · ' + ranks[x] + ' · ' + v + '%',
            },
            visualMap: { show: false, min: 0, max: 100, inRange: { color: ['#eef5fa', '#73c6bc', '#173c73'] } },
            xAxis: { type: 'category', data: ranks, splitArea: { show: true } },
            yAxis: { ...axis, splitArea: { show: true } },
            series: [
              {
                type: 'heatmap',
                label: { show: true, fontSize: 10, formatter: ({ value }: { value: number[] }) => String(value[2]) },
                data: rows.flatMap((a, y) => a.rank_probabilities.map((v, x) => [x, y, Number((v * 100).toFixed(2))])),
              },
            ],
          }}
        />
        <Plot
          title="Rank distribution (%)"
          option={{
            xAxis: { type: 'value', max: 100 },
            yAxis: axis,
            series: ranks.map((name, i) => ({
              type: 'bar',
              stack: 'probability',
              name,
              data: rows.map((a) => round(a.rank_probabilities[i] * 100)),
            })),
          }}
        />
      </>
    )
  }
  return null
}
