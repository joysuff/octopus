import { useTranslations } from 'use-intl';
import { Info, Tag } from 'lucide-react';
import Github from '@thesvg/react/github';
import { useVersion } from '@/api/version';

// 后端不可用时的兜底仓库地址, 正常情况下由 /api/v1/version 的 repo 字段提供。
const FALLBACK_REPO = 'https://github.com/joysuff/octopus';

// SettingInfo 展示仓库地址与当前构建版本; 自行部署时不再做版本检查与自动更新。
export function SettingInfo() {
    const t = useTranslations('setting');
    const versionQuery = useVersion();
    const repo = versionQuery.data?.repo || FALLBACK_REPO;

    return (
        <div className="rounded-3xl border border-border bg-card p-6 space-y-5">
            <h2 className="text-lg font-bold text-card-foreground flex items-center gap-2">
                <Info className="h-5 w-5" />
                {t('info.title')}
            </h2>
            {/* GitHub 仓库 */}
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Github variant="mono" className="h-5 w-5 text-muted-foreground" />
                    <span className="text-sm font-medium">{t('info.github')}</span>
                </div>
                <a
                    href={repo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline"
                >
                    {repo.replace('https://github.com/', '')}
                </a>
            </div>
            {/* 当前版本 */}
            <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Tag className="h-5 w-5 text-muted-foreground" />
                    <span className="text-sm font-medium">{t('info.currentVersion')}</span>
                </div>
                <code className="text-sm font-mono text-muted-foreground">
                    {versionQuery.data?.version || t('info.unknown')}
                </code>
            </div>
        </div>
    );
}
