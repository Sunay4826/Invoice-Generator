import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import InvoiceDetailsPage from './pages/InvoiceDetailsPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import SignupPage from './pages/SignupPage.jsx';
import TransactionsPage from './pages/TransactionsPage.jsx';
import WalletPage from './pages/WalletPage.jsx';

function ProtectedLayout() {
  const { user, loading } = useAuth();
  if (loading) return <main className="page-shell"><p className="glass-card">Checking session...</p></main>;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />

      <Route element={<ProtectedLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/wallet" element={<WalletPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/invoices/:id" element={<InvoiceDetailsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
