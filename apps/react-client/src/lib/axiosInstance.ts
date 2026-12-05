import axios, { type AxiosError, type InternalAxiosRequestConfig, type AxiosResponse } from 'axios';
import { STORAGE_KEYS, storage } from '@/lib/Storage';
import { API_BASE_URL } from '@/lib/apiBaseUrl';

const axiosInstance = axios.create({
    baseURL: API_BASE_URL,
    timeout: 30000,
    headers: {
        'Content-Type': 'application/json',
    },
});

axiosInstance.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
        // Let the browser set multipart/form-data with its boundary. Keeping
        // the JSON default here causes Multer to receive no `file` part.
        if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
            if (typeof config.headers.delete === 'function') {
                config.headers.delete('Content-Type');
            } else {
                delete config.headers['Content-Type'];
            }
        }
        const token = storage.get(STORAGE_KEYS.token);
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        // API responses are frequently served with an ETag by the gateway.
        // Browsers then revalidate with `If-None-Match` and expose the 304 as
        // an Axios error without the cached JSON body. That leaves route-level
        // lookups (for example class role resolution) empty and can render a
        // blank page. API GETs must always receive a fresh JSON response.
        if ((config.method ?? 'get').toLowerCase() === 'get') {
            config.params = {
                ...(config.params ?? {}),
                _cacheBust: Date.now(),
            };
            config.headers['Cache-Control'] = 'no-store';
            config.headers.Pragma = 'no-cache';
        }
        return config;
    },
    (error: AxiosError) => Promise.reject(error)
);

axiosInstance.interceptors.response.use(
    (response: AxiosResponse) => response,
    (error: AxiosError<{ message?: string }>) => {
        const message =
            error?.response?.data?.message || error?.message || 'Unknown API error';
        return Promise.reject(new Error(message));
    }
);

export default axiosInstance;
