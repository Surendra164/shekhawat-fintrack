import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCurrentUser, loginRequest } from '../services/authService.js';
import { clearAccessToken, getAccessToken, setAccessToken } from '../utils/authToken.js';

const AuthContext = createContext(null);

function selectCurrentUser(user) {
  return user ? {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    status: user.status
  } : null;
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState(null);
  const [authStatus, setAuthStatus] = useState('loading');
  const [isLoading, setIsLoading] = useState(true);
  const initialization = useRef(null);
  const loginInFlight = useRef(null);

  useEffect(() => {
    let isActive = true;
    if (!initialization.current) {
      initialization.current = (async () => {
        if (!getAccessToken()) return null;
        try {
          return selectCurrentUser(await getCurrentUser());
        } catch (error) {
          if (error.response?.status === 401) clearAccessToken();
          return null;
        }
      })();
    }

    initialization.current.then((user) => {
      if (!isActive) return;
      setCurrentUser(user);
      setAuthStatus(user ? 'authenticated' : 'unauthenticated');
      setIsLoading(false);
    });

    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    const onSessionExpired = () => {
      clearAccessToken();
      setCurrentUser(null);
      setAuthStatus('unauthenticated');
      setIsLoading(false);
    };
    window.addEventListener('fintrack:session-expired', onSessionExpired);
    return () => window.removeEventListener('fintrack:session-expired', onSessionExpired);
  }, []);

  const login = useCallback(async (credentials) => {
    if (loginInFlight.current) return loginInFlight.current;
    setIsLoading(true);
    const operation = (async () => {
      try {
        const result = await loginRequest(credentials);
        setAccessToken(result.token);
        const user = selectCurrentUser(await getCurrentUser());
        setCurrentUser(user);
        setAuthStatus('authenticated');
        return user;
      } catch (error) {
        clearAccessToken();
        setCurrentUser(null);
        setAuthStatus('unauthenticated');
        throw error;
      } finally {
        loginInFlight.current = null;
        setIsLoading(false);
      }
    })();
    loginInFlight.current = operation;
    return operation;
  }, []);

  const logout = useCallback(() => {
    clearAccessToken();
    setCurrentUser(null);
    setAuthStatus('unauthenticated');
    setIsLoading(false);
    navigate('/login', { replace: true });
  }, [navigate]);

  const value = useMemo(() => ({
    currentUser,
    authStatus,
    isLoading,
    login,
    logout
  }), [currentUser, authStatus, isLoading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider.');
  return context;
}
