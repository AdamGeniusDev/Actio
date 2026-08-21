import { useMemo } from 'react';
import dayjs from 'dayjs';
import type {
  StatsData,
  StatsPeriod,
  ActivityDay,
  RecentActivityEntry,
  CategoryBreakdown,
  StatsCategory,
} from '@/types/stats.types';
import { useTasksStore } from '@/stores/tasks.store';
import type { Task } from '@/types/task.types';

const DAY_LABELS = ['D', 'L', 'M', 'Me', 'J', 'V', 'S']; // index = Date.getDay()

const CATEGORY_COLOR: Record<StatsCategory, string> = {
  work:     '#FF6B1A',
  personal: '#4D9EFF',
  health:   '#00D68F',
  finance:  '#FFB800',
};

const PERIOD_TO_DAYS: Record<StatsPeriod, number> = {
  '7j': 7,
  '30j': 30,
  'tout': 30,
};

interface DailyHistoryEntry {
  date: string;
  dayLabel: string;
  tasksCount: number;
  completionRate: number;
}

/** Pour "tout", la fenêtre remonte jusqu'à la tâche la plus ancienne (bornée à 365j pour rester lisible). */
function resolveWindowDays(period: StatsPeriod, tasks: Task[]): number {
  if (period !== 'tout' || tasks.length === 0) return PERIOD_TO_DAYS[period];
  const oldest = tasks.reduce(
    (min, t) => Math.min(min, new Date(t.scheduledAt).getTime()),
    Date.now(),
  );
  const days = dayjs().diff(dayjs(oldest), 'day') + 1;
  return Math.min(Math.max(days, 7), 365);
}

function buildDailyHistory(tasks: Task[], windowDays: number): DailyHistoryEntry[] {
  const today = dayjs().startOf('day');
  const history: DailyHistoryEntry[] = [];

  for (let i = windowDays - 1; i >= 0; i--) {
    const day = today.subtract(i, 'day');
    const dayTasks = tasks.filter((t) => dayjs(t.scheduledAt).isSame(day, 'day'));
    const tasksCount = dayTasks.length;
    const completedCount = dayTasks.filter((t) => t.status === 'completed').length;
    const completionRate = tasksCount > 0 ? Math.round((completedCount / tasksCount) * 100) : 0;

    history.push({
      date: day.toISOString(),
      dayLabel: DAY_LABELS[day.day()],
      tasksCount,
      completionRate,
    });
  }

  return history;
}

function formatRecentDateLabel(iso: string): string {
  const d = dayjs(iso);
  const today = dayjs().startOf('day');
  const diff = today.diff(d.startOf('day'), 'day');
  if (diff === 0) return `Aujourd'hui, ${d.format('D MMM')}`;
  if (diff === 1) return `Hier, ${d.format('D MMM')}`;
  return d.format('dddd D MMM');
}

/**
 * Regroupe une liste de jours (chronologique, du plus ancien au plus récent)
 * en buckets de 7 jours, alignés depuis la fin (aujourd'hui) vers le début.
 */
function aggregateIntoWeeks(days: DailyHistoryEntry[]): ActivityDay[] {
  const buckets: ActivityDay[] = [];
  let end = days.length;
  let offset = 0;

  while (end > 0) {
    const start = Math.max(0, end - 7);
    const chunk = days.slice(start, end);

    const avgRate    = Math.round(chunk.reduce((s, d) => s + d.completionRate, 0) / chunk.length);
    const totalTasks = chunk.reduce((s, d) => s + d.tasksCount, 0);

    buckets.unshift({
      date: chunk[chunk.length - 1].date,
      dayLabel: '',
      completionRate: avgRate,
      tasksCount: totalTasks,
      granularity: 'week',
      weekOffset: -offset,
    });

    end = start;
    offset++;
  }

  return buckets;
}

/** Série de jours consécutifs (depuis aujourd'hui) avec au moins une tâche et un taux >= 70%. */
function computeStreak(history: DailyHistoryEntry[]): number {
  let streak = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const day = history[i];
    if (day.tasksCount === 0 || day.completionRate < 70) break;
    streak++;
  }
  return streak;
}

function buildBreakdown(tasks: Task[]): CategoryBreakdown[] {
  const categories: StatsCategory[] = ['work', 'personal', 'health'];
  const total = tasks.length;

  if (total === 0) {
    return categories.map((category) => ({ category, label: category, percentage: 0, color: CATEGORY_COLOR[category] }));
  }

  return categories.map((category) => {
    const count = tasks.filter((t) => t.category === category).length;
    return {
      category,
      label: category,
      percentage: Math.round((count / total) * 100),
      color: CATEGORY_COLOR[category],
    };
  });
}

function buildStatsData(period: StatsPeriod, tasks: Task[]): StatsData {
  const windowDays = resolveWindowDays(period, tasks);
  const history = buildDailyHistory(tasks, windowDays);

  const daysWithTasks = history.filter((d) => d.tasksCount > 0);
  const averageScore = daysWithTasks.length > 0
    ? Math.round(daysWithTasks.reduce((sum, d) => sum + d.completionRate, 0) / daysWithTasks.length)
    : 0;

  const windowStart = dayjs().subtract(windowDays - 1, 'day').startOf('day');
  const tasksCompleted = tasks.filter(
    (t) => t.status === 'completed' && dayjs(t.scheduledAt).isAfter(windowStart),
  ).length;

  const currentStreak = computeStreak(history);

  const activity: ActivityDay[] = period === '7j'
    ? history.map((d) => ({
        date: d.date,
        dayLabel: d.dayLabel,
        completionRate: d.completionRate,
        tasksCount: d.tasksCount,
        granularity: 'day',
      }))
    : aggregateIntoWeeks(history);

  const recentCount = period === '7j' ? 5 : 10;
  const recent: RecentActivityEntry[] = [...history]
    .reverse()
    .filter((d) => d.tasksCount > 0)
    .slice(0, recentCount)
    .map((d) => ({
      date: d.date,
      dateLabel: formatRecentDateLabel(d.date),
      tasksCount: d.tasksCount,
      completionRate: d.completionRate,
    }));

  const tasksForBreakdown = tasks.filter((t) => dayjs(t.scheduledAt).isAfter(windowStart));

  return {
    overview: {
      averageScore,
      tasksCompleted,
      currentStreak,
    },
    activity,
    breakdown: buildBreakdown(tasksForBreakdown),
    recent,
  };
}

interface UseStatsDataOptions {
  period: StatsPeriod;
}

export function useStatsData({ period }: UseStatsDataOptions) {
  const tasks = useTasksStore((s) => s.tasks);

  const data = useMemo(() => buildStatsData(period, tasks), [period, tasks]);

  return { data, isLoading: false, isError: false };
}
