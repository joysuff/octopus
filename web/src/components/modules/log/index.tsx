import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Logs } from 'lucide-react';
import { useTranslations } from 'use-intl';
import { logEntryFromLive, logEntryFromRecord, useLogs, useLogSummary, useRequestLogs, type LogEntry, type LogQuery } from '@/api/log';
import { cn } from '@/lib/utils';
import { LogCard } from './Item';
import { LogFilters } from './filters';
import { DEFAULT_LOG_FILTER, toLogQuery, type LogFilterState } from './filter-state';
import { LogSummaryPanel } from './summary';

// PAGE_SIZE 固定每页条数, 便于页码与总数直接换算。
const PAGE_SIZE = 20;

// useDebouncedValue 在指定延迟后才提交新值, 避免关键字输入逐字触发查询。
function useDebouncedValue<T>(value: T, delay: number) {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = window.setTimeout(() => setDebounced(value), delay);
        return () => window.clearTimeout(timer);
    }, [value, delay]);
    return debounced;
}

// Log 展示实时进行中的请求, 并按条件分页查询持久化日志与调用数据汇总。
export function Log() {
    const t = useTranslations('log');
    const [filter, setFilter] = useState<LogFilterState>(DEFAULT_LOG_FILTER);
    const [page, setPage] = useState(1);
    const [manualRefreshing, setManualRefreshing] = useState(false);
    const { logs: liveStates, error: liveError } = useLogs();

    // 关键字延迟提交, 其余筛选条件即时生效。
    const debouncedKeyword = useDebouncedValue(filter.keyword, 350);
    const baseQuery = useMemo<Omit<LogQuery, 'page' | 'page_size'>>(
        () => toLogQuery({ ...filter, keyword: debouncedKeyword }),
        [filter, debouncedKeyword]
    );

    // 筛选条件变化后回到第一页, 否则可能停留在超出结果集的页码上。
    const handleFilterChange = (next: LogFilterState) => {
        setFilter(next);
        setPage(1);
    };

    // 只有进行中的请求需要实时展示; 已结束的记录由持久化日志提供。
    const liveLogs = useMemo<LogEntry[]>(
        () => liveStates
            .filter((item) => item.status === 'running' || item.status === 'committed')
            .map(logEntryFromLive),
        [liveStates]
    );

    const listQuery = useMemo<LogQuery>(() => ({ ...baseQuery, page, page_size: PAGE_SIZE }), [baseQuery, page]);
    const { data: list, isFetching, error, refetch } = useRequestLogs(listQuery, liveLogs.length > 0);
    const { data: summary, isFetching: summaryFetching, refetch: refetchSummary } = useLogSummary(baseQuery, liveLogs.length > 0);

    const total = list?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const items = useMemo(() => (list?.items ?? []).map(logEntryFromRecord), [list]);

    // 刷新同时重取列表与汇总, 保持两处口径一致; 轮询刷新不驱动按钮转圈。
    const handleRefresh = async () => {
        setManualRefreshing(true);
        try {
            await Promise.all([refetch(), refetchSummary()]);
        } finally {
            setManualRefreshing(false);
        }
    };

    return (
        <div className="flex h-full min-h-0 flex-col gap-3">
            <div className="shrink-0">
                <LogFilters
                    value={filter}
                    onChange={handleFilterChange}
                    onRefresh={handleRefresh}
                    refreshing={manualRefreshing}
                    total={total}
                />
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pb-4">
                <LogSummaryPanel summary={summary} loading={summaryFetching} />

                {liveLogs.length > 0 && (
                    <section className="space-y-2">
                        <h2 className="flex items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
                            <Loader2 className="size-3.5 animate-spin" />
                            {t('list.live', { count: liveLogs.length })}
                        </h2>
                        <div className="space-y-3">
                            {liveLogs.map((log) => <LogCard key={`live-${log.id}`} log={log} />)}
                        </div>
                    </section>
                )}

                <section className="space-y-2">
                    <h2 className="flex items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
                        <Logs className="size-3.5" />
                        {t('list.history')}
                        {isFetching && <Loader2 className="size-3 animate-spin" />}
                    </h2>

                    {liveError && (
                        <div className="px-1 text-xs text-destructive">{t('list.disconnected')}</div>
                    )}

                    {error ? (
                        <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-border bg-card py-12 text-sm text-destructive">
                            <span>{t('list.failed')}</span>
                            <span className="text-xs text-muted-foreground">{error.message}</span>
                        </div>
                    ) : items.length === 0 ? (
                        <div className={cn(
                            'flex flex-col items-center justify-center gap-2 rounded-3xl border border-border bg-card py-12 text-sm text-muted-foreground',
                            isFetching && 'opacity-60'
                        )}>
                            {isFetching ? <Loader2 className="size-5 animate-spin" /> : <Logs className="size-6" />}
                            <span>{t('list.empty')}</span>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {items.map((log) => <LogCard key={`log-${log.logId}`} log={log} />)}
                        </div>
                    )}

                    {totalPages > 1 && (
                        <div className="flex items-center justify-center gap-3 pt-1 text-xs text-muted-foreground">
                            <button
                                type="button"
                                onClick={() => setPage((current) => Math.max(1, current - 1))}
                                disabled={page <= 1 || isFetching}
                                aria-label={t('list.prev')}
                                className="flex size-7 items-center justify-center rounded-lg border border-border/70 transition-colors hover:text-foreground disabled:opacity-40"
                            >
                                <ChevronLeft className="size-4" />
                            </button>
                            <span className="tabular-nums">{t('list.page', { page, total: totalPages })}</span>
                            <button
                                type="button"
                                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                                disabled={page >= totalPages || isFetching}
                                aria-label={t('list.next')}
                                className="flex size-7 items-center justify-center rounded-lg border border-border/70 transition-colors hover:text-foreground disabled:opacity-40"
                            >
                                <ChevronRight className="size-4" />
                            </button>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
