import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { Activity, ArrowDownToLine, ArrowUpFromLine, Clock, Gauge, Percent, Timer, Zap } from 'lucide-react';
import { useTranslations } from 'use-intl';
import type { LogBucket, LogDayPoint, LogSummary } from '@/api/log';
import { formatCount, formatTime, cn } from '@/lib/utils';

// CountParts 是 formatCount/formatTime 的展示部分: 数字与单位分开渲染, 单位用弱化样式。
function CountParts({ metric }: { metric: ReturnType<typeof formatCount> }) {
    return (
        <>
            {metric.formatted.value}
            {metric.formatted.unit && <span className="ml-0.5 text-[0.85em] text-muted-foreground">{metric.formatted.unit}</span>}
        </>
    );
}

// percentParts 把百分比整成与 formatCount 同形的结构, 使统计卡片的渲染分支与计数项一致。
function percentParts(value: number) {
    return { raw: value, formatted: { value: value.toFixed(1), unit: '%' } };
}

// StatTile 是汇总区顶部的一格指标。
function StatTile({ label, value, Icon, iconClassName }: { label: string; value: ReactNode; Icon: typeof Activity; iconClassName: string }) {
    return (
        <div className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-border/60 bg-muted/20 px-3 py-2">
            <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-xl', iconClassName)}>
                <Icon aria-hidden="true" className="size-3.5" />
            </span>
            <span className="flex min-w-0 flex-col">
                <span className="truncate text-[11px] text-muted-foreground">{label}</span>
                <span className="truncate text-sm font-semibold tabular-nums text-card-foreground">{value}</span>
            </span>
        </div>
    );
}

// formatDayLabel 把后端的 20261203 或 2026-12-03 统一成 MM-DD, 供柱状图下方标注日期。
function formatDayLabel(date: string) {
    const digits = date.replace(/-/g, '');
    if (digits.length !== 8) return date;
    return `${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

// dayKey 把本地时间格式化成后端的 20261203 形态, 用于与聚合结果对齐。
function dayKey(date: Date) {
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}

// fillMissingDays 把范围内没有请求的日期补成 0, 让柱状图是连续的时间轴。
// 后端只按已有记录分组, 没有调用的一天会被跳过, 直接画出来会出现"跳天"。
// 范围超过两个月时不做补齐, 否则会画出上百根几乎没有数据的柱子。
function fillMissingDays(points: LogDayPoint[], startAt?: number, endAt?: number): LogDayPoint[] {
    if (!startAt || !endAt || endAt <= startAt) return points;
    if ((endAt - startAt) / 86400 > 62) return points;

    const byDate = new Map(points.map((point) => [point.date, point]));
    const filled: LogDayPoint[] = [];
    const cursor = new Date(startAt * 1000);
    cursor.setHours(0, 0, 0, 0);
    const end = new Date(endAt * 1000);
    while (cursor.getTime() <= end.getTime()) {
        const key = dayKey(cursor);
        filled.push(byDate.get(key) ?? {
            date: key,
            requests: 0,
            success: 0,
            failed: 0,
            input: 0,
            output: 0,
            wait_time: 0,
        });
        cursor.setDate(cursor.getDate() + 1);
    }
    return filled;
}

// DayBars 渲染按天调用次数: 柱高相对峰值等比缩放, 失败部分叠加在柱子顶部。
// 柱宽固定, 不随天数多少被拉伸; 天数过多时横向滚动, 避免挤成色块。
function DayBars({ points }: { points: LogDayPoint[] }) {
    const t = useTranslations('log.summary');
    const peak = points.reduce((max, point) => Math.max(max, point.requests), 0);
    // 柱子少时逐根标注数值与日期; 柱子多时数值全隐藏, 日期每隔几根标一个, 保留时间轴参照。
    const dense = points.length > 14;
    const labelStep = dense ? Math.ceil(points.length / 7) : 1;
    const scrollRef = useRef<HTMLDivElement>(null);
    // 超过一屏时默认停在最右侧, 先看到最近几天; 依赖按日期集合取值, 轮询刷新不会把用户手动滚动的位置拽回去。
    const signature = `${points.length}:${points[0]?.date ?? ''}:${points[points.length - 1]?.date ?? ''}`;
    useEffect(() => {
        const element = scrollRef.current;
        if (element) element.scrollLeft = element.scrollWidth;
    }, [signature]);

    if (peak === 0) {
        return (
            <div className="flex h-24 items-center justify-center rounded-2xl border border-dashed border-border/70 text-[11px] text-muted-foreground">
                {t('noDailyData')}
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-2">
            <div ref={scrollRef} className="flex items-end gap-2 overflow-x-auto pb-0.5">
                {points.map((point, index) => {
                    const height = (Math.max(0, point.requests) / peak) * 100;
                    const failedHeight = peak > 0 ? (point.failed / peak) * 100 : 0;
                    const showDate = index % labelStep === 0 || index === points.length - 1;
                    return (
                        <div
                            key={point.date}
                            className="flex shrink-0 flex-col items-center gap-1"
                            title={t('dayTooltip', { date: point.date, requests: point.requests, success: point.success, failed: point.failed })}
                        >
                            <span className={cn('text-[10px] tabular-nums text-muted-foreground', (dense || point.requests === 0) && 'invisible')}>
                                {point.requests}
                            </span>
                            <div className="relative h-14 w-7 overflow-hidden rounded-md bg-muted/50 md:w-8">
                                {/* 成功部分占满整根柱子, 失败部分覆盖在其顶部; 当天没有请求时只留空槽 */}
                                {height > 0 && (
                                    <div
                                        className="absolute inset-x-0 bottom-0 bg-chart-2/75 transition-[height] duration-300"
                                        style={{ height: `${Math.max(2, height)}%` }}
                                    />
                                )}
                                {point.failed > 0 && (
                                    <div
                                        className="absolute inset-x-0 bg-amber-500/85 transition-all duration-300"
                                        style={{ bottom: `${Math.max(0, height - failedHeight)}%`, height: `${failedHeight}%` }}
                                    />
                                )}
                            </div>
                            <span className={cn('text-[10px] tabular-nums text-muted-foreground', !showDate && 'invisible')}>
                                {formatDayLabel(point.date)}
                            </span>
                        </div>
                    );
                })}
            </div>
            <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1">
                    <span aria-hidden="true" className="size-2 rounded-sm bg-chart-2/75" />
                    {t('legendSuccess')}
                </span>
                <span className="flex items-center gap-1">
                    <span aria-hidden="true" className="size-2 rounded-sm bg-amber-500/85" />
                    {t('legendFailed')}
                </span>
                <span className="ml-auto tabular-nums">{t('peakRequests', { count: peak })}</span>
            </div>
        </div>
    );
}

// BucketList 渲染按渠道或模型聚合的调用排行, 进度条取该组词元占首位的比例。
function BucketList({ title, buckets }: { title: string; buckets: LogBucket[] }) {
    const t = useTranslations('log.summary');
    const peak = buckets.reduce((max, bucket) => Math.max(max, bucket.input + bucket.output), 0);

    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[11px] font-medium text-muted-foreground">{title}</span>
            {buckets.length === 0 ? (
                <span className="py-2 text-[11px] text-muted-foreground/70">{t('noData')}</span>
            ) : (
                buckets.map((bucket) => {
                    const tokens = bucket.input + bucket.output;
                    const successRate = bucket.requests > 0 ? (bucket.success / bucket.requests) * 100 : 0;
                    return (
                        <div key={bucket.name} className="flex min-w-0 flex-col gap-1">
                            <div className="flex min-w-0 items-center gap-2 text-[11px]">
                                <span className="min-w-0 flex-1 truncate text-card-foreground" title={bucket.name}>{bucket.name || '-'}</span>
                                <span className="shrink-0 tabular-nums text-muted-foreground">{t('bucketRequests', { count: bucket.requests })}</span>
                                <span className={cn('shrink-0 tabular-nums', successRate >= 99 ? 'text-muted-foreground' : 'text-amber-600 dark:text-amber-400')}>
                                    {successRate.toFixed(0)}%
                                </span>
                                <span className="w-14 shrink-0 text-right tabular-nums text-muted-foreground"><CountParts metric={formatCount(tokens)} /></span>
                            </div>
                            <div className="h-1 w-full overflow-hidden rounded-full bg-muted/60">
                                <div
                                    className="h-full rounded-full bg-primary/60"
                                    style={{ width: `${peak > 0 ? Math.max(2, (tokens / peak) * 100) : 0}%` }}
                                />
                            </div>
                        </div>
                    );
                })
            )}
        </div>
    );
}

// LogSummaryPanel 渲染当前筛选条件下的调用数据汇总: 总量指标, 按天趋势与渠道/模型排行。
export function LogSummaryPanel({ summary, loading, range }: { summary?: LogSummary; loading: boolean; range?: { start_at?: number; end_at?: number } }) {
    const t = useTranslations('log.summary');

    // 首次加载且无数据时用占位骨架, 后续刷新保留旧值以免界面跳动。
    if (!summary) {
        return (
            <div className={cn('rounded-3xl border border-border bg-card p-4', loading && 'animate-pulse')}>
                <div className="h-4 w-28 rounded bg-muted/60" />
                <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
                    {Array.from({ length: 6 }).map((_, index) => (
                        <div key={index} className="h-12 rounded-2xl bg-muted/40" />
                    ))}
                </div>
            </div>
        );
    }

    const successRate = summary.requests > 0 ? (summary.success / summary.requests) * 100 : 0;
    const cacheRate = summary.input_token > 0 ? (summary.cached_token / summary.input_token) * 100 : 0;
    const firstToken = formatTime(summary.first_token_time);
    const stats = [
        { key: 'requests', label: t('requests'), value: formatCount(summary.requests), Icon: Activity, iconClassName: 'bg-primary/10 text-primary' },
        { key: 'success', label: t('successRate'), value: percentParts(successRate), Icon: Gauge, iconClassName: 'bg-chart-2/10 text-chart-2' },
        { key: 'input', label: t('inputToken'), value: formatCount(summary.input_token), Icon: ArrowDownToLine, iconClassName: 'bg-chart-3/10 text-chart-3' },
        { key: 'output', label: t('outputToken'), value: formatCount(summary.output_token), Icon: ArrowUpFromLine, iconClassName: 'bg-chart-4/10 text-chart-4' },
        { key: 'cache', label: t('cacheRate'), value: percentParts(cacheRate), Icon: Percent, iconClassName: 'bg-chart-1/10 text-chart-1' },
        { key: 'wait', label: t('avgWaitTime'), value: formatTime(summary.avg_wait_time), Icon: Clock, iconClassName: 'bg-primary/10 text-primary' },
    ];

    return (
        <div className="rounded-3xl border border-border bg-card p-4 text-card-foreground">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                    <Timer aria-hidden="true" className="size-4 text-muted-foreground" />
                    {t('title')}
                </h2>
                <span className="text-[11px] text-muted-foreground">
                    {summary.requests === 0
                        ? t('noData')
                        : t('scope', { channels: summary.channel_count, models: summary.model_count })}
                </span>
                <span className="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Zap aria-hidden="true" className="size-3.5" />
                    {t('firstTokenTime')}
                    <span className="tabular-nums text-card-foreground">
                        {firstToken.formatted.value}{firstToken.formatted.unit}
                    </span>
                </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
                {stats.map((stat) => (
                    <StatTile key={stat.key} label={stat.label} Icon={stat.Icon} iconClassName={stat.iconClassName} value={<CountParts metric={stat.value} />} />
                ))}
            </div>

            {summary.by_day.length > 0 && (
                <div className="mt-3 flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">{t('dailyTrend')}</span>
                    <DayBars
                        points={fillMissingDays(
                            summary.by_day,
                            range?.start_at ?? summary.first_started_at,
                            range?.end_at ?? summary.last_started_at,
                        )}
                    />
                </div>
            )}

            <div className="mt-3 grid grid-cols-1 gap-4 border-t border-border/60 pt-3 md:grid-cols-2">
                <BucketList title={t('byChannel')} buckets={summary.by_channel.slice(0, 5)} />
                <BucketList title={t('byModel')} buckets={summary.by_model.slice(0, 5)} />
            </div>
        </div>
    );
}
