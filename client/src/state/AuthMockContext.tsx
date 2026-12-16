import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { notifications } from '@mantine/notifications';
import {
  mockLoginWithCredentials,
  mockRegisterAccount,
  type AuthActionResult,
  type MockAuthUser,
  type RegisterPayload,
  type StoredMockAccount,
} from '../data/authMockData';
import { createSeedState } from '../data/seedData';
import type { BusyScheduleMap } from '../domain/types';

const AUTH_SESSION_STORAGE_KEY = 'parttime-student-auth-session-v1';
const AUTH_ACCOUNTS_STORAGE_KEY = 'parttime-student-auth-accounts-v1';
const AUTH_PENDING_STORAGE_KEY = 'parttime-student-auth-pending-v1';

interface AuthMockContextValue {
  currentUser: MockAuthUser | null;
  isAuthenticated: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => AuthActionResult;
  register: (payload: RegisterPayload) => AuthActionResult;
  pendingScheduleUser: MockAuthUser | null;
  completeScheduleSetup: (busySchedule: BusyScheduleMap) => void;
  logout: () => void;
}

const AuthMockContext = createContext<AuthMockContextValue | null>(null);

function readStoredUser(): MockAuthUser | null {
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as MockAuthUser;
  } catch {
    return null;
  }
}

function readRegisteredAccounts(): StoredMockAccount[] {
  try {
    const raw = window.localStorage.getItem(AUTH_ACCOUNTS_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw) as StoredMockAccount[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readPendingUser(): MockAuthUser | null {
  try {
    const raw = window.localStorage.getItem(AUTH_PENDING_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as MockAuthUser) : null;
  } catch {
    return null;
  }
}

export function AuthMockProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<MockAuthUser | null>(() => readStoredUser());
  const [registeredAccounts, setRegisteredAccounts] = useState<StoredMockAccount[]>(() =>
    readRegisteredAccounts()
  );
  const [pendingScheduleUser, setPendingScheduleUser] = useState<MockAuthUser | null>(() =>
    readPendingUser()
  );

  const persistSession = useCallback((user: MockAuthUser | null, rememberMe = true) => {
    setCurrentUser(user);
    try {
      if (user && rememberMe) {
        window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(user));
      } else {
        window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      }
    } catch {
      // Bỏ qua lỗi storage trong môi trường sandbox/test
    }
  }, []);

  const login = useCallback(
    (email: string, password: string, rememberMe = true): AuthActionResult => {
      const result = mockLoginWithCredentials(email, password, registeredAccounts);
      if (result.ok && result.user) {
        if (!result.user.scheduleSetupCompleted) {
          setPendingScheduleUser(result.user);
          try {
            window.localStorage.setItem(AUTH_PENDING_STORAGE_KEY, JSON.stringify(result.user));
          } catch {
            // Bỏ qua lỗi storage trong môi trường sandbox/test
          }
          return {
            ok: false,
            message: 'Vui lòng hoàn tất lựa chọn lịch rảnh trước khi truy cập hệ thống.',
          };
        }
        persistSession(result.user, rememberMe);
        notifications.show({
          title: 'Đăng nhập thành công',
          message: result.message ?? `Xin chào ${result.user.fullName}`,
          color: 'success',
        });
      }
      return result;
    },
    [registeredAccounts, persistSession]
  );

  const register = useCallback(
    (payload: RegisterPayload): AuthActionResult => {
      const result = mockRegisterAccount(payload, registeredAccounts);
      if (result.ok && result.user && result.createdAccount) {
        const nextAccounts = [result.createdAccount, ...registeredAccounts];
        setRegisteredAccounts(nextAccounts);
        try {
          window.localStorage.setItem(AUTH_ACCOUNTS_STORAGE_KEY, JSON.stringify(nextAccounts));
        } catch {
          // Bỏ qua lỗi storage trong môi trường sandbox/test
        }
        setPendingScheduleUser(result.user);
        try {
          window.localStorage.setItem(AUTH_PENDING_STORAGE_KEY, JSON.stringify(result.user));
        } catch {
          // Bỏ qua lỗi storage trong môi trường sandbox/test
        }
        notifications.show({
          title: 'Tạo tài khoản thành công',
          message: 'Tiếp theo, hãy chọn lịch rảnh để hoàn tất thiết lập.',
          color: 'brand',
        });
      }
      return result;
    },
    [registeredAccounts, persistSession]
  );

  const completeScheduleSetup = useCallback(
    (busySchedule: BusyScheduleMap) => {
      if (!pendingScheduleUser) {
        return;
      }
      const completedUser: MockAuthUser = {
        ...pendingScheduleUser,
        scheduleSetupCompleted: true,
      };
      const nextAccounts = registeredAccounts.map((account) =>
        account.id === completedUser.id ? { ...account, scheduleSetupCompleted: true } : account
      );
      setRegisteredAccounts(nextAccounts);
      try {
        window.localStorage.setItem(AUTH_ACCOUNTS_STORAGE_KEY, JSON.stringify(nextAccounts));
        window.localStorage.removeItem(AUTH_PENDING_STORAGE_KEY);

        const seed = createSeedState();
        const accountState = {
          ...seed,
          busySchedule,
          profile: {
            ...seed.profile,
            id: completedUser.id,
            fullName: completedUser.fullName,
            university: completedUser.university,
            major: completedUser.major,
            yearLabel: completedUser.yearLabel,
            phone: completedUser.phone,
            email: completedUser.email,
            verifiedStudent: completedUser.verifiedStudent,
            skills: [],
            bio: '',
            reputationPoints: 0,
          },
        };
        window.localStorage.setItem(
          `svjob_state_v1:${encodeURIComponent(completedUser.id)}`,
          JSON.stringify(accountState)
        );
      } catch {
        // Bỏ qua lỗi storage trong môi trường sandbox/test
      }
      setPendingScheduleUser(null);
      persistSession(completedUser, true);
      notifications.show({
        title: 'Đã lưu lịch rảnh',
        message: 'Tài khoản đã sẵn sàng sử dụng.',
        color: 'success',
      });
    },
    [pendingScheduleUser, registeredAccounts, persistSession]
  );

  const logout = useCallback(() => {
    persistSession(null, false);
    notifications.show({
      title: 'Đã đăng xuất',
      message: 'Bạn có thể đăng nhập lại hoặc chuyển sang tài khoản sinh viên khác.',
      color: 'brand',
    });
  }, [persistSession]);

  const value = useMemo<AuthMockContextValue>(
    () => ({
      currentUser,
      isAuthenticated: Boolean(currentUser),
      login,
      register,
      pendingScheduleUser,
      completeScheduleSetup,
      logout,
    }),
    [currentUser, login, register, pendingScheduleUser, completeScheduleSetup, logout]
  );

  return <AuthMockContext.Provider value={value}>{children}</AuthMockContext.Provider>;
}

export function useAuthMock(): AuthMockContextValue {
  const ctx = useContext(AuthMockContext);
  if (!ctx) {
    throw new Error('useAuthMock phải được gọi bên trong AuthMockProvider');
  }
  return ctx;
}

export function useOptionalAuthMock(): AuthMockContextValue | null {
  return useContext(AuthMockContext);
}
