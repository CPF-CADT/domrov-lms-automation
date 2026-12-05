import { errorDetails } from '@/utils/error';
import {
    useState,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    type ReactNode,
} from 'react';
import authService from '@/services/authService';
import userService from '@/services/userService';
import { STORAGE_KEYS, storage } from '@/lib/Storage';
import AppLoadingScreen from '@/components/feedback/AppLoadingScreen';

import { AuthContext, type IUser } from './authState';

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<IUser | null>(null);
    const [token, setToken] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);

    const tokenRef = useRef<string | null>(token);
    useEffect(() => {
        tokenRef.current = token;
    }, [token]);

    const handleLogout = useCallback(() => {
        if (tokenRef.current) {
            authService.logout().catch(() => {
                // Ignore errors during logout
            });
        }
        setToken(null);
        setUser(null);
        storage.remove(STORAGE_KEYS.token);
        storage.remove(STORAGE_KEYS.user);
    }, []);

    const refreshProfile = useCallback(async (): Promise<void> => {
        try {
            const userResponse = await userService.getMyProfile();
            // Backend returns user data directly, not wrapped in { data: ... }
            const userData = userResponse;
            setUser(userData);
            storage.setJson(STORAGE_KEYS.user, userData);
        } catch (error) {
            console.error('Failed to fetch profile:', error);
            handleLogout();
        }
    }, [handleLogout]);

    // Initialize auth on mount
    useEffect(() => {
        (async () => {
            try {
                // Try to restore from localStorage
                const storedToken = storage.get(STORAGE_KEYS.token);
                const storedUser = storage.get(STORAGE_KEYS.user);

                if (storedToken && storedUser) {
                    setToken(storedToken);
                    setUser(JSON.parse(storedUser));
                    // Verify token is still valid
                    await refreshProfile();
                }
            } catch {
                handleLogout();
            } finally {
                setIsLoading(false);
            }
        })();

        // Listen for storage changes (e.g., from OAuth callback)
        const handleStorageChange = (e: StorageEvent) => {
            if (e.key === 'token' && e.newValue) {
                console.log('Token updated from OAuth callback');
                setToken(e.newValue);
                // Fetch user profile when token is set via OAuth
                (async () => {
                    try {
                        const userResponse = await userService.getMyProfile();
                        const userData = userResponse;
                        setUser(userData);
                        storage.setJson(STORAGE_KEYS.user, userData);
                    } catch (error) {
                        console.error('Failed to fetch profile after OAuth:', error);
                    }
                })();
            } else if (e.key === 'token' && !e.newValue) {
                // Token was cleared
                handleLogout();
            }
        };

        window.addEventListener('storage', handleStorageChange);
        return () => window.removeEventListener('storage', handleStorageChange);
    }, [handleLogout, refreshProfile]);

    const handleLogin = useCallback(async (credentials: {
        email: string;
        password: string;
    }) => {
        try {
            const loginRes = await authService.login(credentials);
            // Extract accessToken from response.data or root
            const accessToken = loginRes.accessToken;
            if (!accessToken) {
                throw new Error('Login failed.');
            }
            setToken(accessToken);
            storage.set(STORAGE_KEYS.token, accessToken);
            // Fetch user info after login
            try {
                const userRes = await userService.getMyProfile();
                // Backend returns user data directly, not wrapped in { data: ... }
                const userData = userRes;
                setUser(userData);
                storage.setJson(STORAGE_KEYS.user, userData);
            } catch (error) {
                console.error('Failed to fetch user profile after login:', error);
                // Still keep the token even if profile fetch fails
                setUser(null);
                storage.remove(STORAGE_KEYS.user);
            }
        } catch (error: unknown) {
            // Expose error to login page
            throw new Error(errorDetails(error)?.message || 'Login failed');
        }
    }, []);

    const value = useMemo(
        () => ({
            user,
            login: handleLogin,
            logout: handleLogout,
            isAuthenticated: !!token,
            isLoading,
            token,
        }),
        [user, token, isLoading, handleLogin, handleLogout]
    );

    return (
        <AuthContext.Provider value={value}>
            {!isLoading ? (
                children
            ) : <AppLoadingScreen variant="app" />}
        </AuthContext.Provider>
    );
}
