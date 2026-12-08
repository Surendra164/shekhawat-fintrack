import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '../components/routes/ProtectedRoute.jsx';
import { RoleBasedRoute } from '../components/routes/RoleBasedRoute.jsx';
import { AppLayout } from '../components/layout/AppLayout.jsx';
import { DesignPreviewPage } from '../pages/DesignPreviewPage.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { AccessDeniedPage } from '../pages/AccessDeniedPage.jsx';
import { NotFoundPage } from '../pages/NotFoundPage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getRoleLandingPath, ROLES } from '../constants/roles.js';
import { AdminDashboardPage } from '../pages/AdminDashboardPage.jsx';
import { ManagerDashboardPage } from '../pages/ManagerDashboardPage.jsx';
import { EmployeeDashboardPage } from '../pages/EmployeeDashboardPage.jsx';
import { ExpenseSubmissionPage } from '../pages/ExpenseSubmissionPage.jsx';
import { MyExpensesPage } from '../pages/MyExpensesPage.jsx';
import { ExpenseDetailsPage } from '../pages/ExpenseDetailsPage.jsx';
import { PendingApprovalsPage } from '../pages/PendingApprovalsPage.jsx';
import { ExpenseReviewPage } from '../pages/ExpenseReviewPage.jsx';
import { ExpenseReportsPage } from '../pages/ExpenseReportsPage.jsx';
import { EmployeeReportsPage } from '../pages/EmployeeReportsPage.jsx';
import { DepartmentReportsPage } from '../pages/DepartmentReportsPage.jsx';
import { PeriodReportsPage } from '../pages/PeriodReportsPage.jsx';
import { FinancialSummaryPage } from '../pages/FinancialSummaryPage.jsx';
import { AIExpenseEstimatorPage } from '../pages/AIExpenseEstimatorPage.jsx';
import { AIExpenseInsightsPage } from '../pages/AIExpenseInsightsPage.jsx';
import { ManagerAISummaryPage } from '../pages/ManagerAISummaryPage.jsx';
import { AdminEmployeesPage } from '../pages/AdminEmployeesPage.jsx';
import { EmployeeAnalyticsPage } from '../pages/EmployeeAnalyticsPage.jsx';
import { AdminSettingsPage } from '../pages/AdminSettingsPage.jsx';
import { HelpCenterPage } from '../pages/HelpCenterPage.jsx';

function RoleDestination({ destinations }) {
  const { currentUser } = useAuth();
  return <Navigate to={destinations[currentUser?.role] || getRoleLandingPath(currentUser?.role)} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/403" element={<AccessDeniedPage />} />
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to="/design-preview" replace />} />
        <Route path="design-preview" element={<DesignPreviewPage />} />
        <Route path="help" element={<HelpCenterPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route element={<RoleBasedRoute allowedRoles={[ROLES.ADMIN]} />}>
            <Route path="admin/dashboard" element={<AdminDashboardPage />} />
            <Route path="admin/employees" element={<AdminEmployeesPage />} />
            <Route path="admin/reports" element={<ExpenseReportsPage basePath="/admin/reports" />} />
            <Route path="admin/reports/employees" element={<EmployeeReportsPage basePath="/admin/reports" />} />
            <Route path="admin/reports/departments" element={<DepartmentReportsPage basePath="/admin/reports" />} />
            <Route path="admin/reports/periods" element={<PeriodReportsPage basePath="/admin/reports" />} />
            <Route path="admin/reports/financial-summary" element={<FinancialSummaryPage basePath="/admin/reports" />} />
            <Route path="admin/settings" element={<AdminSettingsPage />} />
            <Route path="admin/ai-summary" element={<ManagerAISummaryPage />} />
            <Route path="employees" element={<RoleDestination destinations={{ [ROLES.ADMIN]: '/admin/employees' }} />} />
            <Route path="settings" element={<RoleDestination destinations={{ [ROLES.ADMIN]: '/admin/settings' }} />} />
          </Route>
          <Route element={<RoleBasedRoute allowedRoles={[ROLES.MANAGER]} />}>
            <Route path="manager/dashboard" element={<ManagerDashboardPage />} />
            <Route path="manager/review-queue" element={<PendingApprovalsPage />} />
            <Route path="manager/review-queue/:expenseId" element={<ExpenseReviewPage />} />
            <Route path="manager/reports" element={<ExpenseReportsPage basePath="/manager/reports" />} />
            <Route path="manager/reports/employees" element={<EmployeeReportsPage basePath="/manager/reports" />} />
            <Route path="manager/reports/departments" element={<DepartmentReportsPage basePath="/manager/reports" />} />
            <Route path="manager/reports/periods" element={<PeriodReportsPage basePath="/manager/reports" />} />
            <Route path="manager/reports/financial-summary" element={<FinancialSummaryPage basePath="/manager/reports" />} />
            <Route path="manager/ai-summary" element={<ManagerAISummaryPage />} />
          </Route>
          <Route element={<RoleBasedRoute allowedRoles={[ROLES.USER]} />}>
            <Route path="employee/dashboard" element={<EmployeeDashboardPage />} />
            <Route path="employee/analytics" element={<EmployeeAnalyticsPage />} />
            <Route path="employee/expenses/new" element={<ExpenseSubmissionPage />} />
            <Route path="employee/expenses/:id" element={<ExpenseDetailsPage />} />
            <Route path="employee/expenses" element={<MyExpensesPage />} />
            <Route path="employee/review-status" element={<MyExpensesPage />} />
          </Route>
          <Route path="employee/ai-expense-estimator" element={<AIExpenseEstimatorPage />} />
          <Route path="employee/ai-expense-insights" element={<AIExpenseInsightsPage />} />
          <Route path="expenses" element={<RoleDestination destinations={{ [ROLES.ADMIN]: '/admin/dashboard', [ROLES.MANAGER]: '/manager/review-queue', [ROLES.USER]: '/employee/expenses' }} />} />
          <Route element={<RoleBasedRoute allowedRoles={[ROLES.ADMIN, ROLES.MANAGER]} />}>
            <Route path="reports" element={<RoleDestination destinations={{ [ROLES.ADMIN]: '/admin/reports', [ROLES.MANAGER]: '/manager/reports' }} />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
