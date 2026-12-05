import { createContext, useContext } from 'react';

export interface IUser {
    id: number;
    firstName: string;
    lastName?: string;
    email: string;
    gender?: string;
    dob?: Date;
    phoneNumber?: string;
    profilePictureUrl?: string;
    isVerified?: boolean;
    isTwoFactorEnable?: boolean;
    status?: string;
}

interface AuthContextType {
    user: IUser | null;
    login: (credentials: { email: string; password: string }) => Promise<void>;
    logout: () => void;
    isAuthenticated: boolean;
    isLoading: boolean;
    token: string | null;
}

export const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = (): AuthContextType => {
    const context = useContext(AuthContext);
    if (!context)
        throw new Error('useAuth must be used within an AuthProvider');
    return context;
};
