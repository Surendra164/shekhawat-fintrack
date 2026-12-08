import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { LoadingIndicator } from '../ui/LoadingIndicator.jsx';

export function ProtectedRoute() {
  const { currentUser, authStatus, isLoading } = useAuth();
  const location = useLocation();

  if (authStatus === 'loading' || isLoading) {
    return <main className="grid min-h-screen place-items-center bg-workspace px-5"><LoadingIndicator label="Checking your access..." /></main>;
  }
  if (authStatus !== 'authenticated' || !currentUser) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <Outlet />;
}
