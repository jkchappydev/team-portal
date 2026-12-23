import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./layout/AppLayout";
import { MembersPage } from "./members/MembersPage";
import { AccessLogsPage } from "./admin/AccessLogsPage";
import { DocumentPage } from "./documents/DocumentPage";
import { FilePage } from "./documents/FilePage";
import { SpacePage } from "./documents/SpacePage";
import { TrashPage } from "./documents/TrashPage";
import { FavoritesPage } from "./documents/FavoritesPage";
import { MyWorkPage } from "./weekly/MyWorkPage";
import { WorkStatusPage } from "./workstatus/WorkStatusPage";
import { ContactsPage } from "./contacts/ContactsPage";
import { LaptopsPage } from "./laptops/LaptopsPage";
import { FeedbackPage } from "./feedback/FeedbackPage";
import { FormsPage } from "./forms/FormsPage";
import { MainPage } from "./home/MainPage";
import { MonitoringPage } from "./monitoring/MonitoringPage";
import { WeeklyReportPage } from "./weekly/WeeklyReportPage";
import { MyWeeklyReportPage } from "./weekly/MyWeeklyReportPage";
import { appTheme, colorSchemeManager } from "./theme";
import { Toaster } from "./toast/Toaster";
import { AuthGate, LoginRoute } from "./user/AuthGate";
import { ProfileSetupPreview } from "./user/ProfileSetup";
import { NotFoundPage } from "./layout/NotFoundPage";
import { resetQueriesOnTeamChange } from "./teamScope";
import { installEscBlur } from "./escBlur";
import { preloadEditorFor } from "./documents/editorLoader";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
if (typeof window !== "undefined") {
  resetQueriesOnTeamChange(queryClient);
  installEscBlur();
  preloadEditorFor(window.location.pathname);
}

export default function App() {
  return (
    <MantineProvider theme={appTheme} defaultColorScheme="auto" colorSchemeManager={colorSchemeManager}>
      <QueryClientProvider client={queryClient}>
        {/* 화면 이동은 누른 그 자리에서 바로 그림 (기본값인 낮은 우선순위 전환은 새 화면을 늦게 커밋해서
            사이드바 선택 표시·탭 선택과 본문 등장이 따로 움직였음, 화면 전환 모션은 AppLayout·motion 공통에서 같은 커밋에 시작) */}
        <BrowserRouter useTransitions={false}>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />
            {/* 개발자용 최초 가입 정보 입력 화면 미리보기 (포털 틀 없이 실제 화면 그대로) */}
            <Route path="/preview/profile-setup" element={<AuthGate><ProfileSetupPreview /></AuthGate>} />
            <Route element={<AuthGate><AppLayout /></AuthGate>}>
              {/* 첫 화면은 메인 */}
              <Route path="/" element={<Navigate to="/main" replace />} />
              <Route path="/main" element={<MainPage />} />
              {/* 없는 주소는 404 안내 후 첫 화면으로 */}
              <Route path="*" element={<NotFoundPage />} />
              <Route path="/work-status" element={<WorkStatusPage />} />
              <Route path="/spaces/:spaceId" element={<SpacePage />} />
              <Route path="/documents/:documentId" element={<DocumentPage />} />
              {/* 예전 WBS 주소는 그 일정이 들어 있는 페이지로 이동 */}
              <Route path="/wbs/:documentId" element={<DocumentPage />} />
              <Route path="/files/:documentId" element={<FilePage />} />
              <Route path="/trash" element={<TrashPage />} />
              <Route path="/favorites" element={<FavoritesPage />} />
              <Route path="/my-work" element={<MyWorkPage />} />
              <Route path="/team" element={<MembersPage mode="list" />} />
              <Route path="/contacts" element={<ContactsPage />} />
              <Route path="/laptops" element={<LaptopsPage />} />
              <Route path="/feedback" element={<FeedbackPage />} />
              <Route path="/forms" element={<FormsPage />} />
              <Route path="/monitoring" element={<MonitoringPage />} />
              <Route path="/weekly-report" element={<WeeklyReportPage />} />
              <Route path="/weekly-report/write" element={<MyWeeklyReportPage />} />
              <Route path="/members" element={<MembersPage />} />
              <Route path="/access-logs" element={<AccessLogsPage />} />
              {/* 팀 관리는 부서원 관리에 합쳐짐 (예전 주소로 들어오면 부서원 관리로) */}
              <Route path="/teams" element={<Navigate to="/members" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
        <Toaster />
      </QueryClientProvider>
    </MantineProvider>
  );
}
