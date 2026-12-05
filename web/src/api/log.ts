import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { apiRequest } from './client';

// RequestState 表示 Relay 请求的实时状态。
export type RequestState = 'running' | 'committed' | 'success' | 'failed' | 'canceled';

// RelayUsage 保存请求结束后确认的统一 Token 用量。
export interface RelayUsage {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    prompt_tokens_details: {
        cached_tokens: number;
        write_cached_tokens?: number;
    } | null;
}

// RelayLogOverview 是请求状态流发送的完整进程内请求状态。
export interface RelayLogOverview {
    id: number;
    status: RequestState;
    started_at: string;
    duration: number;
    first_token_duration: number;
    stream_duration: number;
    response_duration: number;
    model: string;
    reasoning_effort: string;
    protocol: number;
    group_id: number;
    api_key_name: string;
    usage: RelayUsage;
    output_chars: number;
    round: number;
    round_started_at: string;
    target_channel_key: string; // 本轮选中的渠道名称和 Key 名称, 以空格分隔。
    target_model: string;
    target_protocol: number;
    sending: boolean;
    error?: string;
}

// RequestLogRecord 是持久化日志的一行, 与后端 model.RequestLog 对齐。
// 字段是平铺的 token 与耗时, 与实时状态流的分组形状不同, 由 logEntryFromRecord 统一成界面用的形状。
export interface RequestLogRecord {
    id: number;
    request_id: number;
    status: RequestState;
    started_at: string;
    duration: number;
    first_token_duration: number;
    stream_duration: number;
    response_duration: number;
    model: string;
    reasoning_effort: string;
    protocol: number;
    group_id: number;
    api_key_id: number;
    api_key_name: string;
    prompt_tokens: number;
    completion_tokens: number;
    cached_tokens: number;
    write_cached_tokens: number;
    output_chars: number;
    round: number;
    channel_id: number;
    channel_name: string;
    key_name: string;
    target_channel_key: string;
    target_model: string;
    target_protocol: number;
    error: string;
}

// RequestLogDetail 是单条日志的完整内容, 额外带上请求体与响应体。
export interface RequestLogDetail extends RequestLogRecord {
    request_body: string;
    response_body: string;
}

// LogEntry 是日志卡片消费的统一形状: 前段与实时状态一致, 后段标记数据来源。
export type LogEntry = RelayLogOverview & {
    persisted: boolean; // 为真表示来自数据库, 正文走 /log/detail; 为假表示仍在进程内。
    logId: number; // 数据库主键, 实时记录使用进程内请求 ID 占位。
};

// LogQuery 是列表与汇总共用的筛选条件, 空字段表示不限制。
export interface LogQuery {
    start_at?: number;
    end_at?: number;
    status?: string;
    model?: string;
    channel?: string;
    api_key_id?: number;
    keyword?: string;
    page?: number;
    page_size?: number;
}

// LogListResult 是日志列表的一页。
export interface LogListResult {
    items: RequestLogRecord[];
    total: number;
    page: number;
    page_size: number;
}

// LogBucket 是按模型或渠道聚合的一组调用数据。
export interface LogBucket {
    name: string;
    requests: number;
    success: number;
    failed: number;
    input: number;
    cached: number;
    output: number;
    wait_time: number;
}

// LogDayPoint 是按天聚合的一个点。
export interface LogDayPoint {
    date: string;
    requests: number;
    success: number;
    failed: number;
    input: number;
    output: number;
    wait_time: number;
}

// LogSummary 是筛选条件下的调用数据汇总。
export interface LogSummary {
    requests: number;
    success: number;
    failed: number;
    canceled: number;
    input_token: number;
    cached_token: number;
    output_token: number;
    wait_time: number;
    avg_wait_time: number;
    first_token_time: number;
    channel_count: number;
    model_count: number;
    first_started_at: number;
    last_started_at: number;
    by_model: LogBucket[];
    by_channel: LogBucket[];
    by_day: LogDayPoint[];
}

// LogStorage 描述持久化日志的存量情况。
export interface LogStorage {
    total: number;
    oldest_at: number;
    newest_at: number;
    retention: number;
}

// logEntryFromRecord 把持久化记录转换成卡片可直接渲染的形状。
export function logEntryFromRecord(record: RequestLogRecord): LogEntry {
    return {
        id: record.request_id,
        status: record.status,
        started_at: record.started_at,
        duration: record.duration,
        first_token_duration: record.first_token_duration,
        stream_duration: record.stream_duration,
        response_duration: record.response_duration,
        model: record.model,
        reasoning_effort: record.reasoning_effort,
        protocol: record.protocol,
        group_id: record.group_id,
        api_key_name: record.api_key_name,
        usage: {
            prompt_tokens: record.prompt_tokens,
            completion_tokens: record.completion_tokens,
            total_tokens: record.prompt_tokens + record.completion_tokens,
            prompt_tokens_details: {
                cached_tokens: record.cached_tokens,
                write_cached_tokens: record.write_cached_tokens,
            },
        },
        output_chars: record.output_chars,
        round: record.round,
        round_started_at: record.started_at,
        target_channel_key: record.target_channel_key,
        target_model: record.target_model,
        target_protocol: record.target_protocol,
        sending: false,
        error: record.error,
        persisted: true,
        logId: record.id,
    };
}

// logEntryFromLive 把实时状态补上来源标记, 正文走进程内接口。
export function logEntryFromLive(state: RelayLogOverview): LogEntry {
    return { ...state, persisted: false, logId: state.id };
}

// logQueryString 把筛选条件序列化为查询串, 空值不参与请求。
export function logQueryString(query: LogQuery): string {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
        if (value === undefined || value === '' || value === 0) return;
        params.set(key, String(value));
    });
    return params.toString();
}

// useClearLogs 清空已完成的内存日志与全部持久化日志。
export function useClearLogs() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: () => apiRequest<{ deleted: number }>('/api/v1/log/clear', { method: 'DELETE' }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['logs'] });
        },
    });
}

// useCleanupLogs 按当前保留天数清理过期日志。
export function useCleanupLogs() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: () => apiRequest<{ deleted: number; retention: number }>('/api/v1/log/cleanup', { method: 'POST' }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: ['logs'] });
        },
    });
}

// useStopRequest 按是否提供轮次参数, 中止单个轮次或整个请求。
export function useStopRequest() {
    return useMutation({
        mutationFn: ({ requestId, round }: { requestId: number; round?: number }) =>
            apiRequest<null>(`/api/v1/log/stop/${requestId}${round === undefined ? '' : `/${round}`}`, { method: 'POST' }),
    });
}

// useLogs 订阅进程内日志概览，并按 RequestID 更新同一条记录。
export function useLogs() {
    const [logs, setLogs] = useState<RelayLogOverview[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        const source = new EventSource('./api/v1/log/overview/stream', { withCredentials: true });

        source.onopen = () => {
            setError(null);
            setIsLoading(false);
        };
        source.addEventListener('log', (event) => {
            let next: RelayLogOverview;
            try {
                next = JSON.parse((event as MessageEvent<string>).data) as RelayLogOverview;
            } catch {
                setError(new Error('Invalid log update'));
                return;
            }
            setIsLoading(false);
            setError(null);
            // 列表始终按 ID 倒序: 命中已有记录时原地替换, 新记录插入到首个更小 ID 之前,
            // 由此避免每条更新重排整个列表, 并保留未变更记录的引用以跳过卡片重渲染。
            setLogs((current) => {
                const index = current.findIndex((item) => item.id === next.id);
                if (index >= 0) {
                    const updated = current.slice();
                    updated[index] = next;
                    return updated;
                }
                const position = current.findIndex((item) => item.id < next.id);
                if (position < 0) return [...current, next];
                return [...current.slice(0, position), next, ...current.slice(position)];
            });
        });
        source.onerror = () => {
            setIsLoading(false);
            setError(new Error('Log stream disconnected'));
        };

        return () => {
            source.close();
        };
    }, []);

    return { logs, isLoading, error };
}

// useRequestLogs 按条件分页查询持久化日志。
// fast 为真时缩短刷新间隔, 使刚结束的请求尽快出现在历史列表里。
export function useRequestLogs(query: LogQuery, fast: boolean) {
    const search = logQueryString(query);
    return useQuery({
        queryKey: ['logs', 'list', search],
        queryFn: () => apiRequest<LogListResult>(`/api/v1/log/list?${search}`),
        placeholderData: keepPreviousData,
        refetchInterval: fast ? 5000 : 20000,
        refetchOnMount: 'always',
    });
}

// useLogSummary 按与列表相同的条件汇总调用数据。
export function useLogSummary(query: LogQuery, fast: boolean) {
    // 汇总与列表共用筛选条件, 但分页参数只影响列表, 这里剔除后再发请求。
    const filters: LogQuery = { ...query };
    delete filters.page;
    delete filters.page_size;
    const search = logQueryString(filters);
    return useQuery({
        queryKey: ['logs', 'summary', search],
        queryFn: () => apiRequest<LogSummary>(`/api/v1/log/summary?${search}`),
        placeholderData: keepPreviousData,
        refetchInterval: fast ? 5000 : 30000,
        refetchOnMount: 'always',
    });
}

// useLogStorage 查询持久化日志的存量与保留天数。
export function useLogStorage() {
    return useQuery({
        queryKey: ['logs', 'storage'],
        queryFn: () => apiRequest<LogStorage>('/api/v1/log/stats'),
        refetchInterval: 60000,
        refetchOnMount: 'always',
    });
}

// useLogDetail 在调用方启用时获取指定持久化日志的完整内容。
export function useLogDetail(id: number | undefined, enabled: boolean) {
    return useQuery({
        queryKey: ['logs', 'detail', id],
        queryFn: () => apiRequest<RequestLogDetail>(`/api/v1/log/detail/${id}`),
        enabled: enabled && id !== undefined,
        staleTime: Infinity,
    });
}

// useLogRequestBody 在调用方启用时按需获取指定实时请求的请求体。
export function useLogRequestBody(id: number, startedAt: string, enabled: boolean) {
    return useQuery({
        queryKey: ['logs', id, startedAt, 'request-body'],
        queryFn: () => apiRequest<string>(`/api/v1/log/request-body/${id}`),
        enabled,
        staleTime: Infinity,
    });
}

// useLogResponseBody 在调用方启用时获取指定实时请求的最终响应体。
export function useLogResponseBody(id: number, startedAt: string, enabled: boolean) {
    return useQuery({
        queryKey: ['logs', id, startedAt, 'response-body'],
        queryFn: () => apiRequest<string>(`/api/v1/log/response-body/${id}`),
        enabled,
        staleTime: Infinity,
    });
}
