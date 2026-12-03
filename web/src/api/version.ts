import { useQuery } from '@tanstack/react-query';
import { apiRequest } from './client';

/**
 * 当前二进制的构建信息
 *
 * 后端: GET /api/v1/version
 */
export interface VersionInfo {
    version: string;
    commit: string;
    build_time: string;
    repo: string;
}

// useVersion 读取后端构建信息, 仅在设置页展示, 不做版本比对。
export function useVersion() {
    return useQuery({
        queryKey: ['version'],
        queryFn: () => apiRequest<VersionInfo>('/api/v1/version'),
        staleTime: Infinity,
    });
}
