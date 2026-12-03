import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// 首页各处共用的统计维度: 次数, 词元。
export type MetricKey = 'count' | 'tokens';

// 趋势图可选的时间周期, 单位为天。
export type ChartPeriod = '1' | '7' | '30';

// 首页各区块的视图选项, 除渠道名模糊开关外均持久化到 localStorage。
interface HomeViewState {
    channelRankSortMode: MetricKey; // 渠道排行榜的排序维度。
    modelRankSortMode: MetricKey; // 模型排行榜的排序维度。
    chartMetricType: MetricKey; // 趋势图展示的指标。
    chartPeriod: ChartPeriod; // 趋势图的时间周期。
    isChannelNameHidden: boolean; // 是否模糊渠道名称, 分享图跟随此状态, 不持久化。
    setChannelRankSortMode: (value: MetricKey) => void;
    setModelRankSortMode: (value: MetricKey) => void;
    setChartMetricType: (value: MetricKey) => void;
    setChartPeriod: (value: ChartPeriod) => void;
    setChannelNameHidden: (value: boolean) => void;
}

export const useHomeViewStore = create<HomeViewState>()(
    persist(
        (set) => ({
            channelRankSortMode: 'count',
            modelRankSortMode: 'count',
            chartMetricType: 'count',
            chartPeriod: '1',
            isChannelNameHidden: false,
            setChannelRankSortMode: (value) => set({ channelRankSortMode: value }),
            setModelRankSortMode: (value) => set({ modelRankSortMode: value }),
            setChartMetricType: (value) => set({ chartMetricType: value }),
            setChartPeriod: (value) => set({ chartPeriod: value }),
            setChannelNameHidden: (value) => set({ isChannelNameHidden: value }),
        }),
        {
            name: 'home-view-options-storage',
            storage: createJSONStorage(() => localStorage),
            // 旧版本默认按金额排序, 该维度已移除, 读取时统一回落到次数。
            merge: (persisted, current) => {
                const merged = { ...current, ...(persisted as Partial<HomeViewState>) };
                const valid: MetricKey[] = ['count', 'tokens'];
                if (!valid.includes(merged.channelRankSortMode)) merged.channelRankSortMode = 'count';
                if (!valid.includes(merged.modelRankSortMode)) merged.modelRankSortMode = 'count';
                if (!valid.includes(merged.chartMetricType)) merged.chartMetricType = 'count';
                return merged;
            },
            partialize: (state) => ({
                channelRankSortMode: state.channelRankSortMode,
                modelRankSortMode: state.modelRankSortMode,
                chartMetricType: state.chartMetricType,
                chartPeriod: state.chartPeriod,
            }),
        }
    )
);
