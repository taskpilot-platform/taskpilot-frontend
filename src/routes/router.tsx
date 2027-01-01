// src/routes/index.tsx
import { lazy, Suspense, type ReactElement } from "react";
import { createBrowserRouter } from "react-router-dom";
import { RouteFallback } from "./RouteFallback";

// Import Layouts
import AuthLayout from "@/layouts/AuthLayout";
import MainLayout from "@/layouts/MainLayout";

import { setRedirectLoginHandler } from "@/lib/http";

// Import Guard
import ProtectedRoute from "./ProtectedRoute";
import AdminRoute from "./AdminRoute";
import RootIndexRoute from "./RootIndexRoute";


// Pages are code-split per route so the first load does not download the whole app
// (meeting room / livekit, MediaPipe, markdown renderer, admin screens...).
// Each page is a single shared lazy component so routes that render the same page
// (e.g. /projects/:id and /projects/:id/:tabId) keep their state when navigating between them.
const LoginPage = lazy(() => import("@/pages/LoginPage"));
const RegisterPage = lazy(() => import("@/pages/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("@/pages/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("@/pages/ResetPasswordPage"));
const AuthCallbackPage = lazy(() => import("@/pages/AuthCallbackPage"));
const VerifyEmailPage = lazy(() => import("@/pages/VerifyEmailPage"));
const PasswordSetupPage = lazy(() => import("@/pages/PasswordSetupPage"));
const RestoreAccountPage = lazy(() => import("@/pages/RestoreAccountPage"));
const AcceptInvitationPage = lazy(() => import("@/pages/AcceptInvitationPage"));
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const ProfilePage = lazy(() => import("@/pages/ProfilePage"));
const MySkillsPage = lazy(() => import("@/pages/MySkillsPage"));
const ProjectsPage = lazy(() => import("@/pages/ProjectsPage"));
const ProjectWorkspacePage = lazy(() => import("@/pages/ProjectWorkspacePage"));
const ProjectSettingsPage = lazy(() => import("@/pages/ProjectSettingsPage"));
const TaskDetailPage = lazy(() => import("@/pages/TaskDetailPage"));
const TaskLinkResolverPage = lazy(() => import("@/pages/TaskLinkResolverPage"));
const AdminUsersPage = lazy(() => import("@/pages/AdminUsersPage"));
const AdminGlobalSkillsPage = lazy(() => import("@/pages/AdminGlobalSkillsPage"));
const AdminSettingsPage = lazy(() => import("@/pages/AdminSettingsPage"));
const AdminAdaptivePage = lazy(() => import("@/pages/AdminAdaptivePage"));
const AdminAdaptiveScopePage = lazy(() => import("@/pages/AdminAdaptiveScopePage"));
const AiChatPage = lazy(() => import("@/pages/AiChatPage"));
const NotificationsPage = lazy(() => import("@/pages/NotificationsPage"));
const CommentsPage = lazy(() => import("@/pages/CommentsPage"));
const GlobalChatPage = lazy(() => import("@/pages/GlobalChatPage"));
const GlobalMeetingsPage = lazy(() => import("@/pages/GlobalMeetingsPage"));
const GlobalCalendarPage = lazy(() => import("@/pages/GlobalCalendarPage"));
const LandingPage = lazy(() => import("@/pages/LandingPage"));

const devRoutes = import.meta.env.DEV
  ? [
      {
        path: "/demo-recommendation",
        element: withSuspense(
          (() => {
            const DemoRecommendationCardPage = lazy(
              () => import("@/pages/DemoRecommendationCardPage"),
            );
            return <DemoRecommendationCardPage />;
          })(),
        ),
      },
    ]
  : [];

function withSuspense(page: ReactElement) {
  return <Suspense fallback={<RouteFallback />}>{page}</Suspense>;
}

export const router = createBrowserRouter([
  // 0. Public Landing Page (Truy cập công khai cho quảng bá & SEO)
  {
    path: "/landing",
    element: withSuspense(<LandingPage />),
  },

  // Root path: Khách chưa đăng nhập -> Landing Page (tối ưu SEO); Đã đăng nhập -> Dashboard
  {
    path: "/",
    element: <RootIndexRoute />,
  },

  // 1. Nhóm Auth (Không cần đăng nhập)
  {
    element: <AuthLayout />,
    children: [
      {
        path: "/login",
        element: withSuspense(<LoginPage />),
      },
      {
        path: "/register",
        element: withSuspense(<RegisterPage />),
      },
      {
        path: "/forgot-password",
        element: withSuspense(<ForgotPasswordPage />),
      },
      {
        path: "/reset-password",
        element: withSuspense(<ResetPasswordPage />),
      },
      {
        path: "/auth/callback",
        element: withSuspense(<AuthCallbackPage />),
      },
      {
        path: "/verify-email",
        element: withSuspense(<VerifyEmailPage />),
      },
      {
        path: "/setup-password",
        element: withSuspense(<PasswordSetupPage />),
      },
      {
        path: "/restore-account",
        element: withSuspense(<RestoreAccountPage />),
      },
    ],
  },
  {
    path: "/invitations/accept",
    element: withSuspense(<AcceptInvitationPage />),
  },

  // 2. Nhóm Main (Bắt buộc phải đăng nhập)
  {
    element: (
      <ProtectedRoute>
        <MainLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        path: "/dashboard",
        element: withSuspense(<DashboardPage />),
      },
      {
        path: "/profile",
        element: withSuspense(<ProfilePage />),
      },
      {
        path: "/projects",
        element: withSuspense(<ProjectsPage />),
      },
      {
        path: "/projects/:projectId",
        element: withSuspense(<ProjectWorkspacePage />),
      },
      {
        path: "/projects/:projectId/:tabId",
        element: withSuspense(<ProjectWorkspacePage />),
      },
      {
        path: "/projects/:projectId/settings",
        element: withSuspense(<ProjectSettingsPage />),
      },
      {
        path: "/projects/:projectId/tasks/:taskId",
        element: withSuspense(<TaskDetailPage />),
      },
      {
        path: "/tasks",
        element: withSuspense(<TaskLinkResolverPage />),
      },
      {
        path: "/my-skills",
        element: withSuspense(<MySkillsPage />),
      },
      {
        path: "/notifications",
        element: withSuspense(<NotificationsPage />),
      },
      {
        path: "/notifications/:notificationId",
        element: withSuspense(<NotificationsPage />),
      },
      {
        path: "/comments",
        element: withSuspense(<CommentsPage />),
      },
      // Thêm các route khác của TaskPilot vào đây sau:
      // { path: "/tasks", element: <TasksPage /> },

      {
        path: "/chat",
        element: withSuspense(<GlobalChatPage />),
      },
      {
        path: "/chat/:projectId",
        element: withSuspense(<GlobalChatPage />),
      },
      {
        path: "/meetings",
        element: withSuspense(<GlobalMeetingsPage />),
      },
      {
        path: "/meetings/:projectId",
        element: withSuspense(<GlobalMeetingsPage />),
      },
      {
        path: "/calendar",
        element: withSuspense(<GlobalCalendarPage />),
      },
      {
        path: "/calendar/:projectId",
        element: withSuspense(<GlobalCalendarPage />),
      },
      {
        path: "/copilot",
        element: withSuspense(<AiChatPage />),
      },
      ...devRoutes,

      // Admin
      {
        path: "/admin/users",
        element: (
          <AdminRoute>
            {withSuspense(<AdminUsersPage />)}
          </AdminRoute>
        ),
      },
      {
        path: "/admin/skills",
        element: (
          <AdminRoute>
            {withSuspense(<AdminGlobalSkillsPage />)}
          </AdminRoute>
        ),
      },
      {
        path: "/admin/settings",
        element: (
          <AdminRoute>
            {withSuspense(<AdminSettingsPage />)}
          </AdminRoute>
        ),
      },
      {
        path: "/admin/adaptive",
        element: (
          <AdminRoute>
            {withSuspense(<AdminAdaptivePage />)}
          </AdminRoute>
        ),
      },
      {
        path: "/admin/adaptive/:projectId/:managerId",
        element: (
          <AdminRoute>
            {withSuspense(<AdminAdaptiveScopePage />)}
          </AdminRoute>
        ),
      },
    ],
  },
]);

setRedirectLoginHandler(() => {
  void router.navigate("/login", { replace: true });
});
