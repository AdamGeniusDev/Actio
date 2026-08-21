import { useMemo } from 'react';
import { useTasksStore } from '@/stores/tasks.store';
import { dateKey } from '@/utils/date.utils';
import type { DailyStatsDetail, AiInsightSegment } from '@/types/stats.types';

interface UseStatsDayDataResult {
  data: DailyStatsDetail | null;
  isLoading: boolean;
  isError: boolean;
}

/** Insight heuristique basé sur le taux de complétion réel du jour — pas un appel IA. */
function buildInsight(completionRate: number): AiInsightSegment[] {
  if (completionRate >= 80) {
    return [
      { text: 'Vous êtes ' },
      { text: `${completionRate}% plus productif`, emphasis: true },
      { text: ' ce jour-là. Conservez cette dynamique pour les prochains jours !' },
    ];
  }
  if (completionRate >= 50) {
    return [
      { text: 'Une journée ' },
      { text: 'dans la moyenne', emphasis: true },
      { text: '. Regrouper vos tâches prioritaires en début de matinée pourrait faire la différence demain.' },
    ];
  }
  return [
    { text: 'Journée plus ' },
    { text: 'chargée que d’habitude', emphasis: true },
    { text: '. Une seule journée ne casse pas une bonne dynamique — on repart demain.' },
  ];
}

export function useStatsDayData(date: string | undefined): UseStatsDayDataResult {
  const tasks = useTasksStore((s) => s.tasks);

  const data = useMemo<DailyStatsDetail | null>(() => {
    if (!date) return null;

    const tasksThatDay = tasks.filter((task) => dateKey(new Date(task.scheduledAt)) === date);

    const completedTasksRaw = tasksThatDay.filter((task) => task.status === 'completed');
    const tasksTotal     = tasksThatDay.length;
    const tasksCompleted = completedTasksRaw.length;
    const completionRate = tasksTotal > 0 ? Math.round((tasksCompleted / tasksTotal) * 100) : 0;

    const completedTasks = completedTasksRaw.map((task) => ({
      id: task.id,
      title: task.title,
      time: new Date(task.scheduledAt).toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      }),
    }));

    const urgentManaged = tasksThatDay.filter(
      (task) => task.priority === 'high' && task.status === 'completed',
    ).length;

    const garantProtectedCount = tasksThatDay.filter((task) => !!task.garantId).length;

    return {
      date,
      completionRate,
      tasksCompleted,
      tasksTotal,
      garantProtectedCount,
      streakDelta: completionRate >= 70 ? 1 : completionRate >= 40 ? 0 : -1,
      urgentManaged,
      aiInsight: buildInsight(completionRate),
      completedTasks,
    };
  }, [date, tasks]);

  const isError = Boolean(date) && data === null;

  return { data, isLoading: false, isError };
}
