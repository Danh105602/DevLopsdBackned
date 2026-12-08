import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { CheckCircle2, ChevronDown, ChevronUp, Crosshair, ExternalLink, Loader2, LocateFixed, MapPin, Minus, Plus, Search, X } from 'lucide-react'
import { api, errorMessage } from '../lib/api'
import { useLanguage } from '../context/LanguageContext'

type Point = { latitude: number; longitude: number }
type LocationSuggestion = Point & { displayName: string; placeId?: string }
type LocationValue = { address: string; latitude?: number; longitude?: number; placeId?: string }

const DEFAULT_POINT: Point = { latitude: 16.0544, longitude: 108.2022 }
const TILE_SIZE = 256

const QUICK_REGIONS: { label: string; displayName: string; latitude: number; longitude: number }[] = [
  { label: 'Đà Lạt', displayName: 'Đà Lạt, Lâm Đồng, Việt Nam', latitude: 11.9404, longitude: 108.4583 },
  { label: 'Đà Nẵng', displayName: 'Đà Nẵng, Việt Nam', latitude: 16.0544, longitude: 108.2022 },
  { label: 'Đắk Lắk', displayName: 'Buôn Ma Thuột, Đắk Lắk, Việt Nam', latitude: 12.6667, longitude: 108.05 },
  { label: 'Cần Thơ', displayName: 'Cần Thơ, Việt Nam', latitude: 10.0452, longitude: 105.7469 },
  { label: 'Đồng Nai', displayName: 'Biên Hòa, Đồng Nai, Việt Nam', latitude: 10.9574, longitude: 106.8427 },
  { label: 'Hà Nội', displayName: 'Hà Nội, Việt Nam', latitude: 21.0285, longitude: 105.8542 },
  { label: 'TP.HCM', displayName: 'Thành phố Hồ Chí Minh, Việt Nam', latitude: 10.8231, longitude: 106.6297 },
  { label: 'Bình Định', displayName: 'Quy Nhơn, Bình Định, Việt Nam', latitude: 13.7829, longitude: 109.2196 },
]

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

function splitPlaceName(displayName: string) {
  const idx = displayName.indexOf(',')
  if (idx === -1) return { primary: displayName, secondary: '' }
  return {
    primary: displayName.slice(0, idx).trim(),
    secondary: displayName.slice(idx + 1).trim(),
  }
}

export function FarmLocationPicker({
  value,
  latitude,
  longitude,
  placeId,
  onChange,
  required,
}: {
  value: string
  latitude?: number
  longitude?: number
  placeId?: string
  onChange: (value: LocationValue) => void
  required?: boolean
}) {
  const { t, tr } = useLanguage()
  const [query, setQuery] = useState(value)
  const [point, setPoint] = useState<Point>(latitude != null && longitude != null ? { latitude, longitude } : DEFAULT_POINT)
  const [center, setCenter] = useState<Point>(point)
  const [zoom, setZoom] = useState(latitude != null && longitude != null ? 15 : 12)
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([])
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [hasSearched, setHasSearched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [locating, setLocating] = useState(false)
  const [reversing, setReversing] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [showMap, setShowMap] = useState(true)

  const searchBoxRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  const skipNextSearchRef = useRef(Boolean(value))
  const dragRef = useRef<{ x: number; y: number; center: Point; moved: boolean; marker?: boolean } | null>(null)

  const selected = latitude != null && longitude != null
  const worldCenter = useMemo(() => toWorld(center, zoom), [center, zoom])

  const tiles = useMemo(() => {
    const range = 2
    const centerTileX = Math.floor(worldCenter.x / TILE_SIZE)
    const centerTileY = Math.floor(worldCenter.y / TILE_SIZE)
    const items: { key: string; src: string; left: number; top: number }[] = []
    for (let dy = -range; dy <= range; dy++) {
      for (let dx = -range; dx <= range; dx++) {
        const x = centerTileX + dx
        const y = centerTileY + dy
        const max = 2 ** zoom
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

  useEffect(() => {
    if (value !== query) {
      skipNextSearchRef.current = true
      setQuery(value)
    }
  }, [value])

  useEffect(() => {
    if (latitude == null || longitude == null) return
    const next = { latitude, longitude }
    setPoint(next)
    setCenter(next)
  }, [latitude, longitude])

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const runSearch = useCallback(async (term: string) => {
    const trimmed = term.trim()
    if (trimmed.length < 2) {
      setSuggestions([])
      setHasSearched(false)
      return
    }
    setBusy(true)
    setSearchError('')
    setDropdownOpen(true)
    try {
      const { data } = await api.get<LocationSuggestion[]>('/weather/locations', { params: { query: trimmed } })
      setSuggestions(data)
      setActiveIndex(data.length > 0 ? 0 : -1)
      setHasSearched(true)
    } catch (e) {
      setSuggestions([])
      setHasSearched(true)
      setSearchError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false
      return
    }
    const term = query.trim()
    if (term.length < 2) {
      setSuggestions([])
      setHasSearched(false)
      return
    }
    const timer = window.setTimeout(() => {
      void runSearch(term)
    }, 350)
    return () => window.clearTimeout(timer)
  }, [query, runSearch])

  async function choose(next: Point, address: string, id?: string, nextZoom?: number) {
    setPoint(next)
    setCenter(next)
    if (nextZoom) setZoom(nextZoom)
    setSuggestions([])
    setDropdownOpen(false)
    setActiveIndex(-1)
    setSearchError('')

    if (address.trim()) {
      skipNextSearchRef.current = true
      setQuery(address)
      onChange({ address, latitude: next.latitude, longitude: next.longitude, placeId: id })
      return
    }

    onChange({ address: query.trim() || `${next.latitude.toFixed(5)}, ${next.longitude.toFixed(5)}`, latitude: next.latitude, longitude: next.longitude, placeId: id })
    setReversing(true)
    try {
      const { data } = await api.get<{ address: string; placeId?: string }>('/weather/reverse', { params: next })
      if (data?.address) {
        skipNextSearchRef.current = true
        setQuery(data.address)
        onChange({ address: data.address, latitude: next.latitude, longitude: next.longitude, placeId: data.placeId })
      }
    } catch {
      const fallback = `${next.latitude.toFixed(5)}, ${next.longitude.toFixed(5)}`
      if (!query.trim()) {
        skipNextSearchRef.current = true
        setQuery(fallback)
        onChange({ address: fallback, latitude: next.latitude, longitude: next.longitude })
      }
    } finally {
      setReversing(false)
    }
  }

  function handleUseGps() {
    if (!navigator.geolocation) {
      setSearchError('Trình duyệt không hỗ trợ định vị GPS.')
      return
    }
    setLocating(true)
    setSearchError('')
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocating(false)
        setShowMap(true)
        void choose({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }, '', undefined, 16)
      },
      err => {
        setLocating(false)
        setSearchError(
          err.code === err.PERMISSION_DENIED
            ? 'Bạn chưa cấp quyền vị trí cho trình duyệt. Hãy chọn gợi ý hoặc chạm bản đồ.'
            : 'Không lấy được tọa độ GPS hiện tại. Hãy thử lại hoặc tìm theo tên địa điểm.',
        )
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault()
      setDropdownOpen(true)
      setActiveIndex(prev => (prev + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault()
      setDropdownOpen(true)
      setActiveIndex(prev => (prev <= 0 ? suggestions.length - 1 : prev - 1))
    } else if (event.key === 'Enter') {
      if (dropdownOpen && suggestions.length > 0) {
        event.preventDefault()
        const picked = suggestions[activeIndex >= 0 ? activeIndex : 0]
        if (picked) void choose(picked, picked.displayName, picked.placeId, 15)
      } else if (query.trim().length >= 2 && !selected) {
        event.preventDefault()
        void runSearch(query)
      }
    } else if (event.key === 'Escape') {
      setDropdownOpen(false)
    }
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('.farm-map-marker,.farm-map-zoom,.farm-map-banner')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { x: event.clientX, y: event.clientY, center, moved: false }
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag) return
    if (drag.marker && mapRef.current) {
      const rect = mapRef.current.getBoundingClientRect()
      const origin = toWorld(center, zoom)
      setPoint(fromWorld(origin.x + event.clientX - rect.left - rect.width / 2, origin.y + event.clientY - rect.top - rect.height / 2, zoom))
      drag.moved = true
      return
    }
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
    const origin = toWorld(drag.center, zoom)
    setCenter(fromWorld(origin.x - dx, origin.y - dy, zoom))
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    dragRef.current = null
    if (drag?.marker && drag.moved) {
      const rect = mapRef.current?.getBoundingClientRect()
      if (rect) {
        void choose(fromWorld(worldCenter.x + event.clientX - rect.left - rect.width / 2, worldCenter.y + event.clientY - rect.top - rect.height / 2, zoom), '')
      }
      return
    }
    if (!drag || drag.moved || !mapRef.current) return
    const rect = mapRef.current.getBoundingClientRect()
    const origin = toWorld(center, zoom)
    void choose(fromWorld(origin.x + event.clientX - rect.left - rect.width / 2, origin.y + event.clientY - rect.top - rect.height / 2, zoom), '')
  }

  const marker = toWorld(point, zoom)
  const markerLeft = marker.x - worldCenter.x
  const markerTop = marker.y - worldCenter.y

  return (
    <div className="farm-location-picker">
      <div className="farm-search-wrap" ref={searchBoxRef}>
        <div className={`farm-search-box ${dropdownOpen ? 'focused' : ''}`}>
          <Search size={16} className="farm-search-icon" />
          <input
            required={required}
            minLength={2}
            maxLength={200}
            autoComplete="off"
            value={query}
            placeholder={t('Nhập xã/phường, quận/huyện, tỉnh (VD: Hòa Vang, Đà Nẵng)...')}
            onFocus={() => {
              if (suggestions.length > 0 || hasSearched) setDropdownOpen(true)
            }}
            onKeyDown={handleKeyDown}
            onChange={event => {
              const address = event.target.value
              setQuery(address)
              onChange({ address })
              if (address.trim().length < 2) {
                setSuggestions([])
                setDropdownOpen(false)
                setHasSearched(false)
              }
            }}
            aria-autocomplete="list"
            aria-expanded={dropdownOpen}
          />
          {query && (
            <button
              type="button"
              className="farm-search-clear"
              aria-label="Xóa địa chỉ"
              onClick={() => {
                skipNextSearchRef.current = true
                setQuery('')
                setSuggestions([])
                setDropdownOpen(false)
                setHasSearched(false)
                setSearchError('')
                onChange({ address: '' })
              }}
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            className="farm-search-submit"
            disabled={busy || query.trim().length < 2}
            onClick={() => void runSearch(query)}
          >
            {busy ? <Loader2 size={14} className="farm-spin" /> : t('Tìm')}
          </button>
        </div>

        {dropdownOpen && (busy || suggestions.length > 0 || hasSearched) && (
          <div className="farm-location-suggestions" role="listbox">
            {busy && (
              <div className="farm-suggestion-state">
                <Loader2 size={14} className="farm-spin" />
                <span>{t('Đang tìm gợi ý địa điểm tại Việt Nam...')}</span>
              </div>
            )}
            {!busy &&
              suggestions.map((item, index) => {
                const { primary, secondary } = splitPlaceName(item.displayName)
                return (
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    className={index === activeIndex ? 'active' : ''}
                    key={`${item.displayName}-${index}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => void choose(item, item.displayName, item.placeId, 15)}
                  >
                    <MapPin size={15} />
                    <div>
                      <strong>{primary}</strong>
                      {secondary && <small>{secondary}</small>}
                    </div>
                  </button>
                )
              })}
            {!busy && hasSearched && suggestions.length === 0 && (
              <div className="farm-suggestion-empty">
                {tr(
                  'Không thấy kết quả khớp chính xác. Thử nhập ngắn hơn (ví dụ: Đức Trọng, Lâm Đồng) hoặc bấm trực tiếp vào bản đồ bên dưới.',
                  'No exact match found. Try a shorter query (e.g., Duc Trong, Lam Dong) or tap directly on the map below.',
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="farm-quick-row">
        <button type="button" className="farm-gps-btn" disabled={locating} onClick={handleUseGps}>
          {locating ? <Loader2 size={14} className="farm-spin" /> : <LocateFixed size={14} />}
          <span>{locating ? t('Đang định vị...') : t('Vị trí hiện tại (GPS)')}</span>
        </button>
        <div className="farm-quick-chips" aria-label="Gợi ý nhanh khu vực">
          {QUICK_REGIONS.map(region => (
            <button
              key={region.label}
              type="button"
              className="farm-region-chip"
              onClick={() => {
                setShowMap(true)
                void choose({ latitude: region.latitude, longitude: region.longitude }, region.displayName, undefined, 13)
              }}
            >
              {region.label}
            </button>
          ))}
        </div>
      </div>

      {searchError && <span className="farm-location-error">{searchError}</span>}

      <div className={`farm-status-strip ${selected ? 'ready' : 'pending'}`}>
        <div className="farm-status-left">
          {reversing ? (
            <>
              <Loader2 size={14} className="farm-spin" />
              <span>{t('Đang lấy tên địa chỉ từ bản đồ...')}</span>
            </>
          ) : selected ? (
            <>
              <CheckCircle2 size={15} />
              <span>
                {t('Đã chốt tọa độ:')} <b>{latitude.toFixed(5)}, {longitude.toFixed(5)}</b>
              </span>
            </>
          ) : (
            <>
              <MapPin size={15} />
              <span>{t('Chọn 1 gợi ý ở trên, bấm GPS, hoặc chạm vào bản đồ để chốt vị trí.')}</span>
            </>
          )}
        </div>
        <div className="farm-status-actions">
          {selected && (
            <a
              href={`https://www.google.com/maps?q=${latitude},${longitude}`}
              target="_blank"
              rel="noreferrer"
              className="farm-map-link"
            >
              <ExternalLink size={12} />
              Google Maps
            </a>
          )}
          <button type="button" className="farm-map-toggle" onClick={() => setShowMap(v => !v)}>
            {showMap ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>{showMap ? t('Thu gọn bản đồ') : t('Mở bản đồ')}</span>
          </button>
        </div>
      </div>

      {showMap && (
        <div className="farm-map-shell">
          <div
            ref={mapRef}
            className="farm-map"
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
            onPointerCancel={() => {
              dragRef.current = null
            }}
          >
            {tiles.map(tile => (
              <img
                key={tile.key}
                draggable={false}
                className="farm-map-tile"
                src={tile.src}
                alt=""
                style={{ left: `calc(50% + ${tile.left}px)`, top: `calc(50% + ${tile.top}px)` }}
              />
            ))}
            <button
              type="button"
              aria-label="Kéo ghim đến vị trí nông trại"
              className="farm-map-marker"
              style={{ left: `calc(50% + ${markerLeft}px)`, top: `calc(50% + ${markerTop}px)` }}
              onPointerDown={event => {
                event.stopPropagation()
                event.currentTarget.setPointerCapture(event.pointerId)
                dragRef.current = { x: event.clientX, y: event.clientY, center, moved: false, marker: true }
              }}
            >
              <MapPin size={32} fill="currentColor" />
            </button>
            <div className="farm-map-zoom">
              <button type="button" aria-label="Phóng to" onClick={() => setZoom(z => Math.min(18, z + 1))}>
                <Plus size={16} />
              </button>
              <button type="button" aria-label="Thu nhỏ" onClick={() => setZoom(z => Math.max(5, z - 1))}>
                <Minus size={16} />
              </button>
              <button type="button" aria-label="Về vị trí ghim" title="Về vị trí ghim" onClick={() => setCenter(point)}>
                <Crosshair size={15} />
              </button>
            </div>
            <div className="farm-map-banner">{t('Chạm vào bản đồ hoặc kéo ghim đỏ để chọn chính xác khu đất')}</div>
            <span className="farm-map-attribution">© OpenStreetMap</span>
          </div>
          {placeId && <small className="farm-place-id">{t('Mã địa điểm:')} {placeId}</small>}
        </div>
      )}
    </div>
  )
}
