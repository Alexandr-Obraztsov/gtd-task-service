import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from 'react';
import * as authApi from '../api/auth';
import { setSessionExpiredHandler } from '../api/http';

const AuthContext = createContext(null);

const initialState = { status: 'loading', user: null, expired: false };

function reducer(state, action) {
  switch (action.type) {
    case 'authenticated':
      return { status: 'authenticated', user: action.user, expired: false };
    case 'anonymous':
      return { status: 'anonymous', user: null, expired: Boolean(action.expired) };
    case 'user-updated':
      return { ...state, user: action.user };
    default:
      return state;
  }
}

export function AuthProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  useEffect(() => {
    // Неудачный refresh-запрос: сеанс истёк — помечаем это, чтобы /login
    // показал «Сессия истекла. Войдите снова.» вместо молчаливого редиректа.
    setSessionExpiredHandler(() => dispatch({ type: 'anonymous', expired: true }));
    authApi
      .restoreSession()
      .then((user) => dispatch({ type: 'authenticated', user }))
      .catch(() => dispatch({ type: 'anonymous' }));
  }, []);

  const login = useCallback(async (email, password) => {
    const user = await authApi.login(email, password);
    dispatch({ type: 'authenticated', user });
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      dispatch({ type: 'anonymous' });
    }
  }, []);

  // Обновление настроек текущего пользователя: PATCH /auth/me и подстановка
  // свежего публичного пользователя в контекст.
  const updateUser = useCallback(async (patch) => {
    const user = await authApi.updatePreferences(patch);
    dispatch({ type: 'user-updated', user });
    return user;
  }, []);

  const value = useMemo(
    () => ({ ...state, login, register: authApi.register, logout, updateUser }),
    [state, login, logout, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth нужно вызывать внутри <AuthProvider>');
  }
  return value;
}
