import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { AppShell } from './components/AppShell'
import { DashboardPage } from './pages/DashboardPage'
import { FilesPage } from './pages/FilesPage'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { ResourcePage } from './pages/ResourcePage'
import { SensorsPage } from './pages/SensorsPage'
import { SettingsPage } from './pages/SettingsPage'
import { PestIncidentsPage } from './pages/PestIncidentsPage'
import { PlantAssistantPage } from './pages/PlantAssistantPage'
import { WeatherPage } from './pages/WeatherPage'
import { FinancePage } from './pages/FinancePage'
import { TraceHarvestPage } from './pages/TraceHarvestPage'
import { LanguageProvider } from './context/LanguageContext'
import { Loading } from './components/Primitives'

function Protected() {
  const { user, loading } = useAuth()
  if (loading) return <Loading />
  return user ? <AppShell /> : <Navigate to="/login" replace />
}
function Page({ name, permission }: { name: string; permission?: string }) {
  const { user, can } = useAuth()
  if (permission && user?.role !== 'Admin' && !can(permission)) return <Navigate to="/" replace />
  if (name === 'sensors') return <SensorsPage />
  if (name === 'pests') return <PestIncidentsPage />
  if (name === 'files') return <FilesPage />
  if (name === 'weather') return <WeatherPage />
  if (name === 'finance') return <FinancePage />
  return <ResourcePage name={name} />
}
export default function App() {
  return <BrowserRouter><LanguageProvider><AuthProvider><Routes><Route path="/login" element={<LoginPage />} /><Route path="/register" element={<RegisterPage />} /><Route path="/trace/:harvestId" element={<TraceHarvestPage />} /><Route element={<Protected />}><Route index element={<DashboardPage />} /><Route path="settings" element={<SettingsPage />} /><Route path="assistant" element={<PlantAssistantPage />} /><Route path="weather" element={<Page name="weather" permission="Farm.Read" />} /><Route path="farms" element={<Page name="farms" permission="Farm.Read" />} /><Route path="fields" element={<Page name="fields" permission="Field.Read" />} /><Route path="crops" element={<Page name="crops" permission="Crop.Read" />} /><Route path="plantings" element={<Page name="plantings" permission="Planting.Read" />} /><Route path="harvests" element={<Page name="harvests" permission="Harvest.Read" />} /><Route path="finance" element={<Page name="finance" permission="Finance.Read" />} /><Route path="care" element={<Page name="care" permission="CareSchedule.Read" />} /><Route path="pests" element={<Page name="pests" permission="PestIncident.Read" />} /><Route path="sensors" element={<Page name="sensors" permission="SensorDevice.Read" />} /><Route path="alerts" element={<Page name="alerts" permission="Alert.Read" />} /><Route path="users" element={<Page name="users" permission="User.Read" />} /><Route path="audit" element={<Page name="audit" permission="AdminOnly" />} /><Route path="files" element={<Page name="files" />} /></Route><Route path="*" element={<Navigate to="/" replace />} /></Routes></AuthProvider></LanguageProvider></BrowserRouter>
}
