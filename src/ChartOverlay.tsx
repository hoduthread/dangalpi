import { acrossProgress, chartDirection } from './chart'
import { pathRange } from './chartPath'
import { gridMap, type gridPin } from './chartGeometry'
import { line, type Region, type Point } from './model'

// Only the guide is projected. The bitmap, notes and ink keep their original page coordinates.
export function ChartOverlay({
  r,
  width,
  height,
  editing,
}: {
  r: Region & { chartCorners: Point[] }
  width: number
  height: number
  editing: boolean
}) {
  const map = gridMap(r.chartCorners, r.chartEdges, r.chartCurves)
  const step = Math.ceil(r.rows / 80)
  const row = line(r),
    start = row / r.rows,
    end = (row + 1) / r.rows
  const dir = chartDirection(r)
  const rtl = dir === 'rtl'
  const range = pathRange(r, rtl)
  const [x, y] = map.at(rtl ? (range?.right ?? 1) : (range?.left ?? 0), (start + end) / 2)
  const pos = acrossProgress(r)
  const [a, b] = map.at(0.5, start),
    [c, d] = map.at(0.5, end)
  const pitch = Math.hypot((c - a) * width, (d - b) * height)
  const angle = (-(r.chartTurn ?? 0) * Math.PI) / 2
  function arrow(dx: number, dy: number) {
    dx *= rtl ? 1 : -1
    return [
      x + (dx * Math.cos(angle) - dy * Math.sin(angle)) / width,
      y + (dy * Math.cos(angle) + dx * Math.sin(angle)) / height,
    ]
  }
  return (
    <svg className="chartOverlay" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      {editing && <polygon className="chartOutline" points={map.area(0, 1).join(' ')} />}
      {editing && (r.chartCurves || r.chartEdges) && (
        <g fill="none" stroke="#087d70" strokeOpacity="0.65" strokeDasharray="3 3">
          {Array.from({ length: Math.floor((r.rows - 1) / step) }, (_, i) => (
            <polyline key={i} points={map.rule(((i + 1) * step) / r.rows).join(' ')} />
          ))}
        </g>
      )}
      {r.path && !range ? (
        (r.path.runs[row]?.length ? r.path.runs[row] : [{ left: 0, right: 1 }]).map((s, i) => (
          <polygon
            key={i}
            className="pathCandidate"
            points={map.area(start, end, s.left, s.right).join(' ')}
          />
        ))
      ) : (
        <>
          <polygon
            className="chartStripe"
            style={{ strokeWidth: Math.min(1.75, pitch * 0.2), fill: pitch < 5 ? '#ff844583' : undefined }}
            data-testid="active-row"
            data-direction={dir ?? undefined}
            points={map.area(start, end, range?.left, range?.right).join(' ')}
          />
          <polygon fill="#d95a30" points={[arrow(3, 0), arrow(10, -6), arrow(10, 6)].join(' ')} />
        </>
      )}
      {pos && (
        <g className="acrossBand">
          <polygon
            className="gridMotif"
            style={{ strokeWidth: Math.min(2, pitch * 0.22) }}
            points={map
              .area(
                start,
                end,
                pos.finished ? (r.across?.span?.[0] ?? 0) : pos.left,
                pos.finished ? (r.across?.span?.[1] ?? 1) : pos.left + pos.width,
              )
              .join(' ')}
          />
          {!pos.finished && (
            <polygon
              className="gridCell"
              style={{
                strokeWidth: Math.min(
                  1,
                  pitch * 0.2,
                  ((r.chartTurn ?? 0) % 2 ? height : width) * pos.cell * 0.2,
                ),
              }}
              points={map.area(start, end, pos.x, pos.x + pos.cell).join(' ')}
            />
          )}
        </g>
      )}
    </svg>
  )
}

export function ChartPin({
  pin,
  stitch,
  width,
  height,
}: {
  pin: NonNullable<ReturnType<typeof gridPin>>
  stitch: boolean
  width: number
  height: number
}) {
  const [x, y] = pin.dot
  return (
    <svg className="chartOverlay" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      <polygon className="gridBookmark" points={pin.row.join(' ')} />
      {stitch && <polyline className="gridColumn" points={pin.column.join(' ')} />}
      <ellipse
        cx={x}
        cy={y}
        rx={5 / width}
        ry={5 / height}
        fill={stitch ? '#2869a4' : '#157f77'}
        stroke="white"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function ChartOutline({ points }: { points: Point[] }) {
  return (
    <svg className="chartOverlay" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      <polygon className="chartOutline" points={points.join(' ')} />
    </svg>
  )
}
