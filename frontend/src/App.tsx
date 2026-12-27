import { ErrorBoundary } from './components/ErrorBoundary'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from './components'
import { PublicLayout } from './layouts/PublicLayout'
import { AdminLayout, AppLayout } from './layouts/AppLayout'
import Landing from './pages/public/Landing'
import HowItWorks from './pages/public/HowItWorks'
import Security from './pages/public/Security'
import CryptoLab from './pages/public/CryptoLab'
import Privacy from './pages/public/Privacy'
import SharePage from './pages/public/SharePage'
import Login from './pages/auth/Login'
import Signup from './pages/auth/Signup'
import Recover from './pages/auth/Recover'
import MyFiles from './pages/app/MyFiles'
import SharedWithMe from './pages/app/SharedWithMe'
import Links from './pages/app/Links'
import Approvals from './pages/app/Approvals'
import Activity from './pages/app/Activity'
import SecurityCenter from './pages/app/SecurityCenter'
import PrivacyData from './pages/app/PrivacyData'
import Settings from './pages/app/Settings'
import Dashboard from './pages/admin/Dashboard'
import Users from './pages/admin/Users'
import Audit from './pages/admin/Audit'
import AttackLab from './pages/admin/AttackLab'
import NotFound from './pages/NotFound'
import ChangePassword from './pages/app/ChangePassword'
import { VaultProvider } from './vault/VaultContext'
import { RedirectIfUnlocked, RequireVault } from './vault/Guards'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <VaultProvider>
        <BrowserRouter>
          <ErrorBoundary>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route index element={<Landing />} />
              <Route path="how-it-works" element={<HowItWorks />} />
              <Route path="security" element={<Security />} />
              <Route path="crypto-lab" element={<CryptoLab />} />
              <Route path="privacy" element={<Privacy />} />
              <Route path="login" element={<RedirectIfUnlocked><Login /></RedirectIfUnlocked>} />
              <Route path="signup" element={<RedirectIfUnlocked><Signup /></RedirectIfUnlocked>} />
              <Route path="recover" element={<Recover />} />
              <Route path="s/:id" element={<SharePage />} />
              <Route path="*" element={<NotFound />} />
            </Route>
            <Route path="app" element={<RequireVault><AppLayout /></RequireVault>}>
              <Route index element={<MyFiles />} />
              <Route path="shared" element={<SharedWithMe />} />
              <Route path="links" element={<Links />} />
              <Route path="approvals" element={<Approvals />} />
              <Route path="activity" element={<Activity />} />
              <Route path="security" element={<SecurityCenter />} />
              <Route path="privacy" element={<PrivacyData />} />
              <Route path="settings" element={<Settings />} />
              <Route path="change-password" element={<ChangePassword />} />
            </Route>
            <Route path="admin" element={<RequireVault admin><AdminLayout /></RequireVault>}>
              <Route index element={<Dashboard />} />
              <Route path="users" element={<Users />} />
              <Route path="audit" element={<Audit />} />
              <Route path="attack-lab" element={<AttackLab />} />
            </Route>
          </Routes>
          </ErrorBoundary>
        </BrowserRouter>
        </VaultProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
}
