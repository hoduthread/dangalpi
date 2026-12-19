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
  const map = gridMap(r.chartCorners)
  const row = line(r),
    start = row / r.rows,
    end = (row + 1) / r.rows
  const dir = chartDirection(r)
  const rtl = dir === 'rtl'
  const range = pathRange(r, rtl)
  const [x, y] = map.at(rtl ? (range?.right ?? 1) : (range?.left ?? 0), (start + end) / 2)
  const pos = acrossProgress(r)
  const dx = (rtl ? 1 : -1) / width,
    dy = 6 / height
  return (
    <svg className="chartOverlay" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
      {editing && <polygon className="chartOutline" points={r.chartCorners.join(' ')} />}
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
            data-testid="active-row"
            data-direction={dir ?? undefined}
            points={map.area(start, end, range?.left, range?.right).join(' ')}
          />
          <polygon
            fill="#d95a30"
            points={[
              [x + dx * 3, y],
              [x + dx * 10, y - dy],
              [x + dx * 10, y + dy],
            ].join(' ')}
          />
        </>
      )}
      {pos && (
        <g className="acrossBand">
          <polygon
            className="gridMotif"
            points={map
              .area(start, end, pos.finished ? 0 : pos.left, pos.finished ? 1 : pos.left + pos.width)
              .join(' ')}
          />
          {!pos.finished && (
            <polygon
              className="gridCell"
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
