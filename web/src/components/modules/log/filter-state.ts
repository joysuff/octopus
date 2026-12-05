import type { LogQuery } from '@/api/log';

// 时间范围的预设; 自定义时用起止日期。
export type LogRange = '1h' | '24h' | '7d' | '30d' | 'all' | 'custom';

// LogFilterState 是筛选栏的完整状态, 与请求参数分开: 自定义日期要换算成时间戳后才发请求。
export interface LogFilterState {
    range: LogRange;
    startDate: string;
    endDate: string;
    status: string;
    model: string;
    channel: string;
    apiKeyID: string;
    keyword: string;
}

// DEFAULT_LOG_FILTER 默认查看最近 24 小时, 与日志页打开时的关注点一致。
export const DEFAULT_LOG_FILTER: LogFilterState = {
    range: '24h',
    startDate: '',
    endDate: '',
    status: 'all',
    model: 'all',
    channel: 'all',
    apiKeyID: 'all',
    keyword: '',
};

const RANGE_HOURS: Record<Exclude<LogRange, 'all' | 'custom'>, number> = {
    '1h': 1,
    '24h': 24,
    '7d': 24 * 7,
    '30d': 24 * 30,
};

// 一天结束的时间点, 使"结束日期"包含当天全天。
const END_OF_DAY = '23:59:59';

// toLogQuery 把筛选状态换算成后端查询参数; 页码与页大小由调用方补充。
export function toLogQuery(filter: LogFilterState): Omit<LogQuery, 'page' | 'page_size'> {
    const now = Date.now();
    let startAt: number | undefined;
    let endAt: number | undefined;

    if (filter.range === 'custom') {
        if (filter.startDate) {
            const start = new Date(`${filter.startDate}T00:00:00`);
            if (!Number.isNaN(start.getTime())) startAt = Math.floor(start.getTime() / 1000);
        }
        if (filter.endDate) {
            const end = new Date(`${filter.endDate}T${END_OF_DAY}`);
            if (!Number.isNaN(end.getTime())) endAt = Math.floor(end.getTime() / 1000);
        }
    } else if (filter.range === '7d' || filter.range === '30d') {
        // 按自然日对齐: 近 7/30 天从第 N-1 天的零点算起, 使按天柱状图正好有 N 根柱子,
        // 而不是因为跨了 8 个日期多出半截柱子。
        const days = filter.range === '7d' ? 7 : 30;
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() - (days - 1));
        startAt = Math.floor(start.getTime() / 1000);
    } else if (filter.range !== 'all') {
        startAt = Math.floor((now - RANGE_HOURS[filter.range] * 3600_000) / 1000);
    }

    return {
        start_at: startAt,
        end_at: endAt,
        status: filter.status === 'all' ? undefined : filter.status,
        model: filter.model === 'all' ? undefined : filter.model,
        channel: filter.channel === 'all' ? undefined : filter.channel,
        api_key_id: filter.apiKeyID === 'all' ? undefined : Number(filter.apiKeyID),
        keyword: filter.keyword.trim() || undefined,
    };
}

// RANGE_KEYS 是时间范围按钮的展示顺序。
export const RANGE_KEYS: LogRange[] = ['24h', '7d', '30d', 'all', 'custom'];
