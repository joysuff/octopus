import { Database, Eraser, ScrollText, Trash2 } from 'lucide-react';
import { useTranslations } from 'use-intl';
import { useCleanupLogs, useClearLogs, useLogStorage } from '@/api/log';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

// formatTimestamp 把 Unix 秒转换为本地日期时间, 无记录时占位。
function formatTimestamp(value: number | undefined) {
    if (!value) return '--';
    return new Date(value * 1000).toLocaleString();
}

// SettingLog 展示持久化日志的存量, 并提供按保留天数清理与整体清空操作。
export function SettingLog() {
    const t = useTranslations('setting');
    const { data: storage } = useLogStorage();
    const clearLogs = useClearLogs();
    const cleanupLogs = useCleanupLogs();

    const handleClearLogs = () => {
        clearLogs.mutate(undefined, {
            onSuccess: (result) => toast.success(t('log.clearSuccess', { count: result.deleted })),
            onError: () => toast.error(t('log.clearFailed')),
        });
    };

    const handleCleanupLogs = () => {
        cleanupLogs.mutate(undefined, {
            onSuccess: (result) => toast.success(t('log.retention.cleanupSuccess', { count: result.deleted })),
            onError: () => toast.error(t('log.retention.cleanupFailed')),
        });
    };

    return (
        <div className="space-y-5 rounded-3xl border border-border bg-card p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-card-foreground">
                <ScrollText className="size-5" />
                {t('log.title')}
            </h2>

            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Database className="size-5 text-muted-foreground" />
                    <div className="flex flex-col">
                        <span className="text-sm font-medium">{t('log.storage.label')}</span>
                        <span className="text-xs text-muted-foreground">
                            {storage
                                ? t('log.storage.detail', {
                                    count: storage.total,
                                    oldest: formatTimestamp(storage.oldest_at),
                                    newest: formatTimestamp(storage.newest_at),
                                })
                                : t('log.storage.loading')}
                        </span>
                        {storage && (
                            <span className="text-xs text-muted-foreground">
                                {storage.retention > 0
                                    ? t('log.storage.retention', { days: storage.retention })
                                    : t('log.storage.keepForever')}
                            </span>
                        )}
                    </div>
                </div>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCleanupLogs}
                    disabled={cleanupLogs.isPending}
                    className="rounded-xl"
                >
                    <Eraser className="size-4" />
                    {cleanupLogs.isPending ? t('log.retention.cleaning') : t('log.retention.cleanup')}
                </Button>
            </div>

            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Trash2 className="size-5 text-muted-foreground" />
                    <span className="text-sm font-medium">{t('log.clear.label')}</span>
                </div>
                <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleClearLogs}
                    disabled={clearLogs.isPending}
                    className="rounded-xl"
                >
                    {clearLogs.isPending ? t('log.clear.clearing') : t('log.clear.button')}
                </Button>
            </div>
        </div>
    );
}
