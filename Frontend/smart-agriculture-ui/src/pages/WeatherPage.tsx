import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CalendarDays, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSun, Droplets, MapPin, RefreshCw, Sun, Wind } from 'lucide-react'
import { api, errorMessage } from '../lib/api'
import { Button, Empty, Loading, PageHeading } from '../components/Primitives'
import { useLanguage } from '../context/LanguageContext'
import type { Farm } from '../types'

type CurrentWeather = { temperatureC: number; humidityPercent: number; precipitationMm: number; rainProbabilityPercent: number; windSpeedKmh: number; weatherCode: number; description: string }
type ForecastDay = { date: string; minimumTemperatureC: number; maximumTemperatureC: number; precipitationMm: number; rainProbabilityPercent: number; maximumWindSpeedKmh: number; weatherCode: number; description: string }
type Advisory = { kind: string; severity: string; title: string; message: string; recommendation: string }
type WeatherData = { farmId: number; farmName: string; location: string; timezone: string; retrievedAtUtc: string; current: CurrentWeather; forecast: ForecastDay[]; advisories: Advisory[] }

function weatherText(code: number, t: (text: string) => string) {
  if (code === 0) return t('Trời quang')
  if (code === 1) return t('Ít mây')
  if (code === 2) return t('Có mây rải rác')
  if (code === 3) return t('Nhiều mây')
  if (code === 45 || code === 48) return t('Có sương mù')
  if ([51, 53, 55, 56, 57].includes(code)) return t('Mưa phùn')
  if ([61, 63, 65, 66, 67].includes(code)) return t('Có mưa')
  if ([80, 81, 82].includes(code)) return t('Mưa rào')
  if ([71, 73, 75, 77, 85, 86].includes(code)) return t('Có tuyết')
  if ([95, 96, 99].includes(code)) return t('Dông')
  return t('Chưa có mô tả')
}

function WeatherIcon({ code, size = 22 }: { code: number; size?: number }) {
  if (code === 0) return <Sun size={size} />
  if (code === 1 || code === 2) return <CloudSun size={size} />
  if (code === 3) return <Cloud size={size} />
  if (code === 45 || code === 48) return <CloudFog size={size} />
  if ([51, 53, 55, 56, 57].includes(code)) return <CloudDrizzle size={size} />
  if ([80, 81, 82].includes(code)) return <CloudRain size={size} />
  if ([95, 96, 99].includes(code)) return <CloudLightning size={size} />
  return <CloudRain size={size} />
}

const advisoryCopy: Record<string, [string, string, string]> = {
  HeavyRain: ['Mưa lớn trong dự báo', 'Dự báo có ngày mưa lớn trong những ngày tới.', 'Kiểm tra rãnh thoát nước và khu vực dễ đọng nước tại trang trại.'],
  HighTemperature: ['Nhiệt độ cao', 'Nhiệt độ hiện tại hoặc dự báo có thể lên mức cao.', 'Theo dõi độ ẩm đất và tình trạng cây; điều chỉnh lịch tưới theo nhu cầu thực tế.'],
  HighHumidity: ['Độ ẩm không khí cao', 'Độ ẩm không khí hiện tại đang cao.', 'Tăng cường kiểm tra lá và thân để phát hiện sớm dấu hiệu nấm bệnh.'],
  StrongWind: ['Gió mạnh', 'Gió hiện tại hoặc dự báo có thể ảnh hưởng đến hoạt động ngoài đồng.', 'Cân nhắc hoãn phun thuốc khi gió mạnh và bảo đảm an toàn tại khu vực làm việc.'],
  DrySpell: ['Có thể khô hạn', 'Dự báo ba ngày tới ít mưa.', 'Theo dõi độ ẩm đất và nhu cầu nước của cây trồng.'],
}

export function WeatherPage() {
  const { t, language } = useLanguage()
  const [farms, setFarms] = useState<Farm[]>([])
  const [farmId, setFarmId] = useState<number | null>(null)
  const [weather, setWeather] = useState<WeatherData | null>(null)
  const [loadingFarms, setLoadingFarms] = useState(true)
  const [loadingWeather, setLoadingWeather] = useState(false)
  const [error, setError] = useState('')
  const dateLocale = language === 'en' ? 'en-US' : 'vi-VN'
  const selectedFarm = useMemo(() => farms.find(farm => farm.id === farmId), [farms, farmId])

  useEffect(() => {
    api.get<Farm[]>('/farm').then(({ data }) => {
      const list = Array.isArray(data) ? data : []
      setFarms(list)
      const preferred = list.find(farm => farm.latitude != null && farm.longitude != null) ?? list[0]
      setFarmId(current => current && list.some(farm => farm.id === current) ? current : preferred?.id ?? null)
    }).catch(e => setError(errorMessage(e))).finally(() => setLoadingFarms(false))
  }, [])

  const loadWeather = useCallback(async () => {
    if (!farmId) { setWeather(null); return }
    setLoadingWeather(true)
    setError('')
    try {
      const { data } = await api.get<WeatherData>(`/weather/farms/${farmId}`)
      setWeather(data)
    } catch (e) { setWeather(null); setError(errorMessage(e)) }
    finally { setLoadingWeather(false) }
  }, [farmId])

  useEffect(() => { void loadWeather() }, [loadWeather])

  const dateLabel = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(dateLocale, options).format(new Date(`${value}T12:00:00`))
  const retrievedTime = weather ? new Date(/(Z|[+-]\d\d:\d\d)$/.test(weather.retrievedAtUtc) ? weather.retrievedAtUtc : `${weather.retrievedAtUtc}Z`).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' }) : ''
  const advisoryText = (item: Advisory, index: number) => {
    const [title, message, recommendation] = advisoryCopy[item.kind] ?? [item.title, item.message, item.recommendation]
    return { title: t(title), message: t(message), recommendation: t(recommendation), key: `${item.kind}-${index}` }
  }

  return <div className="weather-page">
    <PageHeading eyebrow={t('THỜI TIẾT NÔNG TRẠI')} title={t('Thời tiết')} description={t('Theo dõi điều kiện hiện tại và dự báo để chủ động lên kế hoạch chăm sóc cây trồng.')} action={<Button variant="secondary" onClick={() => void loadWeather()} disabled={loadingWeather || !farmId}><RefreshCw size={15} />{t('Làm mới')}</Button>} />
    {error && <div className="notice notice-error weather-error-bar" role="alert"><span>{error}</span><Link to="/farms" className="button button-secondary">{t('Cập nhật địa điểm nông trại')}</Link></div>}
    {loadingFarms ? <section className="panel"><Loading /></section> : farms.length === 0 ? <section className="panel"><Empty title={t('Chưa có nông trại')} detail={t('Thêm nông trại để xem thời tiết theo địa điểm.')} /></section> : <>
      <section className="weather-toolbar panel"><label><span>{t('Nông trại')}</span><select value={farmId ?? ''} onChange={event => setFarmId(Number(event.target.value))}>{farms.map(farm => <option key={farm.id} value={farm.id}>{farm.name}{(farm.address || farm.location) ? ` · ${farm.address || farm.location}` : ''}</option>)}</select></label><div className="weather-location"><MapPin size={16} /><span>{selectedFarm?.address || selectedFarm?.location || t('Chưa có địa điểm')}{selectedFarm?.latitude != null && selectedFarm.longitude != null && <small>{selectedFarm.latitude.toFixed(5)}, {selectedFarm.longitude.toFixed(5)}</small>}</span></div></section>
      {loadingWeather ? <section className="panel"><Loading /></section> : weather ? <>
        <section className="weather-hero panel"><div className="weather-hero-main"><div className="weather-overline"><span className="weather-live-dot" />{t('THỜI TIẾT HIỆN TẠI')}<span>· {weather.farmName}</span></div><div className="weather-now"><div className="weather-symbol"><WeatherIcon code={weather.current.weatherCode} size={37} /></div><div><strong>{Math.round(weather.current.temperatureC)}°</strong><span>{weatherText(weather.current.weatherCode, t)}</span></div></div><p>{t('Cập nhật lúc')} {retrievedTime} · {weather.timezone}</p></div><div className="weather-quick-grid"><div className="weather-quick-stat"><span><Droplets size={16} />{t('Độ ẩm')}</span><strong>{weather.current.humidityPercent}%</strong></div><div className="weather-quick-stat"><span><CloudRain size={16} />{t('Khả năng mưa')}</span><strong>{weather.current.rainProbabilityPercent}%</strong></div><div className="weather-quick-stat"><span><Wind size={16} />{t('Tốc độ gió')}</span><strong>{Math.round(weather.current.windSpeedKmh)} <small>km/h</small></strong></div><div className="weather-quick-stat"><span><Droplets size={16} />{t('Lượng mưa hiện tại')}</span><strong>{weather.current.precipitationMm.toFixed(1)} <small>mm</small></strong></div></div></section>
        {weather.advisories.length > 0 && <section className="weather-section"><div className="weather-section-heading"><div><small>{t('LƯU Ý')}</small><h2>{t('Cảnh báo và gợi ý')}</h2></div><span>{weather.advisories.length}</span></div><div className="weather-advisory-grid">{weather.advisories.map((item, index) => { const copy = advisoryText(item, index); return <article className={`weather-advisory ${item.severity.toLowerCase()}`} key={copy.key}><div className="weather-advisory-heading"><span><AlertTriangle size={17} /></span><strong>{copy.title}</strong><em>{t(item.severity === 'Warning' ? 'Cần chú ý' : 'Theo dõi')}</em></div><p>{copy.message}</p><div><b>{t('Gợi ý')}:</b> {copy.recommendation}</div></article> })}</div></section>}
        <section className="weather-section"><div className="weather-section-heading"><div><small>{t('7 NGÀY TỚI')}</small><h2>{t('Dự báo thời tiết')}</h2></div><span><CalendarDays size={16} />{t('Dự báo')}</span></div><div className="weather-forecast-grid">{weather.forecast.map((day, index) => <article className={`weather-day ${index === 0 ? 'today' : ''}`} key={day.date}><small>{index === 0 ? t('Hôm nay') : dateLabel(day.date, { weekday: 'short' })}</small><time>{dateLabel(day.date, { day: '2-digit', month: 'short' })}</time><span className="weather-day-icon"><WeatherIcon code={day.weatherCode} size={25} /></span><strong>{weatherText(day.weatherCode, t)}</strong><div className="weather-temperature"><b>{Math.round(day.maximumTemperatureC)}°</b><span>{Math.round(day.minimumTemperatureC)}°</span></div><div className="weather-day-rain"><Droplets size={13} />{day.rainProbabilityPercent}% <span>·</span> {day.precipitationMm.toFixed(1)} mm</div><div className="weather-day-wind"><Wind size={13} />{Math.round(day.maximumWindSpeedKmh)} km/h</div></article>)}</div></section>
        <p className="weather-disclaimer">{t('Dữ liệu dự báo tham khảo từ MET Norway / Open-Meteo; điều kiện thực tế tại trang trại có thể khác. Khuyến nghị chỉ hỗ trợ lập kế hoạch, hãy kiểm tra tình hình tại ruộng.')}</p>
      </> : !error && <section className="panel"><Empty title={t('Chưa có dữ liệu thời tiết')} detail={t('Kiểm tra địa điểm nông trại rồi thử tải lại.')} /></section>}
    </>}
  </div>
}
