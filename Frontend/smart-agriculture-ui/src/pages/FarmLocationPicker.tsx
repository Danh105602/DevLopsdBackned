import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { MapPin, Minus, Plus, Search } from 'lucide-react'
import { api, errorMessage } from '../lib/api'

type Point = { latitude: number; longitude: number }
type LocationSuggestion = Point & { displayName: string; placeId?: string }
type LocationValue = { address: string; latitude?: number; longitude?: number; placeId?: string }
const DEFAULT_POINT: Point = { latitude: 14.1665, longitude: 108.9027 }
const TILE_SIZE = 256

function toWorld({ latitude, longitude }: Point, zoom: number) {
  const scale = TILE_SIZE * 2 ** zoom
  const lat = Math.max(-85.0511, Math.min(85.0511, latitude)) * Math.PI / 180
  return { x: (longitude + 180) / 360 * scale, y: (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * scale }
}
function fromWorld(x: number, y: number, zoom: number): Point {
  const scale = TILE_SIZE * 2 ** zoom
  const latitude = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / scale))) * 180 / Math.PI
  const longitude = x / scale * 360 - 180
  return { latitude, longitude }
}

export function FarmLocationPicker({ value, latitude, longitude, placeId, onChange, required }: {
  value: string; latitude?: number; longitude?: number; placeId?: string
  onChange: (value: LocationValue) => void; required?: boolean
}) {
  const [query, setQuery] = useState(value)
  const [point, setPoint] = useState<Point>(latitude != null && longitude != null ? { latitude, longitude } : DEFAULT_POINT)
  const [center, setCenter] = useState<Point>(point)
  const [zoom, setZoom] = useState(14)
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([])
  const [busy, setBusy] = useState(false)
  const [searchError, setSearchError] = useState('')
  const mapRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ x: number; y: number; center: Point; moved: boolean; marker?: boolean } | null>(null)
  const selected = latitude != null && longitude != null
  const worldCenter = useMemo(() => toWorld(center, zoom), [center, zoom])
  const tiles = useMemo(() => {
    const range = 2
    const centerTileX = Math.floor(worldCenter.x / TILE_SIZE)
    const centerTileY = Math.floor(worldCenter.y / TILE_SIZE)
    const items: { key: string; src: string; left: number; top: number }[] = []
    for (let dy = -range; dy <= range; dy++) for (let dx = -range; dx <= range; dx++) {
      const x = centerTileX + dx, y = centerTileY + dy, max = 2 ** zoom
      if (y < 0 || y >= max) continue
      const wrappedX = (x % max + max) % max
      items.push({ key: `${zoom}/${x}/${y}`, src: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png`, left: (x + 0.5) * TILE_SIZE - worldCenter.x, top: (y + 0.5) * TILE_SIZE - worldCenter.y })
    }
    return items
  }, [worldCenter, zoom])

  useEffect(() => { setQuery(value) }, [value])
  useEffect(() => {
    if (latitude == null || longitude == null) return
    const next = { latitude, longitude }; setPoint(next); setCenter(next)
  }, [latitude, longitude])
  useEffect(() => {
    const term = query.trim()
    if (term.length < 2) { setSuggestions([]); return }
    let active = true
    const timer = window.setTimeout(async () => {
      setBusy(true); setSearchError('')
      try { const { data } = await api.get<LocationSuggestion[]>('/weather/locations', { params: { query: term } }); if (active) setSuggestions(data) }
      catch (e) { if (active) { setSuggestions([]); setSearchError(errorMessage(e)) } }
      finally { if (active) setBusy(false) }
    }, 450)
    return () => { active = false; window.clearTimeout(timer) }
  }, [query])

  async function choose(next: Point, address = query, id?: string) {
    setPoint(next); setCenter(next); setSuggestions([]); setSearchError('')
    onChange({ address, latitude: next.latitude, longitude: next.longitude, placeId: id })
    if (address.trim()) return
    try {
      const { data } = await api.get<{ address: string; placeId?: string }>('/weather/reverse', { params: next })
      setQuery(data.address); onChange({ address: data.address, ...next, placeId: data.placeId })
    } catch (e) { setSearchError(errorMessage(e)) }
  }
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('.farm-map-marker,.farm-map-zoom')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { x: event.clientX, y: event.clientY, center, moved: false }
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag) return
    if (drag.marker && mapRef.current) {
      const rect = mapRef.current.getBoundingClientRect(), origin = toWorld(center, zoom)
      setPoint(fromWorld(origin.x + event.clientX - rect.left - rect.width / 2, origin.y + event.clientY - rect.top - rect.height / 2, zoom))
      drag.moved = true
      return
    }
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
    const origin = toWorld(drag.center, zoom)
    setCenter(fromWorld(origin.x - dx, origin.y - dy, zoom))
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    dragRef.current = null
    if (drag?.marker && drag.moved) {
      const rect = mapRef.current?.getBoundingClientRect()
      if (rect) void choose(fromWorld(worldCenter.x + event.clientX - rect.left - rect.width / 2, worldCenter.y + event.clientY - rect.top - rect.height / 2, zoom), '')
      return
    }
    if (!drag || drag.moved || !mapRef.current) return
    const rect = mapRef.current.getBoundingClientRect()
    const origin = toWorld(center, zoom)
    void choose(fromWorld(origin.x + event.clientX - rect.left - rect.width / 2, origin.y + event.clientY - rect.top - rect.height / 2, zoom), '')
  }
  const marker = toWorld(point, zoom)
  const markerLeft = marker.x - worldCenter.x, markerTop = marker.y - worldCenter.y

  return <div className="farm-location-picker">
    <input required={required} minLength={2} maxLength={200} autoComplete="off" value={query} placeholder="Nhập địa chỉ, xã/phường, tỉnh/thành phố..." onChange={event => { const address = event.target.value; setQuery(address); onChange({ address }); setSuggestions([]) }} aria-autocomplete="list" aria-expanded={suggestions.length > 0} />
    <small>{busy ? 'Đang tìm địa điểm...' : 'Chọn gợi ý hoặc nhấp/kéo ghim trên bản đồ để xác định đúng khu đất.'}</small>
    {searchError && <span className="farm-location-error">{searchError}</span>}
    {suggestions.length > 0 && <div className="farm-location-suggestions" role="listbox">{suggestions.map((item, index) => <button type="button" role="option" aria-selected="false" key={`${item.displayName}-${index}`} onClick={() => { setQuery(item.displayName); void choose(item, item.displayName, item.placeId) }}><Search size={14} /><span>{item.displayName}</span></button>)}</div>}
    <div className="farm-map-wrap">
      <div ref={mapRef} className="farm-map" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { dragRef.current = null }}>
        {tiles.map(tile => <img key={tile.key} draggable={false} className="farm-map-tile" src={tile.src} alt="" style={{ left: `calc(50% + ${tile.left}px)`, top: `calc(50% + ${tile.top}px)` }} />)}
        <button type="button" aria-label="Kéo ghim đến vị trí nông trại" className="farm-map-marker" style={{ left: `calc(50% + ${markerLeft}px)`, top: `calc(50% + ${markerTop}px)` }} onPointerDown={event => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); dragRef.current = { x: event.clientX, y: event.clientY, center, moved: false, marker: true } }}><MapPin size={30} fill="currentColor" /></button>
        <div className="farm-map-zoom"><button type="button" aria-label="Phóng to" onClick={() => setZoom(z => Math.min(18, z + 1))}><Plus size={16} /></button><button type="button" aria-label="Thu nhỏ" onClick={() => setZoom(z => Math.max(5, z - 1))}><Minus size={16} /></button></div>
        <span className="farm-map-attribution">© OpenStreetMap contributors</span>
      </div>
      <div className="farm-map-coordinates"><span>{selected ? 'Tọa độ đã xác định' : 'Chưa chọn vị trí trên bản đồ'}</span><b>Vĩ độ: {latitude?.toFixed(6) ?? '—'}</b><b>Kinh độ: {longitude?.toFixed(6) ?? '—'}</b>{placeId && <small>Mã địa điểm: {placeId}</small>}</div>
    </div>
  </div>
}
