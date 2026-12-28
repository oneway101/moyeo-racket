import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { BottomNav } from './components/BottomNav'
import { AuthProvider, useAuth } from './data/auth'
import { ClubsProvider, useClubs } from './data/clubs'
import { MeetingsProvider } from './data/meetings'
import { VotesProvider } from './data/votes'
import { NotifyProvider } from './data/notify'
import { meetingIdOf } from './data/share'
import { FirstVisitGuide } from './components/FirstVisitGuide'
import { ErrorToast } from './components/ErrorToast'
import { Splash } from './components/Splash'
import { AdminPage } from './pages/AdminPage'
import { GamesPage } from './pages/GamesPage'
import { HomePage } from './pages/HomePage'
import { LinkedMeetingPage } from './pages/LinkedMeetingPage'
import { LoginPage } from './pages/LoginPage'
import { MeetingDetailPage } from './pages/MeetingDetailPage'
import { MyInfoPage } from './pages/MyInfoPage'
import { RecordPage } from './pages/RecordPage'
import { ClubEnterPage } from './pages/club/ClubEnterPage'
import { ClubInvitePage } from './pages/club/ClubInvitePage'
import { ClubJoinPage } from './pages/club/ClubJoinPage'
import { ClubNewPage } from './pages/club/ClubNewPage'
import { ClubPendingPage } from './pages/club/ClubPendingPage'
import { ClubsPage } from './pages/club/ClubsPage'
import { ClubSettingsPage } from './pages/admin/ClubSettingsPage'
import { DrawEditPage } from './pages/admin/DrawEditPage'
import { MeetingFormPage } from './pages/admin/MeetingFormPage'
import { MeetingManagePage } from './pages/admin/MeetingManagePage'
import { MeetingsPage } from './pages/admin/MeetingsPage'
import { MembersPage } from './pages/admin/MembersPage'
import { RegularPage } from './pages/admin/RegularPage'

/** 클럽을 고르거나 가입하는 화면인지. 이 화면들에는 하단 메뉴가 없다 */
function isClubEntryPath(path: string): boolean {
  return path === '/clubs' || path.startsWith('/clubs/') || path.startsWith('/join/')
}

function Screens() {
  const { current, myClubs, loading } = useClubs()
  const { pathname } = useLocation()

  if (loading) return <Splash />

  const entry = isClubEntryPath(pathname)
  // 공유 링크로 처음 온 사람에게는 어느 클럽의 어떤 모임인지 먼저 보여준다
  const linkedId = meetingIdOf(pathname)
  if (!current && linkedId) return <main className="app-main app-main--entry"><LinkedMeetingPage id={linkedId} /></main>
  // 가입이 승인된 클럽이 없으면 클럽 화면으로 보낸다
  if (!current && !entry) return <Navigate to={myClubs.length > 0 ? '/clubs' : '/clubs/enter'} replace />

  const isAdmin = current?.role === 'admin'

  return (
    <>
      <main className={entry ? 'app-main app-main--entry' : 'app-main'}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/me" element={<MyInfoPage />} />
          <Route path="/record" element={<RecordPage key={current?.id} />} />
          <Route path="/meetings/:id" element={<MeetingDetailPage />} />
          <Route path="/meetings/:id/games" element={<GamesPage />} />
          <Route path="/admin" element={isAdmin ? <AdminPage /> : <Navigate to="/" replace />} />
          <Route path="/admin/meetings" element={isAdmin ? <MeetingsPage /> : <Navigate to="/" replace />} />
          <Route path="/admin/meetings/new" element={isAdmin ? <MeetingFormPage key="new" /> : <Navigate to="/" replace />} />
          <Route path="/admin/meetings/:id" element={isAdmin ? <MeetingManagePage /> : <Navigate to="/" replace />} />
          <Route path="/admin/meetings/:id/games" element={isAdmin ? <DrawEditPage /> : <Navigate to="/" replace />} />
          <Route path="/admin/meetings/:id/edit" element={isAdmin ? <MeetingFormPage key="edit" /> : <Navigate to="/" replace />} />
          <Route path="/admin/regular" element={isAdmin ? <RegularPage /> : <Navigate to="/" replace />} />
          <Route path="/admin/regular/:tid/edit" element={isAdmin ? <MeetingFormPage key="regular-edit" /> : <Navigate to="/" replace />} />
          <Route path="/admin/members" element={isAdmin ? <MembersPage /> : <Navigate to="/" replace />} />
          <Route path="/admin/club" element={isAdmin ? <ClubSettingsPage /> : <Navigate to="/" replace />} />
          <Route path="/clubs" element={myClubs.length > 0 ? <ClubsPage /> : <Navigate to="/clubs/enter" replace />} />
          <Route path="/clubs/enter" element={<ClubEnterPage />} />
          <Route path="/clubs/new" element={<ClubNewPage />} />
          <Route path="/clubs/:id/invite" element={<ClubInvitePage />} />
          <Route path="/clubs/:id/pending" element={<ClubPendingPage />} />
          <Route path="/join/:code" element={<ClubJoinPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {!entry && <BottomNav isAdmin={isAdmin} />}
      {/* 첫 접속 안내는 클럽에 들어온 뒤에 보여준다. 가입 화면을 가리지 않으려는 것이다 */}
      {!entry && <FirstVisitGuide />}
    </>
  )
}

/** 로그인 상태에 따라 로그인 화면이나 앱을 보여준다 */
function Gate() {
  const { account, loading } = useAuth()
  if (loading) return <Splash />
  // 로그인 전이거나 아직 실명을 적지 않았으면 로그인 화면만 보인다.
  // 초대 링크(/join/코드)로 들어온 경우 주소는 그대로라서 로그인 뒤 가입 화면으로 이어진다
  if (!account?.name) return <LoginPage />
  return (
    <ClubsProvider key={account.id} myId={account.id} myName={account.name}>
      <MeetingsProvider>
        <VotesProvider>
          <NotifyProvider userId={account.id}>
            <Screens />
          </NotifyProvider>
        </VotesProvider>
      </MeetingsProvider>
    </ClubsProvider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="app">
          <Gate />
          <ErrorToast />
        </div>
      </AuthProvider>
    </BrowserRouter>
  )
}
