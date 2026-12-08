import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

export function RoleBasedRoute({ allowedRoles }) {
  const { currentUser, authStatus } = useAuth();
  const location = useLocation();

  if (authStatus !== 'authenticated' || !currentUser) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  if (!allowedRoles.includes(currentUser.role)) {
    return <Navigate to="/403" replace state={{ from: location }} />;
  }
  return <Outlet />;
}
