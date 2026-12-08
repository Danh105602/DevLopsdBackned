import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BellRing,
  Check,
  CheckCircle2,
  Clipboard,
  Clock,
  CloudRain,
  Cpu,
  Droplets,
  FileSpreadsheet,
  FlaskConical,
  Pencil,
  Play,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  Signal,
  Sprout,
  Sun,
  Terminal,
  Thermometer,
  Trash2,
  Wifi,
  X,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, downloadBlob, errorMessage, getAccessToken } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { Button, Empty, FieldLabel, Loading, Modal, PageHeading } from '../components/Primitives'
import type { Alert, Farm, Field, IrrigationSchedule, LatestSensorReading, MetricPoint, MqttStatus, SensorDevice } from '../types'

type Rule = {
  id: number
  fieldId: number
  metric: string
  lowerThreshold?: number | null
  upperThreshold?: number | null
  consecutiveReadings: number
  cooldownMinutes: number
  severity: string
  isEnabled: boolean
}

type RealtimeReadingEvent = LatestSensorReading & { farmId?: number; fieldId?: number }
type PumpStateEvent = {
  sensorDeviceId: number
  pumpDesiredOn: boolean
  pumpEmergencyStopped: boolean
  irrigationMode: SensorDevice['irrigationMode']
  soilMoistureStartThresholdPercent: number
  pumpMaxRunSeconds: number
  pumpCooldownSeconds: number
  pumpStartedAtUtc?: string
  pumpNextAllowedAtUtc?: string
  pumpStateChangedAtUtc?: string
  pumpLastReason?: string
}

const metrics = [
  { key: 'Temperature', field: 'temperatureAverage', latestField: 'temperatureC', label: 'Nhiệt độ', unit: '°C', color: '#da885a' },
  { key: 'AirHumidity', field: 'airHumidityAverage', latestField: 'airHumidityPercent', label: 'Độ ẩm KK', unit: '%', color: '#4e83a0' },
  { key: 'SoilMoisture', field: 'soilMoistureAverage', latestField: 'soilMoisturePercent', label: 'Độ ẩm đất', unit: '%', color: '#5b8a63' },
  { key: 'PH', field: 'pHAverage', latestField: 'pH', label: 'Độ pH', unit: 'pH', color: '#9c73a1' },
  { key: 'LightLux', field: 'lightLuxAverage', latestField: 'lightLux', label: 'Ánh sáng', unit: 'lux', color: '#cf9b36' },
] as const

const ONLINE_WINDOW_MS = 180_000
const hubUrl = import.meta.env.VITE_HUB_URL || (import.meta.env.DEV ? 'http://localhost:5269/hubs/farms' : '/hubs/farms')
const toDate = (value: string) => new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`)

function metricName(value: string) {
  return ({
    Temperature: 'Nhiệt độ',
    AirHumidity: 'Độ ẩm không khí',
    SoilMoisture: 'Độ ẩm đất',
    PH: 'Độ pH',
    LightLux: 'Cường độ ánh sáng',
    DeviceOffline: 'Mất tín hiệu',
  } as Record<string, string>)[value] ?? value
}

function metricUnit(value: string) {
  if (value === 'Temperature') return '°C'
  if (value === 'PH') return 'pH'
  if (value === 'LightLux') return 'lux'
  if (value === 'DeviceOffline') return 'phút'
  return '%'
}

function metricIcon(key: string) {
  if (key === 'Temperature') return <Thermometer size={15} />
  if (key === 'AirHumidity') return <Droplets size={15} />
  if (key === 'SoilMoisture') return <Sprout size={15} />
  if (key === 'PH') return <FlaskConical size={15} />
  return <Sun size={15} />
}

function modeDescription(mode: SensorDevice['irrigationMode'], threshold: number) {
  if (mode === 'Manual') return 'Bật và tắt máy bơm trực tiếp từ web (vẫn tự ngắt theo thời gian tối đa để bảo vệ bơm).'
  if (mode === 'Automatic') return `Tự động bật bơm khi độ ẩm đất dưới ${threshold}% và tự tắt khi đạt ${Math.min(100, threshold + 5)}%.`
  return `Tự động theo độ ẩm đất (< ${threshold}%), nhưng tự hoãn tưới nếu dự báo xác suất mưa từ 60% trở lên.`
}

function formatRelativeTime(value: string | undefined, nowMs: number) {
  if (!value) return 'Chưa ghi nhận tín hiệu'
  const diffSec = Math.max(0, Math.floor((nowMs - toDate(value).getTime()) / 1000))
  if (diffSec < 15) return 'Vừa xong'
  if (diffSec < 60) return `${diffSec} giây trước`
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`
  return toDate(value).toLocaleString('vi-VN')
}

function isDeviceOnline(device: SensorDevice | undefined, nowMs: number) {
  if (!device || !device.isActive || !device.lastSeenAt) return false
  return nowMs - toDate(device.lastSeenAt).getTime() <= ONLINE_WINDOW_MS
}

function apiOriginForEsp32() {
  const configured = import.meta.env.VITE_API_URL as string | undefined
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/api\/?$/i, '')
  }
  if (import.meta.env.DEV) return 'http://192.168.1.10:5269'
  return window.location.origin
}

function buildSecretsSnippet(device: SensorDevice, apiKey?: string) {
  return `#pragma once
const char* WIFI_SSID = "TEN_WIFI_CUA_BAN";
const char* WIFI_PASSWORD = "MAT_KHAU_WIFI";
const char* API_BASE_URL = "${apiOriginForEsp32()}";
constexpr bool ALLOW_INSECURE_TLS = true;
const char* API_ROOT_CA = nullptr;
const char* DEVICE_CODE = "${device.deviceCode}";
const char* DEVICE_API_KEY = "${apiKey || 'DAN_DEVICE_KEY_DA_CAP_VAO_DAY'}";
constexpr int SOIL_DRY_RAW = 3500;
constexpr int SOIL_WET_RAW = 1500;
constexpr float URGENT_TEMP_HIGH_C = 38.0f;
constexpr float URGENT_SOIL_LOW_PERCENT = 20.0f;
constexpr bool PUMP_RELAY_ENABLED = false;
constexpr int PUMP_RELAY_PIN = 26;
constexpr bool PUMP_RELAY_ACTIVE_LOW = true;`
}

export function SensorsPage() {
  const { user, can } = useAuth()
  const { t, tr, language } = useLanguage()
  const locale = language === 'en' ? 'en-US' : 'vi-VN'
  const isAdmin = user?.role === 'Admin'
  const canCreateRule = isAdmin || can('AlertRule.Create')
  const canUpdateRule = isAdmin || can('AlertRule.Update')
  const canControlIrrigation = isAdmin || can('SensorIrrigation.Control')
  const canUpdateAlert = isAdmin || can('Alert.Update')

  const [devices, setDevices] = useState<SensorDevice[]>([])
  const [farms, setFarms] = useState<Farm[]>([])
  const [fields, setFields] = useState<Field[]>([])
  const [rules, setRules] = useState<Rule[]>([])
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [schedules, setSchedules] = useState<IrrigationSchedule[]>([])
  const [mqttStatus, setMqttStatus] = useState<MqttStatus | null>(null)
  const [scheduleModal, setScheduleModal] = useState(false)
  const [scheduleForm, setScheduleForm] = useState({
    name: 'Tưới sáng tự động',
    startTimeLocal: '06:00',
    days: [1, 2, 3, 4, 5, 6, 7],
    durationSeconds: '300',
    maxSoilMoisturePercent: '60',
    skipIfRainProbabilityAtLeast: '60',
  })
  const [points, setPoints] = useState<MetricPoint[]>([])
  const [latestReading, setLatestReading] = useState<LatestSensorReading | null>(null)
  const [deviceId, setDeviceId] = useState<number | null>(null)
  const [metricKey, setMetricKey] = useState<(typeof metrics)[number]['key']>('Temperature')
  const [bucket, setBucket] = useState<'hour' | 'day'>('hour')
  const [rangeDays, setRangeDays] = useState<1 | 7 | 30>(7)
  const [ruleScope, setRuleScope] = useState<'field' | 'all'>('field')

  const [loading, setLoading] = useState(true)
  const [chartLoading, setChartLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [busy, setBusy] = useState(false)
  const [copiedId, setCopiedId] = useState('')
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'disconnected'>('connecting')

  // Provision / Rename modals
  const [deviceModal, setDeviceModal] = useState(false)
  const [deviceName, setDeviceName] = useState('')
  const [fieldId, setFieldId] = useState('')
  const [renameModal, setRenameModal] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [provisionedSecret, setProvisionedSecret] = useState<{ device: SensorDevice; apiKey: string } | null>(null)
  const [sessionKeys, setSessionKeys] = useState<Record<number, string>>({})

  // Rule modal (Create & Edit)
  const [ruleModal, setRuleModal] = useState(false)
  const [editingRule, setEditingRule] = useState<Rule | null>(null)
  const [ruleForm, setRuleForm] = useState({
    fieldId: '',
    metric: 'Temperature',
    lower: '',
    upper: '',
    severity: 'Normal',
    consecutive: 2,
    cooldownMinutes: 180,
    isEnabled: true,
  })

  // Controlled irrigation settings form
  const [irrigationForm, setIrrigationForm] = useState<{
    mode: SensorDevice['irrigationMode']
    threshold: string
    maxRun: string
    cooldown: string
  }>({ mode: 'Manual', threshold: '30', maxRun: '300', cooldown: '600' })
  const [irrigationSaving, setIrrigationSaving] = useState(false)

  // ESP32 Setup & Interactive Test modal
  const [setupModal, setSetupModal] = useState(false)
  const [simForm, setSimForm] = useState({
    apiKey: '',
    temperatureC: '31.5',
    airHumidityPercent: '68',
    soilMoisturePercent: '25',
    pH: '6.5',
    lightLux: '12500',
  })
  const [simResult, setSimResult] = useState('')
  const [simBusy, setSimBusy] = useState(false)

  const selected = devices.find(item => item.id === deviceId)
  const selectedField = fields.find(item => item.id === selected?.fieldId)
  const selectedFarm = farms.find(farm => farm.id === selectedField?.farmId)
  const selectedMetric = metrics.find(item => item.key === metricKey) ?? metrics[0]
  const farmIds = useMemo(() => farms.map(farm => farm.id).join(','), [farms])

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!success) return
    const timer = window.setTimeout(() => setSuccess(''), 4000)
    return () => window.clearTimeout(timer)
  }, [success])

  useEffect(() => {
    if (!selected) return
    setIrrigationForm({
      mode: selected.irrigationMode,
      threshold: String(selected.soilMoistureStartThresholdPercent),
      maxRun: String(selected.pumpMaxRunSeconds),
      cooldown: String(selected.pumpCooldownSeconds),
    })
  }, [
    selected?.id,
    selected?.irrigationMode,
    selected?.soilMoistureStartThresholdPercent,
    selected?.pumpMaxRunSeconds,
    selected?.pumpCooldownSeconds,
  ])

  const irrigationDirty = selected
    ? irrigationForm.mode !== selected.irrigationMode ||
      Number(irrigationForm.threshold) !== selected.soilMoistureStartThresholdPercent ||
      Number(irrigationForm.maxRun) !== selected.pumpMaxRunSeconds ||
      Number(irrigationForm.cooldown) !== selected.pumpCooldownSeconds
    : false

  const chartData = useMemo(
    () =>
      points.map(point => ({
        ...point,
        time: toDate(point.bucketStart).toLocaleString(locale, {
          day: '2-digit',
          month: 'short',
          hour: bucket === 'hour' ? '2-digit' : undefined,
        }),
      })),
    [points, bucket, locale],
  )

  const load = useCallback(async () => {
    const results = await Promise.allSettled([
      api.get<SensorDevice[]>('/sensor-devices'),
      api.get<Farm[]>('/farm'),
      api.get<Field[]>('/field'),
      api.get<Rule[]>('/alert-rules'),
      api.get<Alert[]>('/alerts'),
      api.get<MqttStatus>('/notifications/mqtt/status'),
    ] as const)
    const [devicesResult, farmsResult, fieldsResult, rulesResult, alertsResult, mqttResult] = results
    if (devicesResult.status === 'fulfilled') {
      const list = devicesResult.value.data
      setDevices(list)
      setDeviceId(current => (current && list.some(item => item.id === current) ? current : list[0]?.id ?? null))
    } else {
      setError(errorMessage(devicesResult.reason))
    }
    if (farmsResult.status === 'fulfilled') setFarms(farmsResult.value.data)
    if (fieldsResult.status === 'fulfilled') setFields(fieldsResult.value.data)
    if (rulesResult.status === 'fulfilled') setRules(rulesResult.value.data)
    if (alertsResult.status === 'fulfilled') setAlerts(alertsResult.value.data)
    if (mqttResult.status === 'fulfilled') setMqttStatus(mqttResult.value.data)
  }, [])

  const loadSchedules = useCallback(async (targetId: number | null) => {
    if (!targetId || !canControlIrrigation) {
      setSchedules([])
      return
    }
    try {
      const { data } = await api.get<IrrigationSchedule[]>('/irrigation-schedules', { params: { sensorDeviceId: targetId } })
      setSchedules(data)
    } catch {
      setSchedules([])
    }
  }, [canControlIrrigation])

  const loadTelemetry = useCallback(async (targetId: number | null, targetBucket: 'hour' | 'day', days: number, silent = false) => {
    if (!targetId) {
      setPoints([])
      setLatestReading(null)
      return
    }
    if (!silent) setChartLoading(true)
    try {
      const to = new Date()
      const from = new Date(to.getTime() - days * 86_400_000)
      const [historyRes, latestRes] = await Promise.allSettled([
        api.get<MetricPoint[]>(`/sensor-devices/${targetId}/readings`, {
          params: { from: from.toISOString(), to: to.toISOString(), bucket: targetBucket },
        }),
        api.get<LatestSensorReading | ''>(`/sensor-devices/${targetId}/readings/latest`),
      ])
      if (historyRes.status === 'fulfilled') {
        setPoints(historyRes.value.data)
      } else if (!silent) {
        setError(errorMessage(historyRes.reason))
        setPoints([])
      }
      if (latestRes.status === 'fulfilled') {
        const data = latestRes.value.data
        setLatestReading(data && typeof data === 'object' ? data : null)
      }
    } finally {
      if (!silent) setChartLoading(false)
    }
  }, [])

  const deviceIdRef = useRef(deviceId)
  const bucketRef = useRef(bucket)
  const rangeDaysRef = useRef(rangeDays)
  const loadTelemetryRef = useRef(loadTelemetry)
  const loadRef = useRef(load)
  deviceIdRef.current = deviceId
  bucketRef.current = bucket
  rangeDaysRef.current = rangeDays
  loadTelemetryRef.current = loadTelemetry
  loadRef.current = load

  useEffect(() => {
    void load().finally(() => setLoading(false))
  }, [load])

  useEffect(() => {
    void loadTelemetry(deviceId, bucket, rangeDays)
    void loadSchedules(deviceId)
  }, [deviceId, bucket, rangeDays, loadTelemetry, loadSchedules])

  useEffect(() => {
    if (!farmIds) {
      setRealtimeStatus('disconnected')
      return
    }
    const connection = new HubConnectionBuilder()
      .withUrl(hubUrl, { accessTokenFactory: getAccessToken })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Error)
      .build()
    let disposed = false

    const onReadings = (batch: RealtimeReadingEvent[]) => {
      if (disposed || !Array.isArray(batch) || batch.length === 0) return
      setNowMs(Date.now())
      setDevices(prev =>
        prev.map(device => {
          const hit = [...batch].reverse().find(item => item.sensorDeviceId === device.id)
          return hit ? { ...device, lastSeenAt: hit.receivedAtUtc || hit.measuredAtUtc } : device
        }),
      )
      const activeHit = [...batch].reverse().find(item => item.sensorDeviceId === deviceIdRef.current)
      if (activeHit) {
        setLatestReading(activeHit)
        void loadTelemetryRef.current(deviceIdRef.current, bucketRef.current, rangeDaysRef.current, true)
      }
    }

    const onPumpStates = (batch: PumpStateEvent[]) => {
      if (disposed || !Array.isArray(batch) || batch.length === 0) return
      setDevices(prev =>
        prev.map(device => {
          const hit = [...batch].reverse().find(item => item.sensorDeviceId === device.id)
          if (!hit) return device
          return {
            ...device,
            pumpDesiredOn: hit.pumpDesiredOn,
            pumpEmergencyStopped: hit.pumpEmergencyStopped,
            irrigationMode: hit.irrigationMode,
            soilMoistureStartThresholdPercent: hit.soilMoistureStartThresholdPercent,
            pumpMaxRunSeconds: hit.pumpMaxRunSeconds,
            pumpCooldownSeconds: hit.pumpCooldownSeconds,
            pumpStartedAtUtc: hit.pumpStartedAtUtc,
            pumpNextAllowedAtUtc: hit.pumpNextAllowedAtUtc,
            pumpStateChangedAtUtc: hit.pumpStateChangedAtUtc,
            pumpLastReason: hit.pumpLastReason,
          }
        }),
      )
    }

    const onAlerts = () => {
      if (!disposed) void api.get<Alert[]>('/alerts').then(({ data }) => { if (!disposed) setAlerts(data) }).catch(() => undefined)
    }

    const joinFarms = async () => {
      for (const id of farmIds.split(',').map(Number).filter(Number.isFinite)) {
        await connection.invoke('JoinFarm', id)
      }
    }

    connection.on('ReceiveSensorReading', onReadings)
    connection.on('ReceiveAlert', onAlerts)
    connection.on('PumpStates', onPumpStates)
    connection.onreconnecting(() => { if (!disposed) setRealtimeStatus('reconnecting') })
    connection.onreconnected(async () => {
      try {
        await joinFarms()
        if (!disposed) {
          setRealtimeStatus('connected')
          void loadRef.current()
        }
      } catch {
        if (!disposed) setRealtimeStatus('disconnected')
      }
    })
    connection.onclose(() => { if (!disposed) setRealtimeStatus('disconnected') })
    connection
      .start()
      .then(async () => {
        if (!disposed) {
          await joinFarms()
          setRealtimeStatus('connected')
        }
      })
      .catch(() => { if (!disposed) setRealtimeStatus('disconnected') })

    return () => {
      disposed = true
      connection.off('ReceiveSensorReading', onReadings)
      connection.off('ReceiveAlert', onAlerts)
      connection.off('PumpStates', onPumpStates)
      void connection.stop()
    }
  }, [farmIds])

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId(current => (current === id ? '' : current)), 2000)
    } catch {
      setError('Không thể sao chép vào clipboard. Hãy chọn và copy thủ công.')
    }
  }

  async function createDevice(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post<SensorDevice>('/sensor-devices', { fieldId: Number(fieldId), name: deviceName.trim() })
      setDeviceModal(false)
      setDeviceName('')
      setDeviceId(data.id)
      if (data.apiKey) {
        setSessionKeys(prev => ({ ...prev, [data.id]: data.apiKey! }))
        setProvisionedSecret({ device: data, apiKey: data.apiKey })
      }
      await load()
      setSuccess(`Đã cấp thiết bị "${data.name}".`)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function renameDevice(event: FormEvent) {
    event.preventDefault()
    if (!selected || !renameValue.trim()) return
    setBusy(true)
    setError('')
    try {
      await api.put(`/sensor-devices/${selected.id}`, { name: renameValue.trim() })
      setRenameModal(false)
      await load()
      setSuccess('Đã đổi tên thiết bị.')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function deviceAction(device: SensorDevice, action: 'rotate-key' | 'revoke') {
    setError('')
    try {
      const { data } = await api.post<SensorDevice>(`/sensor-devices/${device.id}/${action}`)
      if (data.apiKey) {
        setSessionKeys(prev => ({ ...prev, [device.id]: data.apiKey! }))
        setProvisionedSecret({ device: data, apiKey: data.apiKey })
      }
      await load()
      setSuccess(action === 'rotate-key' ? 'Đã cấp lại khóa thiết bị mới.' : 'Đã thu hồi thiết bị.')
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  function openCreateRuleModal() {
    setEditingRule(null)
    setRuleForm({
      fieldId: String(selected?.fieldId ?? fields[0]?.id ?? ''),
      metric: 'Temperature',
      lower: '',
      upper: '',
      severity: 'Normal',
      consecutive: 2,
      cooldownMinutes: 180,
      isEnabled: true,
    })
    setRuleModal(true)
  }

  function openEditRuleModal(rule: Rule) {
    setEditingRule(rule)
    setRuleForm({
      fieldId: String(rule.fieldId),
      metric: rule.metric,
      lower: rule.lowerThreshold == null ? '' : String(rule.lowerThreshold),
      upper: rule.upperThreshold == null ? '' : String(rule.upperThreshold),
      severity: rule.severity,
      consecutive: rule.consecutiveReadings,
      cooldownMinutes: rule.cooldownMinutes,
      isEnabled: rule.isEnabled,
    })
    setRuleModal(true)
  }

  async function saveRule(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const lowerThreshold = ruleForm.metric === 'DeviceOffline' || ruleForm.lower === '' ? null : Number(ruleForm.lower)
    const upperThreshold = ruleForm.upper === '' ? null : Number(ruleForm.upper)
    try {
      if (editingRule) {
        await api.put(`/alert-rules/${editingRule.id}`, {
          lowerThreshold,
          upperThreshold,
          severity: ruleForm.severity,
          consecutiveReadings: Number(ruleForm.consecutive),
          cooldownMinutes: Number(ruleForm.cooldownMinutes),
          isEnabled: ruleForm.isEnabled,
        })
        setSuccess('Đã cập nhật ngưỡng cảnh báo.')
      } else {
        await api.post('/alert-rules', {
          fieldId: Number(ruleForm.fieldId),
          metric: ruleForm.metric,
          lowerThreshold,
          upperThreshold,
          severity: ruleForm.severity,
          consecutiveReadings: Number(ruleForm.consecutive),
          cooldownMinutes: Number(ruleForm.cooldownMinutes),
        })
        setSuccess('Đã tạo ngưỡng cảnh báo mới.')
      }
      setRuleModal(false)
      setEditingRule(null)
      await load()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function toggleRule(item: Rule) {
    setError('')
    try {
      await api.put(`/alert-rules/${item.id}`, {
        lowerThreshold: item.lowerThreshold ?? null,
        upperThreshold: item.upperThreshold ?? null,
        severity: item.severity,
        consecutiveReadings: item.consecutiveReadings,
        cooldownMinutes: item.cooldownMinutes,
        isEnabled: !item.isEnabled,
      })
      await load()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function saveIrrigation(event: FormEvent) {
    event.preventDefault()
    if (!selected) return
    setIrrigationSaving(true)
    setError('')
    try {
      const { data } = await api.put<SensorDevice>(`/sensor-devices/${selected.id}/irrigation`, {
        mode: irrigationForm.mode,
        soilMoistureStartThresholdPercent: Number(irrigationForm.threshold),
        pumpMaxRunSeconds: Number(irrigationForm.maxRun),
        pumpCooldownSeconds: Number(irrigationForm.cooldown),
      })
      setDevices(prev => prev.map(item => (item.id === data.id ? data : item)))
      setSuccess('Đã lưu cấu hình tưới tiêu.')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setIrrigationSaving(false)
    }
  }

  async function pumpAction(action: 'start' | 'stop' | 'emergency-stop' | 'reset-emergency-stop') {
    if (!selected) return
    setError('')
    try {
      const { data } =
        action === 'start' || action === 'stop'
          ? await api.put<SensorDevice>(`/sensor-devices/${selected.id}/pump`, action === 'start', {
              headers: { 'Content-Type': 'application/json' },
            })
          : await api.post<SensorDevice>(`/sensor-devices/${selected.id}/pump/${action}`)
      setDevices(prev => prev.map(item => (item.id === data.id ? data : item)))
      setSuccess(
        action === 'start'
          ? 'Đã gửi lệnh bật máy bơm.'
          : action === 'stop'
            ? 'Đã gửi lệnh tắt máy bơm.'
            : action === 'emergency-stop'
              ? 'Đã kích hoạt dừng khẩn cấp máy bơm.'
              : 'Đã bỏ trạng thái dừng khẩn cấp.',
      )
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function handleAlertAction(alertId: number, action: 'seen' | 'resolve') {
    setError('')
    try {
      const { data } = await api.post<Alert>(`/alerts/${alertId}/${action}`)
      setAlerts(prev => prev.map(item => (item.id === data.id ? data : item)))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function saveSchedule(event: FormEvent) {
    event.preventDefault()
    if (!selected) return
    if (scheduleForm.days.length === 0) {
      setError(tr('Vui lòng chọn ít nhất 1 ngày trong tuần.', 'Please select at least one day of week.'))
      return
    }
    setBusy(true)
    setError('')
    try {
      await api.post('/irrigation-schedules', {
        sensorDeviceId: selected.id,
        name: scheduleForm.name.trim(),
        daysOfWeek: scheduleForm.days.slice().sort((a, b) => a - b).join(','),
        startTimeLocal: scheduleForm.startTimeLocal,
        durationSeconds: Number(scheduleForm.durationSeconds),
        maxSoilMoisturePercent: scheduleForm.maxSoilMoisturePercent === '' ? null : Number(scheduleForm.maxSoilMoisturePercent),
        skipIfRainProbabilityAtLeast: scheduleForm.skipIfRainProbabilityAtLeast === '' ? null : Number(scheduleForm.skipIfRainProbabilityAtLeast),
        isEnabled: true,
      })
      setScheduleModal(false)
      await loadSchedules(selected.id)
      setSuccess(tr('Đã tạo lịch tưới tự động.', 'Irrigation schedule created.'))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function toggleSchedule(item: IrrigationSchedule) {
    setError('')
    try {
      const { data } = await api.patch<IrrigationSchedule>(`/irrigation-schedules/${item.id}/toggle`)
      setSchedules(prev => prev.map(x => (x.id === data.id ? data : x)))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function deleteSchedule(item: IrrigationSchedule) {
    if (!window.confirm(tr(`Xóa lịch tưới "${item.name}"?`, `Delete schedule "${item.name}"?`))) return
    setError('')
    try {
      await api.delete(`/irrigation-schedules/${item.id}`)
      setSchedules(prev => prev.filter(x => x.id !== item.id))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  function openSetupModal(device: SensorDevice, prefilledKey?: string) {
    setSimForm(prev => ({
      ...prev,
      apiKey: prefilledKey ?? sessionKeys[device.id] ?? prev.apiKey,
    }))
    setSimResult('')
    setSetupModal(true)
  }

  async function sendSimulatedReading(event: FormEvent) {
    event.preventDefault()
    if (!selected) return
    if (!simForm.apiKey.trim()) {
      setSimResult('Vui lòng nhập X-Device-Key của thiết bị này.')
      return
    }
    setSimBusy(true)
    setSimResult('')
    try {
      const payload: Record<string, unknown> = {
        deviceCode: selected.deviceCode,
        messageId: `web-sim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        measuredAtUtc: new Date().toISOString(),
      }
      if (simForm.temperatureC !== '') payload.temperatureC = Number(simForm.temperatureC)
      if (simForm.airHumidityPercent !== '') payload.airHumidityPercent = Number(simForm.airHumidityPercent)
      if (simForm.soilMoisturePercent !== '') payload.soilMoisturePercent = Number(simForm.soilMoisturePercent)
      if (simForm.pH !== '') payload.pH = Number(simForm.pH)
      if (simForm.lightLux !== '') payload.lightLux = Number(simForm.lightLux)

      await api.post('/iot/readings', payload, {
        headers: { 'X-Device-Key': simForm.apiKey.trim() },
      })
      setSessionKeys(prev => ({ ...prev, [selected.id]: simForm.apiKey.trim() }))
      setSimResult('Đã gửi mẫu thành công! Dữ liệu, biểu đồ và trạng thái tưới sẽ tự động cập nhật.')
      await Promise.all([load(), loadTelemetry(selected.id, bucket, rangeDays, true)])
    } catch (e) {
      setSimResult(`Gửi thất bại: ${errorMessage(e)}`)
    } finally {
      setSimBusy(false)
    }
  }

  const onlineDevicesCount = devices.filter(item => isDeviceOnline(item, nowMs)).length
  const activeDevicesCount = devices.filter(item => item.isActive).length
  const selectedOnline = isDeviceOnline(selected, nowMs)
  const cooldownUntilMs = selected?.pumpNextAllowedAtUtc ? toDate(selected.pumpNextAllowedAtUtc).getTime() : 0
  const inCooldown = cooldownUntilMs > nowMs
  const cooldownLeftSec = inCooldown ? Math.ceil((cooldownUntilMs - nowMs) / 1000) : 0
  const manualStartBlockReason = !selected
    ? ''
    : !selected.isActive
      ? 'Thiết bị đã bị thu hồi.'
      : selected.pumpEmergencyStopped
        ? 'Đang ở trạng thái Dừng khẩn cấp.'
        : !selectedOnline
          ? 'Thiết bị chưa gửi tín hiệu trong 3 phút gần nhất (chặn bật bơm để an toàn).'
          : inCooldown
            ? `Bơm đang trong thời gian nghỉ (còn ${cooldownLeftSec} giây).`
            : ''

  const visibleRules = useMemo(() => {
    if (ruleScope === 'field' && selected) {
      return rules.filter(item => item.fieldId === selected.fieldId)
    }
    return rules
  }, [rules, ruleScope, selected])

  const activeAlerts = useMemo(() => {
    const unresolved = alerts.filter(item => item.status !== 'Resolved')
    if (selected) {
      const forSelected = unresolved.filter(item => item.sensorDeviceId === selected.id || item.fieldId === selected.fieldId)
      if (forSelected.length) return forSelected.slice(0, 6)
    }
    return unresolved.slice(0, 6)
  }, [alerts, selected])

  const realtimeLabel =
    realtimeStatus === 'connected'
      ? t('Realtime đang kết nối')
      : realtimeStatus === 'reconnecting'
        ? t('Đang kết nối lại…')
        : realtimeStatus === 'connecting'
          ? t('Đang kết nối realtime…')
          : t('Mất kết nối realtime')

  if (loading && !devices.length) return <Loading />

  return (
    <div className="sensors-page">
      <PageHeading
        eyebrow={t('GIÁM SÁT & ĐIỀU KHIỂN IOT')}
        title={t('Trạm cảm biến')}
        description={t('Theo dõi số đo thời gian thực, điều khiển tưới an toàn, cấu hình ngưỡng cảnh báo và kết nối thiết bị ESP32.')}
        action={
          <div className="heading-actions">
            {selected && (
              <Button
                variant="secondary"
                onClick={() =>
                  void downloadBlob(
                    `/reports/sensors/${selected.id}/export?days=${rangeDays}`,
                    `SmartFarm_IoT_${selected.deviceCode}.xlsx`,
                  ).catch(e => setError(errorMessage(e)))
                }
              >
                <FileSpreadsheet size={15} />
                {tr('Xuất Excel', 'Export Excel')}
              </Button>
            )}
            {selected && (
              <Button variant="secondary" onClick={() => openSetupModal(selected)}>
                <Terminal size={15} />
                {t('Kết nối & Test ESP32')}
              </Button>
            )}
            {canCreateRule && (
              <Button variant="secondary" onClick={openCreateRuleModal} disabled={!fields.length}>
                <Activity size={15} />
                {t('Cài ngưỡng')}
              </Button>
            )}
            {isAdmin && (
              <Button onClick={() => { setFieldId(String(fields[0]?.id ?? '')); setDeviceModal(true) }} disabled={!fields.length}>
                <Plus size={16} />
                {t('Cấp thiết bị')}
              </Button>
            )}
          </div>
        }
      />

      {error && (
        <div className="notice notice-error">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Đóng thông báo lỗi">
            <X size={15} />
          </button>
        </div>
      )}

      {success && (
        <div className="notice iot-notice-success">
          <CheckCircle2 size={16} />
          <span>{success}</span>
          <button onClick={() => setSuccess('')} aria-label="Đóng thông báo">
            <X size={15} />
          </button>
        </div>
      )}

      <div className="sensor-overview">
        <div className="sensor-overview-icon">
          <Cpu size={21} />
        </div>
        <div>
          <span>{t('TỔNG THIẾT BỊ')}</span>
          <strong>
            {devices.length} <small>({activeDevicesCount} {tr('đang kích hoạt', 'active')})</small>
          </strong>
        </div>
        <i className="overview-separator" />
        <div className="sensor-overview-icon connected">
          <Signal size={20} />
        </div>
        <div>
          <span>{t('TRỰC TUYẾN (≤ 3 PHÚT)')}</span>
          <strong>
            {onlineDevicesCount} <small>{t('thiết bị')}</small>
          </strong>
        </div>
        <i className="overview-separator" />
        <div className="sensor-overview-icon iot-alert-icon">
          <BellRing size={19} />
        </div>
        <div>
          <span>{t('CẢNH BÁO CHƯA XỬ LÝ')}</span>
          <strong>
            {alerts.filter(item => item.status !== 'Resolved').length} <small>{t('cảnh báo')}</small>
          </strong>
        </div>
        <div className="overview-right">
          <span className={`realtime-indicator iot-realtime-pill ${realtimeStatus}`} role="status" aria-live="polite">
            <i />
            {realtimeLabel}
          </span>
        </div>
      </div>

      {selected && (
        <div className="iot-kpi-grid">
          {metrics.map(item => {
            const rawVal = latestReading?.[item.latestField]
            const hasVal = rawVal != null && Number.isFinite(Number(rawVal))
            const isSelected = metricKey === item.key
            return (
              <button
                key={item.key}
                type="button"
                className={`iot-kpi-card ${isSelected ? 'active' : ''}`}
                onClick={() => setMetricKey(item.key)}
              >
                <div className="iot-kpi-top">
                  <span style={{ color: item.color }}>{metricIcon(item.key)}</span>
                  <small>{t(item.label)}</small>
                </div>
                <strong>
                  {hasVal ? Number(rawVal).toFixed(item.key === 'LightLux' ? 0 : 1) : '—'}
                  <span>{item.unit}</span>
                </strong>
                <em className="iot-kpi-sub">
                  {latestReading ? formatRelativeTime(latestReading.measuredAtUtc, nowMs) : t('Chưa có số đo')}
                </em>
              </button>
            )
          })}
        </div>
      )}

      <div className="sensor-layout">
        <section className="panel sensor-chart-panel">
          <div className="panel-heading sensor-chart-heading">
            <div>
              <span className="panel-kicker">{selected?.name ?? t('CHỌN THIẾT BỊ')}</span>
              <h3>
                {t(selectedMetric.label)} <small>{selectedMetric.unit}</small>
              </h3>
            </div>
            <div className="chart-controls">
              <label className="select-wrap">
                <select value={deviceId ?? ''} onChange={e => setDeviceId(Number(e.target.value))}>
                  <option value="" disabled>
                    {t('Chọn thiết bị')}
                  </option>
                  {devices.map(item => {
                    const f = fields.find(field => field.id === item.fieldId)
                    return (
                      <option key={item.id} value={item.id}>
                        {item.name} {f ? `· ${f.name}` : ''} {!item.isActive ? '(Đã thu hồi)' : ''}
                      </option>
                    )
                  })}
                </select>
              </label>
              <button
                className="icon-button"
                onClick={() => void loadTelemetry(deviceId, bucket, rangeDays)}
                title="Làm mới dữ liệu"
              >
                <RefreshCw size={15} />
              </button>
            </div>
          </div>

          <div className="metric-tabs">
            {metrics.map(item => (
              <button
                className={metricKey === item.key ? 'selected' : ''}
                key={item.key}
                onClick={() => setMetricKey(item.key)}
              >
                {metricIcon(item.key)}
                {t(item.label)}
              </button>
            ))}
          </div>

          {chartLoading ? (
            <Loading />
          ) : chartData.length ? (
            <div className="sensor-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 15, right: 14, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="metricFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={selectedMetric.color} stopOpacity={0.22} />
                      <stop offset="100%" stopColor={selectedMetric.color} stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#e9eee7" vertical={false} />
                  <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: '#9aa39a', fontSize: 10 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9aa39a', fontSize: 10 }} />
                  <Tooltip
                    formatter={value => [`${Number(value).toFixed(1)} ${selectedMetric.unit}`, selectedMetric.label]}
                    contentStyle={{ border: '1px solid #e8ece6', borderRadius: 10, fontSize: 12 }}
                  />
                  <Area
                    type="monotone"
                    dataKey={selectedMetric.field}
                    stroke={selectedMetric.color}
                    strokeWidth={2.4}
                    fill="url(#metricFill)"
                    connectNulls
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="sensor-empty">
              <Empty
                title={devices.length ? `Chưa có số đo trong ${rangeDays} ngày qua` : 'Chưa có thiết bị cảm biến'}
                detail={
                  devices.length
                    ? 'Bấm "Kết nối & Test ESP32" ở góc trên để sao chép cấu hình mạch hoặc gửi thử một mẫu đo ngay.'
                    : isAdmin
                      ? 'Bấm "Cấp thiết bị" để tạo mã thiết bị và khóa X-Device-Key cho thửa ruộng.'
                      : 'Liên hệ quản trị viên để cấp thiết bị cảm biến cho thửa ruộng của bạn.'
                }
              />
            </div>
          )}

          <div className="sensor-chart-bottom">
            <div className="iot-range-group">
              <span>{t('Khoảng thời gian:')}</span>
              {([1, 7, 30] as const).map(days => (
                <button
                  key={days}
                  type="button"
                  className={rangeDays === days ? 'active' : ''}
                  onClick={() => setRangeDays(days)}
                >
                  {days === 1 ? t('24 giờ') : t(`${days} ngày`)}
                </button>
              ))}
            </div>
            <div>
              <button className={bucket === 'hour' ? 'active' : ''} onClick={() => setBucket('hour')}>
                {t('Theo giờ')}
              </button>
              <button className={bucket === 'day' ? 'active' : ''} onClick={() => setBucket('day')}>
                {t('Theo ngày')}
              </button>
            </div>
          </div>
        </section>

        <section className="panel selected-device-panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">{t('THIẾT BỊ ĐANG CHỌN')}</span>
              <h3>{t('Thông tin & Trạng thái')}</h3>
            </div>
            <Wifi size={18} className="muted-icon" />
          </div>

          {selected ? (
            <>
              <div className="device-identity">
                <span className="device-identity-icon">
                  <Cpu size={21} />
                </span>
                <div className="iot-identity-copy">
                  <strong>{selected.name}</strong>
                  <button
                    type="button"
                    className="iot-code-chip"
                    onClick={() => void copyText('code', selected.deviceCode)}
                    title="Sao chép mã thiết bị"
                  >
                    <code>{selected.deviceCode}</code>
                    {copiedId === 'code' ? <Check size={12} /> : <Clipboard size={12} />}
                  </button>
                </div>
              </div>

              <div className="device-status-card">
                <span className={`connection-icon ${selectedOnline ? 'on' : 'off'}`}>
                  <Signal size={16} />
                </span>
                <div>
                  <b>
                    {!selected.isActive
                      ? t('Đã thu hồi')
                      : selectedOnline
                        ? t('Đang trực tuyến')
                        : selected.lastSeenAt
                          ? t('Chờ tín hiệu (> 3 phút)')
                          : t('Chưa gửi dữ liệu')}
                  </b>
                  <small>
                    {selected.lastSeenAt
                      ? `${formatRelativeTime(selected.lastSeenAt, nowMs)} · ${toDate(selected.lastSeenAt).toLocaleString('vi-VN')}`
                      : 'Cấu hình ESP32 hoặc gửi mẫu thử để bắt đầu'}
                  </small>
                </div>
                <i className={`connection-dot ${selectedOnline ? '' : 'off'}`} />
              </div>

              <div className="device-info-lines">
                <div>
                  <span>{t('Thửa ruộng')}</span>
                  <b>{selectedField?.name ?? `#${selected.fieldId}`}</b>
                </div>
                <div>
                  <span>{t('Nông trại')}</span>
                  <b>{selectedFarm?.name ?? '—'}</b>
                </div>
                <div>
                  <span>{t('Ngày cấp')}</span>
                  <b>{toDate(selected.createdAt).toLocaleDateString(locale)}</b>
                </div>
              </div>

              <div className="device-actions iot-device-actions">
                <Button variant="secondary" onClick={() => openSetupModal(selected)}>
                  <Terminal size={14} />
                  {t('Kết nối / Test')}
                </Button>
                {isAdmin && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setRenameValue(selected.name)
                      setRenameModal(true)
                    }}
                  >
                    <Pencil size={14} />
                    {t('Đổi tên')}
                  </Button>
                )}
                {isAdmin && selected.isActive && (
                  <>
                    <Button variant="secondary" onClick={() => void deviceAction(selected, 'rotate-key')}>
                      <RefreshCw size={14} />
                      {t('Cấp lại khóa')}
                    </Button>
                    <Button
                      variant="quiet"
                      onClick={() => {
                        if (window.confirm(tr('Thu hồi khóa của thiết bị này? Dữ liệu lịch sử vẫn được giữ lại.', 'Revoke this device key? Telemetry history will be retained.'))) {
                          void deviceAction(selected, 'revoke')
                        }
                      }}
                    >
                      <X size={14} />
                      {t('Thu hồi')}
                    </Button>
                  </>
                )}
              </div>
            </>
          ) : (
            <Empty
              title="Chưa có thiết bị"
              detail={
                isAdmin
                  ? 'Bấm "Cấp thiết bị" để tạo cảm biến mới cho một thửa ruộng.'
                  : 'Quản trị viên sẽ cấp thiết bị cảm biến cho thửa ruộng của bạn.'
              }
            />
          )}
        </section>
      </div>

      {selected && (
        <section className="panel rules-panel iot-irrigation-panel">
          <div className="panel-heading iot-irrigation-head">
            <div>
              <span className="panel-kicker">{t('ĐIỀU KHIỂN TƯỚI TIÊU')}</span>
              <div className="iot-pump-title-row">
                <h3>
                  {selected.pumpEmergencyStopped
                    ? t('Đang dừng khẩn cấp')
                    : selected.pumpDesiredOn
                      ? t('Máy bơm đang bật')
                      : t('Máy bơm đang tắt')}
                </h3>
                <span
                  className={`iot-pump-badge ${
                    selected.pumpEmergencyStopped ? 'danger' : selected.pumpDesiredOn ? 'on' : 'off'
                  }`}
                >
                  <Power size={12} />
                  {selected.pumpEmergencyStopped ? 'EMERGENCY STOP' : selected.pumpDesiredOn ? 'PUMP ON' : 'PUMP OFF'}
                </span>
              </div>
            </div>
            <div className="iot-mode-segment" role="group" aria-label={t('ĐIỀU KHIỂN TƯỚI TIÊU')}>
              {(
                [
                  ['Manual', t('Thủ công')],
                  ['Automatic', t('Tự động')],
                  ['Smart', t('Thông minh')],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  disabled={!canControlIrrigation}
                  className={irrigationForm.mode === value ? 'active' : ''}
                  onClick={() => setIrrigationForm(prev => ({ ...prev, mode: value }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <p className="iot-mode-help">
            {modeDescription(irrigationForm.mode, Number(irrigationForm.threshold) || selected.soilMoistureStartThresholdPercent)}
          </p>

          <form onSubmit={saveIrrigation}>
            <div className="iot-irrigation-grid">
              <FieldLabel label={t('Độ ẩm đất bật bơm (%)')}>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  disabled={!canControlIrrigation}
                  value={irrigationForm.threshold}
                  onChange={e => setIrrigationForm(prev => ({ ...prev, threshold: e.target.value }))}
                />
              </FieldLabel>
              <FieldLabel label={t('Chạy tối đa (giây · 10–1800)')}>
                <input
                  type="number"
                  min={10}
                  max={1800}
                  step={10}
                  disabled={!canControlIrrigation}
                  value={irrigationForm.maxRun}
                  onChange={e => setIrrigationForm(prev => ({ ...prev, maxRun: e.target.value }))}
                />
              </FieldLabel>
              <FieldLabel label={t('Thời gian nghỉ (giây · 30–86400)')}>
                <input
                  type="number"
                  min={30}
                  max={86400}
                  step={30}
                  disabled={!canControlIrrigation}
                  value={irrigationForm.cooldown}
                  onChange={e => setIrrigationForm(prev => ({ ...prev, cooldown: e.target.value }))}
                />
              </FieldLabel>
            </div>

            {selected.pumpLastReason && (
              <div className="iot-pump-reason">
                <Activity size={14} />
                <span>
                  Trạng thái gần nhất: <b>{selected.pumpLastReason}</b>
                  {selected.pumpStateChangedAtUtc ? ` (${formatRelativeTime(selected.pumpStateChangedAtUtc, nowMs)})` : ''}
                </span>
              </div>
            )}

            {canControlIrrigation && (
              <div className="iot-irrigation-actions">
                <Button type="submit" variant="secondary" disabled={!irrigationDirty || irrigationSaving}>
                  <Save size={14} />
                  {irrigationSaving ? t('Đang lưu...') : irrigationDirty ? t('Lưu cấu hình tưới') : t('Đã đồng bộ cấu hình')}
                </Button>

                {selected.irrigationMode === 'Manual' && (
                  <Button
                    type="button"
                    disabled={selected.pumpDesiredOn ? !selected.isActive : Boolean(manualStartBlockReason)}
                    onClick={() => void pumpAction(selected.pumpDesiredOn ? 'stop' : 'start')}
                  >
                    <Power size={14} />
                    {selected.pumpDesiredOn ? t('Tắt máy bơm') : t('Bật máy bơm')}
                  </Button>
                )}

                {selected.pumpEmergencyStopped ? (
                  <Button type="button" variant="secondary" onClick={() => void pumpAction('reset-emergency-stop')}>
                    <Play size={14} />
                    {t('Bỏ dừng khẩn cấp')}
                  </Button>
                ) : (
                  <Button type="button" variant="quiet" onClick={() => void pumpAction('emergency-stop')}>
                    <ShieldAlert size={14} />
                    {t('Dừng khẩn cấp')}
                  </Button>
                )}
              </div>
            )}

            {selected.irrigationMode === 'Manual' && !selected.pumpDesiredOn && manualStartBlockReason && (
              <p className="iot-safety-hint">
                <AlertTriangle size={13} />
                {manualStartBlockReason}
              </p>
            )}
          </form>

          {canControlIrrigation && (
            <div className="iot-schedule-section">
              <div className="iot-schedule-head">
                <div>
                  <h4>
                    <Clock size={15} />
                    {tr('Lịch tưới tự động theo khung giờ (Smart Rain/Soil Skip)', 'Scheduled Irrigation (Smart Rain/Soil Skip)')}
                  </h4>
                  <small>
                    {tr(
                      'Tự động bật bơm theo giờ Việt Nam (GMT+7); tự bỏ qua nếu đất đã đủ ẩm hoặc dự báo xác suất mưa cao.',
                      'Auto-starts pump on Vietnam time (GMT+7); automatically skips when soil is moist or rain is forecast.',
                    )}
                  </small>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setScheduleForm({
                      name: tr('Tưới sáng tự động', 'Morning auto-watering'),
                      startTimeLocal: '06:00',
                      days: [1, 2, 3, 4, 5, 6, 7],
                      durationSeconds: '300',
                      maxSoilMoisturePercent: '60',
                      skipIfRainProbabilityAtLeast: '60',
                    })
                    setScheduleModal(true)
                  }}
                >
                  <Plus size={14} />
                  {tr('Thêm lịch tưới', 'Add schedule')}
                </Button>
              </div>

              {schedules.length > 0 ? (
                <div className="iot-schedule-list">
                  {schedules.map(item => {
                    const dayNames = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
                    const activeDays = item.daysOfWeek
                      .split(',')
                      .map(n => dayNames[Number(n) - 1])
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <div className={`iot-schedule-row ${item.isEnabled ? '' : 'disabled'}`} key={item.id}>
                        <span className="iot-schedule-time">{item.startTimeLocal}</span>
                        <div className="iot-schedule-copy">
                          <strong>{item.name}</strong>
                          <small>
                            {activeDays} · {item.durationSeconds}s
                            {item.maxSoilMoisturePercent != null && ` · ${tr('Bỏ qua nếu đất ≥', 'Skip if soil ≥')} ${item.maxSoilMoisturePercent}%`}
                            {item.skipIfRainProbabilityAtLeast != null && ` · ${tr('Bỏ qua nếu mưa ≥', 'Skip if rain ≥')} ${item.skipIfRainProbabilityAtLeast}%`}
                          </small>
                          {item.lastRunStatus && (
                            <span className="iot-schedule-status">
                              <CloudRain size={12} />
                              {item.lastTriggeredDateLocal ? `[${item.lastTriggeredDateLocal}] ` : ''}
                              {item.lastRunStatus}
                            </span>
                          )}
                        </div>
                        <div className="iot-schedule-controls">
                          <button
                            type="button"
                            className={`switch ${item.isEnabled ? 'on' : ''}`}
                            aria-label="Toggle schedule"
                            onClick={() => void toggleSchedule(item)}
                          >
                            <i />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            title={tr('Xóa lịch tưới', 'Delete schedule')}
                            onClick={() => void deleteSchedule(item)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="iot-schedule-empty">
                  {tr('Chưa có lịch hẹn giờ tưới cho thiết bị này. Bấm "Thêm lịch tưới" để cấu hình khung giờ tự động.', 'No irrigation schedules for this device yet. Click "Add schedule" to configure automated watering.')}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {activeAlerts.length > 0 && (
        <section className="panel rules-panel">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">CẢNH BÁO TỨC THÌ</span>
              <h3>
                Cảnh báo đang mở <span className="rule-count">{activeAlerts.length}</span>
              </h3>
            </div>
          </div>
          <div className="rules-list">
            {activeAlerts.map(item => {
              const alertField = fields.find(f => f.id === item.fieldId)
              const alertDevice = devices.find(d => d.id === item.sensorDeviceId)
              return (
                <div className="rule-row iot-alert-row" key={item.id}>
                  <span className={`rule-symbol ${item.severity === 'Urgent' ? 'iot-urgent-symbol' : ''}`}>
                    <AlertTriangle size={15} />
                  </span>
                  <div className="rule-copy">
                    <strong>{item.message}</strong>
                    <small>
                      {alertDevice?.name ?? `Thiết bị #${item.sensorDeviceId}`} · {alertField?.name ?? `Thửa #${item.fieldId}`} ·{' '}
                      {formatRelativeTime(item.triggeredAtUtc, nowMs)}
                    </small>
                  </div>
                  <span className={`pill ${item.severity.toLowerCase()}`}>
                    {item.severity === 'Urgent' ? 'Khẩn cấp' : 'Thông thường'}
                  </span>
                  <div className="iot-alert-actions">
                    {canUpdateAlert && item.status === 'New' && (
                      <Button variant="secondary" onClick={() => void handleAlertAction(item.id, 'seen')}>
                        Đã xem
                      </Button>
                    )}
                    {isAdmin && (
                      <Button variant="quiet" onClick={() => void handleAlertAction(item.id, 'resolve')}>
                        Xử lý xong
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section className="panel rules-panel">
        <div className="panel-heading iot-rules-head">
          <div>
            <span className="panel-kicker">{t('TỰ ĐỘNG GIÁM SÁT')}</span>
            <h3>
              {t('Ngưỡng cảnh báo')} <span className="rule-count">{visibleRules.length}</span>
            </h3>
          </div>
          <div className="heading-actions">
            {selected && (
              <div className="iot-mode-segment">
                <button type="button" className={ruleScope === 'field' ? 'active' : ''} onClick={() => setRuleScope('field')}>
                  {t('Thửa đang chọn')}
                </button>
                <button type="button" className={ruleScope === 'all' ? 'active' : ''} onClick={() => setRuleScope('all')}>
                  {t('Tất cả')} ({rules.length})
                </button>
              </div>
            )}
            {canCreateRule && (
              <Button variant="secondary" onClick={openCreateRuleModal} disabled={!fields.length}>
                <Plus size={14} />
                {t('Thêm ngưỡng')}
              </Button>
            )}
          </div>
        </div>

        {visibleRules.length ? (
          <div className="rules-list">
            {visibleRules.map(item => {
              const unit = metricUnit(item.metric)
              const f = fields.find(field => field.id === item.fieldId)
              const fm = farms.find(farm => farm.id === f?.farmId)
              return (
                <div className="rule-row" key={item.id}>
                  <span className="rule-symbol">
                    <Activity size={15} />
                  </span>
                  <div className="rule-copy">
                    <strong>{metricName(item.metric)}</strong>
                    <small>
                      {f ? `${f.name}${fm ? ` · ${fm.name}` : ''}` : `Thửa #${item.fieldId}`} · {item.consecutiveReadings} lần liên tiếp · nghỉ {item.cooldownMinutes} phút
                    </small>
                  </div>
                  <div className="rule-condition">
                    {item.lowerThreshold != null && (
                      <span>
                        <ArrowDown size={13} /> Dưới {item.lowerThreshold} {unit}
                      </span>
                    )}
                    {item.upperThreshold != null && (
                      <span>
                        <ArrowUp size={13} /> Trên {item.upperThreshold} {unit}
                      </span>
                    )}
                  </div>
                  <span className={`pill ${item.severity.toLowerCase()}`}>
                    {item.severity === 'Urgent' ? 'Khẩn cấp' : 'Thông thường'}
                  </span>
                  {canUpdateRule && (
                    <>
                      <button
                        type="button"
                        className="icon-button"
                        title="Sửa ngưỡng"
                        onClick={() => openEditRuleModal(item)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className={`switch ${item.isEnabled ? 'on' : ''}`}
                        aria-label="Bật hoặc tắt ngưỡng"
                        onClick={() => void toggleRule(item)}
                      >
                        <i />
                      </button>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <Empty
            title="Chưa cấu hình ngưỡng"
            detail={
              ruleScope === 'field' && rules.length
                ? 'Thửa ruộng này chưa có ngưỡng nào. Chuyển sang "Tất cả" hoặc bấm "Thêm ngưỡng".'
                : 'Tạo ngưỡng để nhận cảnh báo tức thì khi thông số vượt giới hạn.'
            }
          />
        )}

        <p className="sensor-note">
          <Activity size={14} />
          Hỗ trợ đồng bộ 5 chỉ số môi trường (Nhiệt độ, Độ ẩm KK, Độ ẩm đất, pH, Ánh sáng) và cảnh báo mất tín hiệu thiết bị.
        </p>
      </section>

      {deviceModal && (
        <Modal
          title="Cấp thiết bị cảm biến"
          onClose={() => setDeviceModal(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeviceModal(false)}>
                Hủy
              </Button>
              <Button type="submit" form="device-form" disabled={busy}>
                {busy ? 'Đang cấp...' : 'Cấp thiết bị'}
              </Button>
            </>
          }
        >
          <form id="device-form" className="resource-form" onSubmit={createDevice}>
            <FieldLabel label="Tên thiết bị">
              <input
                required
                maxLength={100}
                value={deviceName}
                onChange={e => setDeviceName(e.target.value)}
                placeholder="Ví dụ: ESP32 Nhà kính 01"
              />
            </FieldLabel>
            <FieldLabel label="Thửa ruộng">
              <select required value={fieldId} onChange={e => setFieldId(e.target.value)}>
                <option value="">Chọn thửa ruộng</option>
                {fields.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {farms.find(farm => farm.id === item.farmId)?.name ?? `Nông trại #${item.farmId}`}
                  </option>
                ))}
              </select>
            </FieldLabel>
          </form>
        </Modal>
      )}

      {renameModal && selected && (
        <Modal
          title="Đổi tên thiết bị"
          onClose={() => setRenameModal(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRenameModal(false)}>
                Hủy
              </Button>
              <Button type="submit" form="rename-form" disabled={busy}>
                {busy ? 'Đang lưu...' : 'Lưu tên mới'}
              </Button>
            </>
          }
        >
          <form id="rename-form" className="resource-form" onSubmit={renameDevice}>
            <FieldLabel label="Tên thiết bị mới">
              <input required maxLength={100} value={renameValue} onChange={e => setRenameValue(e.target.value)} />
            </FieldLabel>
          </form>
        </Modal>
      )}

      {ruleModal && (
        <Modal
          title={editingRule ? `Sửa ngưỡng · ${metricName(editingRule.metric)}` : 'Cấu hình ngưỡng cảnh báo'}
          onClose={() => {
            setRuleModal(false)
            setEditingRule(null)
          }}
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setRuleModal(false)
                  setEditingRule(null)
                }}
              >
                Hủy
              </Button>
              <Button type="submit" form="rule-form" disabled={busy}>
                {busy ? 'Đang lưu...' : editingRule ? 'Cập nhật ngưỡng' : 'Lưu ngưỡng'}
              </Button>
            </>
          }
        >
          <form id="rule-form" className="resource-form" onSubmit={saveRule}>
            <FieldLabel label="Thửa ruộng">
              <select
                required
                disabled={Boolean(editingRule)}
                value={ruleForm.fieldId}
                onChange={e => setRuleForm({ ...ruleForm, fieldId: e.target.value })}
              >
                <option value="">Chọn thửa ruộng</option>
                {fields.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {farms.find(farm => farm.id === item.farmId)?.name ?? `Nông trại #${item.farmId}`}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Chỉ số">
              <select
                disabled={Boolean(editingRule)}
                value={ruleForm.metric}
                onChange={e => setRuleForm({ ...ruleForm, metric: e.target.value, lower: '' })}
              >
                {[
                  ['Temperature', 'Nhiệt độ (°C)'],
                  ['AirHumidity', 'Độ ẩm không khí (%)'],
                  ['SoilMoisture', 'Độ ẩm đất (%)'],
                  ['PH', 'Độ pH'],
                  ['LightLux', 'Ánh sáng (lux)'],
                  ['DeviceOffline', 'Mất tín hiệu (phút)'],
                ].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </FieldLabel>
            {ruleForm.metric !== 'DeviceOffline' && (
              <FieldLabel label="Ngưỡng dưới">
                <input
                  type="number"
                  step="0.1"
                  value={ruleForm.lower}
                  onChange={e => setRuleForm({ ...ruleForm, lower: e.target.value })}
                  placeholder="Không bắt buộc"
                />
              </FieldLabel>
            )}
            <FieldLabel label={ruleForm.metric === 'DeviceOffline' ? 'Không có tín hiệu quá (phút)' : 'Ngưỡng trên'}>
              <input
                type="number"
                step="0.1"
                required={ruleForm.metric === 'DeviceOffline'}
                value={ruleForm.upper}
                onChange={e => setRuleForm({ ...ruleForm, upper: e.target.value })}
                placeholder={ruleForm.metric === 'DeviceOffline' ? 'Ví dụ: 15' : 'Không bắt buộc'}
              />
            </FieldLabel>
            <div className="form-two">
              <FieldLabel label="Số lần liên tiếp (1–10)">
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={ruleForm.consecutive}
                  onChange={e => setRuleForm({ ...ruleForm, consecutive: Number(e.target.value) })}
                />
              </FieldLabel>
              <FieldLabel label="Mức độ">
                <select value={ruleForm.severity} onChange={e => setRuleForm({ ...ruleForm, severity: e.target.value })}>
                  <option value="Normal">Thông thường</option>
                  <option value="Urgent">Khẩn cấp</option>
                </select>
              </FieldLabel>
            </div>
            <FieldLabel label="Thời gian nghỉ lặp lại cảnh báo (phút · 1–1440)">
              <input
                type="number"
                min={1}
                max={1440}
                value={ruleForm.cooldownMinutes}
                onChange={e => setRuleForm({ ...ruleForm, cooldownMinutes: Number(e.target.value) })}
              />
            </FieldLabel>
          </form>
        </Modal>
      )}

      {provisionedSecret && (
        <Modal
          title="Khóa thiết bị mới"
          onClose={() => setProvisionedSecret(null)}
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  const current = provisionedSecret
                  setProvisionedSecret(null)
                  openSetupModal(current.device, current.apiKey)
                }}
              >
                <Send size={14} />
                Gửi mẫu thử ngay
              </Button>
              <Button onClick={() => setProvisionedSecret(null)}>Đã lưu xong</Button>
            </>
          }
        >
          <div className="secret-notice">
            <AlertTriangle size={20} />
            <div>
              <strong>Lưu khóa này ngay bây giờ</strong>
              <p>Khóa X-Device-Key chỉ hiển thị một lần. Dán vào file secrets.h của ESP32 và giữ ở nơi an toàn.</p>
            </div>
          </div>
          <div className="secret-key">
            <code>{provisionedSecret.apiKey}</code>
            <button type="button" onClick={() => void copyText('secret', provisionedSecret.apiKey)}>
              {copiedId === 'secret' ? <Check size={15} /> : <Clipboard size={15} />}
              {copiedId === 'secret' ? 'Đã chép' : 'Sao chép khóa'}
            </button>
          </div>
          <div className="iot-snippet-box">
            <div className="iot-snippet-head">
              <span>Cấu hình sẵn cho Firmware/SmartFarmESP32/secrets.h</span>
              <button
                type="button"
                onClick={() =>
                  void copyText('secrets-h', buildSecretsSnippet(provisionedSecret.device, provisionedSecret.apiKey))
                }
              >
                {copiedId === 'secrets-h' ? <Check size={13} /> : <Clipboard size={13} />}
                {copiedId === 'secrets-h' ? 'Đã chép' : 'Sao chép secrets.h'}
              </button>
            </div>
            <pre>{buildSecretsSnippet(provisionedSecret.device, provisionedSecret.apiKey)}</pre>
          </div>
        </Modal>
      )}

      {setupModal && selected && (
        <Modal
          title={`Kết nối & Kiểm thử · ${selected.name}`}
          onClose={() => setSetupModal(false)}
          footer={
            <Button variant="secondary" onClick={() => setSetupModal(false)}>
              Đóng
            </Button>
          }
        >
          <div className="iot-setup-modal">
            <div className="iot-snippet-box">
              <div className="iot-snippet-head">
                <span>1. Cấu hình nạp ESP32 (secrets.h)</span>
                <button
                  type="button"
                  onClick={() => void copyText('setup-secrets', buildSecretsSnippet(selected, simForm.apiKey || sessionKeys[selected.id]))}
                >
                  {copiedId === 'setup-secrets' ? <Check size={13} /> : <Clipboard size={13} />}
                  {copiedId === 'setup-secrets' ? 'Đã chép' : 'Sao chép'}
                </button>
              </div>
              <pre>{buildSecretsSnippet(selected, simForm.apiKey || sessionKeys[selected.id])}</pre>
            </div>

            <form className="iot-sim-form" onSubmit={sendSimulatedReading}>
              <div className="iot-sim-head">
                <strong>2. Gửi mẫu đo thử nghiệm trực tiếp từ trình duyệt</strong>
                <small>
                  Gọi thẳng <code>POST /api/iot/readings</code> để kiểm tra biểu đồ realtime, cảnh báo và tưới tự động mà không cần cắm mạch thật.
                </small>
              </div>
              <FieldLabel label="X-Device-Key của thiết bị">
                <input
                  required
                  value={simForm.apiKey}
                  onChange={e => setSimForm(prev => ({ ...prev, apiKey: e.target.value }))}
                  placeholder="Dán khóa nhận được khi cấp thiết bị (hoặc bấm Cấp lại khóa)"
                />
              </FieldLabel>
              <div className="iot-sim-grid">
                <FieldLabel label="Nhiệt độ (°C)">
                  <input
                    type="number"
                    step="0.1"
                    value={simForm.temperatureC}
                    onChange={e => setSimForm(prev => ({ ...prev, temperatureC: e.target.value }))}
                  />
                </FieldLabel>
                <FieldLabel label="Độ ẩm KK (%)">
                  <input
                    type="number"
                    step="0.1"
                    value={simForm.airHumidityPercent}
                    onChange={e => setSimForm(prev => ({ ...prev, airHumidityPercent: e.target.value }))}
                  />
                </FieldLabel>
                <FieldLabel label="Độ ẩm đất (%)">
                  <input
                    type="number"
                    step="0.1"
                    value={simForm.soilMoisturePercent}
                    onChange={e => setSimForm(prev => ({ ...prev, soilMoisturePercent: e.target.value }))}
                  />
                </FieldLabel>
                <FieldLabel label="Độ pH">
                  <input
                    type="number"
                    step="0.1"
                    value={simForm.pH}
                    onChange={e => setSimForm(prev => ({ ...prev, pH: e.target.value }))}
                  />
                </FieldLabel>
                <FieldLabel label="Ánh sáng (lux)">
                  <input
                    type="number"
                    step="1"
                    value={simForm.lightLux}
                    onChange={e => setSimForm(prev => ({ ...prev, lightLux: e.target.value }))}
                  />
                </FieldLabel>
              </div>
              {simResult && <p className="iot-sim-result">{simResult}</p>}
              <div className="iot-sim-actions">
                <Button type="submit" disabled={simBusy || !selected.isActive}>
                  <Send size={14} />
                  {simBusy ? 'Đang gửi...' : 'Gửi mẫu thử lên hệ thống'}
                </Button>
              </div>
            </form>

            {mqttStatus && (
              <div className="iot-mqtt-box">
                <div className="iot-mqtt-head">
                  <strong>
                    <Radio size={15} />
                    {tr('3. Kết nối MQTT Broker (Pub/Sub 2 chiều)', '3. MQTT Broker (Bidirectional Pub/Sub)')}
                  </strong>
                  <span className={`pill ${mqttStatus.connected ? 'active' : mqttStatus.configured ? 'pending' : 'neutral'}`}>
                    {mqttStatus.connected
                      ? tr('Đang kết nối', 'Connected')
                      : mqttStatus.configured
                        ? tr('Đang chờ kết nối', 'Connecting')
                        : tr('Chế độ chờ (HTTP sẵn sàng)', 'Standby (HTTP active)')}
                  </span>
                </div>
                <div className="iot-mqtt-topics">
                  <div>
                    <small>{tr('Topic gửi dữ liệu cảm biến (ESP32 → Server)', 'Telemetry topic (ESP32 → Server)')}</small>
                    <code>{`${mqttStatus.topicPrefix}/${selected.deviceCode}/telemetry`}</code>
                  </div>
                  <div>
                    <small>{tr('Topic nhận lệnh bơm tức thì (Server → ESP32)', 'Pump command topic (Server → ESP32)')}</small>
                    <code>{`${mqttStatus.topicPrefix}/${selected.deviceCode}/pump`}</code>
                  </div>
                </div>
                {mqttStatus.broker ? (
                  <small className="iot-mqtt-hint">Broker: <code>{mqttStatus.broker}</code></small>
                ) : (
                  mqttStatus.hint && <small className="iot-mqtt-hint">{mqttStatus.hint}</small>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {scheduleModal && selected && (
        <Modal
          title={tr(`Thêm lịch tưới · ${selected.name}`, `New Irrigation Schedule · ${selected.name}`)}
          onClose={() => setScheduleModal(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setScheduleModal(false)}>
                {tr('Hủy', 'Cancel')}
              </Button>
              <Button type="submit" form="schedule-form" disabled={busy}>
                {busy ? tr('Đang lưu...', 'Saving...') : tr('Lưu lịch tưới', 'Save schedule')}
              </Button>
            </>
          }
        >
          <form id="schedule-form" className="resource-form" onSubmit={saveSchedule}>
            <FieldLabel label={tr('Tên lịch tưới', 'Schedule name')}>
              <input
                required
                maxLength={100}
                value={scheduleForm.name}
                onChange={e => setScheduleForm(prev => ({ ...prev, name: e.target.value }))}
              />
            </FieldLabel>
            <div className="form-two">
              <FieldLabel label={tr('Giờ bắt đầu (GMT+7)', 'Start time (GMT+7)')}>
                <input
                  required
                  type="time"
                  value={scheduleForm.startTimeLocal}
                  onChange={e => setScheduleForm(prev => ({ ...prev, startTimeLocal: e.target.value }))}
                />
              </FieldLabel>
              <FieldLabel label={tr('Thời gian tưới (giây · 10–1800)', 'Duration (sec · 10–1800)')}>
                <input
                  required
                  type="number"
                  min={10}
                  max={1800}
                  step={10}
                  value={scheduleForm.durationSeconds}
                  onChange={e => setScheduleForm(prev => ({ ...prev, durationSeconds: e.target.value }))}
                />
              </FieldLabel>
            </div>
            <FieldLabel label={tr('Các ngày trong tuần', 'Days of week')}>
              <div className="iot-day-pills">
                {[
                  [1, 'T2'],
                  [2, 'T3'],
                  [3, 'T4'],
                  [4, 'T5'],
                  [5, 'T6'],
                  [6, 'T7'],
                  [7, 'CN'],
                ].map(([day, label]) => {
                  const num = Number(day)
                  const active = scheduleForm.days.includes(num)
                  return (
                    <button
                      type="button"
                      key={num}
                      className={`iot-day-pill ${active ? 'active' : ''}`}
                      onClick={() =>
                        setScheduleForm(prev => ({
                          ...prev,
                          days: active ? prev.days.filter(d => d !== num) : [...prev.days, num],
                        }))
                      }
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </FieldLabel>
            <div className="form-two">
              <FieldLabel label={tr('Bỏ qua nếu độ ẩm đất ≥ (%)', 'Skip if soil moisture ≥ (%)')}>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={scheduleForm.maxSoilMoisturePercent}
                  onChange={e => setScheduleForm(prev => ({ ...prev, maxSoilMoisturePercent: e.target.value }))}
                  placeholder="60"
                />
              </FieldLabel>
              <FieldLabel label={tr('Bỏ qua nếu xác suất mưa ≥ (%)', 'Skip if rain probability ≥ (%)')}>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={scheduleForm.skipIfRainProbabilityAtLeast}
                  onChange={e => setScheduleForm(prev => ({ ...prev, skipIfRainProbabilityAtLeast: e.target.value }))}
                  placeholder="60"
                />
              </FieldLabel>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
