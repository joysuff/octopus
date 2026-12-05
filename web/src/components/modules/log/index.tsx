import { useEffect, useMemo, useRef, useState } from 'react';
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
// SETTLE_WINDOW_MS 是已结束但可能尚未落库的请求继续展示的时长。
// 日志落库是攒批异步写入, 结束后立刻查列表时常还查不到, 这段时间用实时数据补位, 避免列表出现空档。
const SETTLE_WINDOW_MS = 10_000;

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

    // 已结束但可能还没出现在历史列表里的实时记录: 补在历史列表最前面, 等落库后由真实记录接管。
    const [settling, setSettling] = useState<LogEntry[]>([]);
    const [pruneTick, setPruneTick] = useState(0);
    const finishedAt = useRef(new Map<number, number>());
    const settlingKey = useRef('');
    // 有补位记录时说明列表可能还没跟上, 用更短的轮询间隔继续对齐。
    const polling = liveLogs.length > 0 || settling.length > 0;

    // 柱状图要补齐到今天, 需要一个"当前时间"; 每分钟刷新一次, 跨零点时时间轴自然延长。
    const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
    useEffect(() => {
        const timer = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 60_000);
        return () => window.clearInterval(timer);
    }, []);

    const listQuery = useMemo<LogQuery>(() => ({ ...baseQuery, page, page_size: PAGE_SIZE }), [baseQuery, page]);
    const { data: list, isFetching, error, refetch } = useRequestLogs(listQuery, polling);
    const { data: summary, isFetching: summaryFetching, refetch: refetchSummary } = useLogSummary(baseQuery, polling);

    // refetch 可能随查询重建, 用 ref 持有以免下面的衔接逻辑反复触发。
    const refetchRef = useRef(refetch);
    const refetchSummaryRef = useRef(refetchSummary);
    const settleRetry = useRef<number | null>(null);
    useEffect(() => {
        refetchRef.current = refetch;
        refetchSummaryRef.current = refetchSummary;
    }, [refetch, refetchSummary]);
    useEffect(() => () => {
        if (settleRetry.current !== null) window.clearTimeout(settleRetry.current);
    }, []);

    useEffect(() => {
        const now = Date.now();
        const next: LogEntry[] = [];
        let justFinished = false;

        for (const state of liveStates) {
            // 仍在进行的请求由实时区展示, 不在此补位。
            if (state.status === 'running' || state.status === 'committed') {
                finishedAt.current.delete(state.id);
                continue;
            }
            let stoppedAt = finishedAt.current.get(state.id);
            if (stoppedAt === undefined) {
                stoppedAt = now;
                finishedAt.current.set(state.id, stoppedAt);
                justFinished = true;
            }
            if (now - stoppedAt < SETTLE_WINDOW_MS) {
                next.push(logEntryFromLive(state));
            }
        }

        // 刚结束就立即取一次列表与汇总, 不必等轮询; 汇总同样刷新, 否则总量与每日柱状图会滞后。
        // 日志落库是攒批异步写入, 第一次刷新常常还没写到库里, 因此 1.5 秒后再补一次。
        if (justFinished) {
            const refresh = () => {
                void refetchRef.current();
                void refetchSummaryRef.current();
            };
            refresh();
            if (settleRetry.current !== null) window.clearTimeout(settleRetry.current);
            settleRetry.current = window.setTimeout(refresh, 1500);
        }

        // 只在补位集合发生变化时更新状态, 避免流式过程中的每个事件都触发列表重渲染。
        const key = next.map((entry) => entry.id).join(',');
        if (key !== settlingKey.current) {
            settlingKey.current = key;
            setSettling(next);
        }

        if (next.length === 0) return;
        // 到最早一条的展示窗口结束时再算一次, 把过期补位清掉。
        const earliest = Math.min(...next.map((entry) => finishedAt.current.get(entry.id) ?? now));
        const timer = window.setTimeout(() => setPruneTick((tick) => tick + 1), Math.max(500, earliest + SETTLE_WINDOW_MS - now));
        return () => window.clearTimeout(timer);
    }, [liveStates, pruneTick]);

    const total = list?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const items = useMemo(() => (list?.items ?? []).map(logEntryFromRecord), [list]);

    // 补位记录一旦在列表里出现就交给列表, 避免同一条请求显示两次。
    const historyItems = useMemo(() => {
        const persistedIds = new Set(items.map((item) => item.id));
        const pending = settling.filter((entry) => !persistedIds.has(entry.id));
        return [...pending, ...items];
    }, [settling, items]);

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
                <LogSummaryPanel summary={summary} loading={summaryFetching} range={{ start_at: baseQuery.start_at, end_at: baseQuery.end_at ?? nowSec }} />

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
                    ) : historyItems.length === 0 ? (
                        <div className={cn(
                            'flex flex-col items-center justify-center gap-2 rounded-3xl border border-border bg-card py-12 text-sm text-muted-foreground',
                            isFetching && 'opacity-60'
                        )}>
                            {isFetching ? <Loader2 className="size-5 animate-spin" /> : <Logs className="size-6" />}
                            <span>{t('list.empty')}</span>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {historyItems.map((log) => <LogCard key={`log-${log.id}`} log={log} />)}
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
