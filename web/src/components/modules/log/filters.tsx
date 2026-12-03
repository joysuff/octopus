import { useMemo } from 'react';
import { useTranslations } from 'use-intl';
import { RefreshCw, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useChannelStats } from '@/api/channel';
import { useAPIKeyList } from '@/api/apikey';
import { useGroupList } from '@/api/group';
import { DEFAULT_LOG_FILTER, RANGE_KEYS, type LogFilterState } from './filter-state';
import { cn } from '@/lib/utils';

interface FilterOption {
    value: string;
    label: string;
}

// FilterSelect 统一筛选下拉的宽高与配色, 使四组筛选与搜索框、刷新按钮对齐同一套描边和底色。
function FilterSelect({ value, onChange, allLabel, options }: { value: string; onChange: (next: string) => void; allLabel: string; options: FilterOption[] }) {
    const itemClass = 'py-1.5 pl-2.5 pr-7 text-xs [&_svg]:size-3.5';
    return (
        <Select value={value} onValueChange={onChange}>
            <SelectTrigger
                size="sm"
                className="h-8 w-28 shrink-0 rounded-xl border-border/70 bg-muted/20 px-2.5 text-xs hover:bg-muted/40 [&>svg]:size-3.5 [&>svg]:opacity-50"
            >
                <SelectValue />
            </SelectTrigger>
            <SelectContent align="start" className="min-w-0 rounded-xl">
                <SelectItem value="all" className={itemClass}>{allLabel}</SelectItem>
                {options.map((option) => (
                    <SelectItem key={option.value} value={option.value} className={itemClass}>
                        {option.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

interface LogFiltersProps {
    value: LogFilterState;
    onChange: (next: LogFilterState) => void;
    onRefresh: () => void;
    refreshing: boolean;
    total: number;
}

// LogFilters 渲染日志页的时间范围, 状态, 分组, 渠道, 密钥与关键字筛选。
export function LogFilters({ value, onChange, onRefresh, refreshing, total }: LogFiltersProps) {
    const t = useTranslations('log.filters');
    const { data: channels } = useChannelStats();
    const { data: apiKeys } = useAPIKeyList();
    const { data: groups } = useGroupList();

    const update = (patch: Partial<LogFilterState>) => onChange({ ...value, ...patch });

    // 下拉选项来自已有查询缓存, 不在日志接口里重复提供。
    const channelOptions = useMemo(
        () => (channels ?? []).map((channel) => ({ value: channel.channel_name, label: channel.channel_name })),
        [channels]
    );
    const apiKeyOptions = useMemo(
        () => (apiKeys ?? []).map((key) => ({ value: String(key.id), label: key.name })),
        [apiKeys]
    );
    const modelOptions = useMemo(
        () => (groups ?? []).map((group) => ({ value: group.name, label: group.name })),
        [groups]
    );

    const isFiltered = value.status !== 'all' || value.model !== 'all' || value.channel !== 'all' || value.apiKeyID !== 'all' || value.keyword.trim() !== '';

    return (
        <div className="rounded-3xl border border-border bg-card p-3 text-card-foreground">
            <div className="flex flex-wrap items-center gap-2">
                {/* 时间范围: 分段按钮, 选中项反色 */}
                <div className="flex items-center rounded-xl border border-border/70 bg-muted/20 p-0.5">
                    {RANGE_KEYS.map((key) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => update({ range: key })}
                            aria-pressed={value.range === key}
                            className={cn(
                                'rounded-lg px-2.5 py-1 text-xs font-medium transition-colors',
                                value.range === key
                                    ? 'bg-primary text-primary-foreground'
                                    : 'text-muted-foreground hover:text-foreground'
                            )}
                        >
                            {t(`range.${key}`)}
                        </button>
                    ))}
                </div>

                {value.range === 'custom' && (
                    <div className="flex items-center gap-1.5">
                        <Input
                            type="date"
                            value={value.startDate}
                            onChange={(event) => update({ startDate: event.target.value })}
                            className="h-8 w-36 rounded-xl text-xs"
                        />
                        <span className="text-xs text-muted-foreground">-</span>
                        <Input
                            type="date"
                            value={value.endDate}
                            onChange={(event) => update({ endDate: event.target.value })}
                            className="h-8 w-36 rounded-xl text-xs"
                        />
                    </div>
                )}

                <FilterSelect
                    value={value.status}
                    onChange={(next) => update({ status: next })}
                    allLabel={t('status.all')}
                    options={[
                        { value: 'success', label: t('status.success') },
                        { value: 'failed', label: t('status.failed') },
                        { value: 'canceled', label: t('status.canceled') },
                    ]}
                />

                <FilterSelect
                    value={value.model}
                    onChange={(next) => update({ model: next })}
                    allLabel={t('modelAll')}
                    options={modelOptions}
                />

                <FilterSelect
                    value={value.channel}
                    onChange={(next) => update({ channel: next })}
                    allLabel={t('channelAll')}
                    options={channelOptions}
                />

                <FilterSelect
                    value={value.apiKeyID}
                    onChange={(next) => update({ apiKeyID: next })}
                    allLabel={t('apiKeyAll')}
                    options={apiKeyOptions}
                />

                <div className="relative ml-auto flex min-w-40 flex-1 items-center md:max-w-72">
                    <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
                    <Input
                        value={value.keyword}
                        onChange={(event) => update({ keyword: event.target.value })}
                        placeholder={t('keywordPlaceholder')}
                        className="h-8 rounded-xl pl-8 pr-7 text-xs"
                    />
                    {value.keyword && (
                        <button
                            type="button"
                            onClick={() => update({ keyword: '' })}
                            aria-label={t('clearFilter')}
                            className="absolute right-2 text-muted-foreground transition-colors hover:text-foreground"
                        >
                            <X className="size-3.5" />
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    onClick={onRefresh}
                    disabled={refreshing}
                    aria-label={t('refresh')}
                    className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border/70 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                >
                    <RefreshCw className={cn('size-3.5', refreshing && 'animate-spin')} />
                </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 px-1 text-xs text-muted-foreground">
                <span>{t('matched', { count: total })}</span>
                {isFiltered && (
                    <button
                        type="button"
                        onClick={() => onChange({ ...DEFAULT_LOG_FILTER, keyword: '' })}
                        className="text-primary transition-colors hover:opacity-80"
                    >
                        {t('reset')}
                    </button>
                )}
            </div>
        </div>
    );
}
