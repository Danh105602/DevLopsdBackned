import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Crosshair, Map as MapIcon, Minus, Plus, Trash2, Undo2 } from 'lucide-react'
import { useLanguage } from '../context/LanguageContext'

type Point = { latitude: number; longitude: number }

const DEFAULT_CENTER: Point = { latitude: 11.9404, longitude: 108.4583 }
const TILE_SIZE = 256
const EARTH_RADIUS_M = 6378137

function toWorld({ latitude, longitude }: Point, zoom: number) {
  const scale = TILE_SIZE * 2 ** zoom
  const lat = (Math.max(-85.0511, Math.min(85.0511, latitude)) * Math.PI) / 180
  return {
    x: ((longitude + 180) / 360) * scale,
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * scale,
  }
}

function fromWorld(x: number, y: number, zoom: number): Point {
  const scale = TILE_SIZE * 2 ** zoom
  const latitude = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / scale))) * 180) / Math.PI
  const longitude = (x / scale) * 360 - 180
  return { latitude, longitude }
}

/** Spherical geodesic polygon area in hectares (1 ha = 10,000 m²). */
export function computePolygonAreaHectares(points: Point[]): number {
  if (points.length < 3) return 0
  const toRad = (deg: number) => (deg * Math.PI) / 180
  let total = 0
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i]
    const p2 = points[(i + 1) % points.length]
    total += toRad(p2.longitude - p1.longitude) * (2 + Math.sin(toRad(p1.latitude)) + Math.sin(toRad(p2.latitude)))
  }
  const areaSqMeters = Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2)
  return Math.round((areaSqMeters / 10000) * 100) / 100
}

function parseGeoJson(raw?: string | null): Point[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    const ring: unknown = parsed?.type === 'Polygon'
      ? parsed.coordinates?.[0]
      : parsed?.geometry?.type === 'Polygon'
        ? parsed.geometry.coordinates?.[0]
        : null
    if (!Array.isArray(ring)) return []
    const pts = ring
      .filter(pair => Array.isArray(pair) && pair.length >= 2 && Number.isFinite(Number(pair[0])) && Number.isFinite(Number(pair[1])))
      .map(pair => ({ longitude: Number(pair[0]), latitude: Number(pair[1]) }))
    // Remove closing duplicate vertex
    if (pts.length > 1) {
      const first = pts[0]
      const last = pts[pts.length - 1]
      if (Math.abs(first.latitude - last.latitude) < 1e-7 && Math.abs(first.longitude - last.longitude) < 1e-7) {
        pts.pop()
      }
    }
    return pts
  } catch {
    return []
  }
}

function toGeoJson(points: Point[]): string | null {
  if (points.length < 3) return null
  const ring = [...points, points[0]].map(p => [Number(p.longitude.toFixed(6)), Number(p.latitude.toFixed(6))])
  return JSON.stringify({ type: 'Polygon', coordinates: [ring] })
}

export function FieldPolygonPicker({
  value,
  farmCenter,
  onChange,
}: {
  value?: string | null
  farmCenter?: Point | null
  onChange: (next: { boundaryGeoJson: string | null; areaHectares?: number }) => void
}) {
  const { tr } = useLanguage()
  const initialPoints = useMemo(() => parseGeoJson(value), [value])
  const [points, setPoints] = useState<Point[]>(initialPoints)
  const [center, setCenter] = useState<Point>(() => initialPoints[0] ?? farmCenter ?? DEFAULT_CENTER)
  const [zoom, setZoom] = useState<number>(16)
  const [viewport, setViewport] = useState({ width: 520, height: 270 })

  const mapRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ x: number; y: number; center: Point; moved: boolean } | null>(null)

  useEffect(() => {
    const parsed = parseGeoJson(value)
    setPoints(parsed)
    if (parsed.length > 0) {
      setCenter(parsed[0])
    } else if (farmCenter) {
      setCenter(farmCenter)
    }
  }, [value, farmCenter?.latitude, farmCenter?.longitude])

  useEffect(() => {
    const el = mapRef.current
    if (!el) return
    const updateSize = () => setViewport({ width: el.clientWidth || 520, height: el.clientHeight || 270 })
    updateSize()
    const ro = new ResizeObserver(updateSize)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const worldCenter = useMemo(() => toWorld(center, zoom), [center, zoom])

  const tiles = useMemo(() => {
    const range = 2
    const cx = Math.floor(worldCenter.x / TILE_SIZE)
    const cy = Math.floor(worldCenter.y / TILE_SIZE)
    const max = 2 ** zoom
    const items: { key: string; src: string; left: number; top: number }[] = []
    for (let dy = -range; dy <= range; dy++) {
      for (let dx = -range; dx <= range; dx++) {
        const x = cx + dx
        const y = cy + dy
        if (y < 0 || y >= max) continue
        const wrappedX = ((x % max) + max) % max
        items.push({
          key: `${zoom}/${x}/${y}`,
          src: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png`,
          left: (x + 0.5) * TILE_SIZE - worldCenter.x,
          top: (y + 0.5) * TILE_SIZE - worldCenter.y,
        })
      }
    }
    return items
  }, [worldCenter, zoom])

  const projected = useMemo(() => {
    return points.map(pt => {
      const w = toWorld(pt, zoom)
      return {
        x: viewport.width / 2 + (w.x - worldCenter.x),
        y: viewport.height / 2 + (w.y - worldCenter.y),
      }
    })
  }, [points, zoom, worldCenter, viewport])

  const areaHa = useMemo(() => computePolygonAreaHectares(points), [points])

  function commit(nextPoints: Point[]) {
    setPoints(nextPoints)
    const geoJson = toGeoJson(nextPoints)
    const area = computePolygonAreaHectares(nextPoints)
    onChange({
      boundaryGeoJson: geoJson,
      areaHectares: nextPoints.length >= 3 && area > 0 ? area : undefined,
    })
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x: e.clientX, y: e.clientY, center, moved: false }
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) drag.moved = true
    if (!drag.moved) return
    const origin = toWorld(drag.center, zoom)
    setCenter(fromWorld(origin.x - dx, origin.y - dy, zoom))
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || drag.moved || !mapRef.current) return
    const rect = mapRef.current.getBoundingClientRect()
    const offsetX = e.clientX - rect.left - rect.width / 2
    const offsetY = e.clientY - rect.top - rect.height / 2
    const worldClick = { x: worldCenter.x + offsetX, y: worldCenter.y + offsetY }
    const nextPoint = fromWorld(worldClick.x, worldClick.y, zoom)
    commit([...points, nextPoint])
  }

  const svgPoints = projected.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')

  return (
    <div className="polygon-picker">
      <div className="polygon-toolbar">
        <span className="polygon-hint">
          <MapIcon size={14} />
          {tr(
            'Chấm các góc thửa ruộng trên bản đồ (kéo để di chuyển). Từ 3 điểm trở lên sẽ tự tính diện tích (ha).',
            'Click corners on the map to outline the field (drag to pan). 3+ points auto-calculate area (ha).',
          )}
        </span>
        <div className="polygon-actions">
          <button
            type="button"
            className="polygon-btn"
            title={tr('Về tâm nông trại', 'Center on farm')}
            onClick={() => setCenter(farmCenter ?? DEFAULT_CENTER)}
          >
            <Crosshair size={14} />
          </button>
          <button
            type="button"
            className="polygon-btn"
            title={tr('Hoàn tác điểm cuối', 'Undo last vertex')}
            disabled={points.length === 0}
            onClick={() => commit(points.slice(0, -1))}
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            className="polygon-btn danger"
            title={tr('Xóa ranh giới', 'Clear polygon')}
            disabled={points.length === 0}
            onClick={() => commit([])}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div
        ref={mapRef}
        className="polygon-map"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <div className="polygon-tiles" aria-hidden="true">
          {tiles.map(tile => (
            <img
              key={tile.key}
              src={tile.src}
              alt=""
              draggable={false}
              style={{
                transform: `translate(${tile.left - TILE_SIZE / 2}px, ${tile.top - TILE_SIZE / 2}px)`,
              }}
            />
          ))}
        </div>

        <svg className="polygon-svg" width={viewport.width} height={viewport.height} viewBox={`0 0 ${viewport.width} ${viewport.height}`}>
          {projected.length >= 3 && (
            <polygon
              points={svgPoints}
              fill="rgba(53, 138, 76, 0.28)"
              stroke="#246e3b"
              strokeWidth={2.5}
              strokeLinejoin="round"
            />
          )}
          {projected.length === 2 && (
            <polyline points={svgPoints} fill="none" stroke="#246e3b" strokeWidth={2.5} strokeDasharray="6 4" />
          )}
          {projected.map((p, idx) => (
            <g key={idx}>
              <circle cx={p.x} cy={p.y} r={6} fill="#ffffff" stroke="#246e3b" strokeWidth={2.5} />
              <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#183823">
                {idx + 1}
              </text>
            </g>
          ))}
        </svg>

        <div className="polygon-zoom" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
          <button type="button" onClick={() => setZoom(z => Math.min(18, z + 1))} aria-label="Zoom in">
            <Plus size={14} />
          </button>
          <button type="button" onClick={() => setZoom(z => Math.max(10, z - 1))} aria-label="Zoom out">
            <Minus size={14} />
          </button>
        </div>
      </div>

      <div className="polygon-footer">
        <span>
          {tr('Số đỉnh đã chấm', 'Vertices')}: <strong>{points.length}</strong>
        </span>
        <span>
          {points.length >= 3
            ? `${tr('Diện tích ước tính từ ranh giới', 'Calculated area')}: ${areaHa.toLocaleString('vi-VN')} ha`
            : tr('Cần ít nhất 3 điểm để khép kín ranh giới thửa ruộng', 'Add at least 3 points to close the field boundary')}
        </span>
      </div>
    </div>
  )
}
