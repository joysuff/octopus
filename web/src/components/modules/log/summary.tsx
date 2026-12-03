import type { ReactNode } from 'react';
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

// DayBars 渲染按天调用次数, 高度相对峰值等比缩放, 悬停显示当天明细。
function DayBars({ points }: { points: LogDayPoint[] }) {
    const t = useTranslations('log.summary');
    const max = points.reduce((peak, point) => Math.max(peak, point.requests), 0);
    if (max === 0) return null;

    return (
        <div className="flex h-16 items-end gap-1">
            {points.map((point) => (
                <div
                    key={point.date}
                    className="flex h-full min-w-0 flex-1 flex-col justify-end"
                    title={t('dayTooltip', { date: point.date, requests: point.requests, success: point.success, failed: point.failed })}
                >
                    <div
                        className={cn('w-full rounded-t-[3px] transition-[height] duration-300', point.failed > 0 ? 'bg-chart-3/70' : 'bg-chart-2/70')}
                        style={{ height: `${Math.max(4, (point.requests / max) * 100)}%` }}
                    />
                </div>
            ))}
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
export function LogSummaryPanel({ summary, loading }: { summary?: LogSummary; loading: boolean }) {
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

            {summary.by_day.length > 1 && (
                <div className="mt-3 flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">{t('dailyTrend')}</span>
                    <DayBars points={summary.by_day} />
                </div>
            )}

            <div className="mt-3 grid grid-cols-1 gap-4 border-t border-border/60 pt-3 md:grid-cols-2">
                <BucketList title={t('byChannel')} buckets={summary.by_channel.slice(0, 5)} />
                <BucketList title={t('byModel')} buckets={summary.by_model.slice(0, 5)} />
            </div>
        </div>
    );
}
