import React, { useMemo, useState } from 'react';
import {
  Compass,
  CheckCircle2,
  ArrowRight,
  Target,
  Zap,
  ChevronRight,
  BarChart3,
  Lightbulb,
} from 'lucide-react';
import { Question, QuestionProgress, QuizSession, UserProfile } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { format, subDays, isSameDay } from 'date-fns';
import { cn } from '../lib/utils';
import { SPRING_TAB, EASE_OUT_EXPO, TACTILE_TAP } from '../lib/motion';

interface StudyRoadmapProps {
  pool: Question[];
  progress: Record<string, QuestionProgress>;
  sessions: QuizSession[];
  userProfile: UserProfile | null;
  onPracticeCategory?: (category: string) => void;
  onOpenStudyHub?: () => void;
}

interface CategoryMastery {
  category: string;
  total: number;
  attempted: number;
  mastered: number;
  accuracy: number;
  masteryPercentage: number;
  status: 'critical' | 'moderate' | 'mastered' | 'unstarted';
  recommendation: string;
}

type RoadmapTab = 'journey' | 'topics' | 'activity';

export function StudyRoadmap({
  pool,
  progress,
  sessions,
  userProfile,
  onPracticeCategory,
  onOpenStudyHub,
}: StudyRoadmapProps) {
  const [selectedCategoryDetails, setSelectedCategoryDetails] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RoadmapTab>('journey');

  const defaultCategories = [
    'Numerical Reasoning',
    'Verbal Reasoning',
    'Logical Reasoning',
    'Situational Judgement',
    'Reading Comprehension',
    'Abstract Reasoning',
  ];

  const categoryStats = useMemo(() => {
    const statsMap: Record<string, { total: number; attempted: number; mastered: number; totalCorrect: number; totalAttempts: number }> = {};

    const poolCategories = Array.from(new Set(pool.map(q => q.category).filter(Boolean)));
    const allCategories = poolCategories.length > 0 ? poolCategories : defaultCategories;

    allCategories.forEach(cat => {
      statsMap[cat] = { total: 0, attempted: 0, mastered: 0, totalCorrect: 0, totalAttempts: 0 };
    });

    pool.forEach(q => {
      const cat = q.category || 'General';
      if (!statsMap[cat]) {
        statsMap[cat] = { total: 0, attempted: 0, mastered: 0, totalCorrect: 0, totalAttempts: 0 };
      }
      statsMap[cat].total += 1;

      const p = progress[q.id];
      if (p) {
        if (p.correctCount > 0 || p.incorrectCount > 0) {
          statsMap[cat].attempted += 1;
          statsMap[cat].totalCorrect += p.correctCount;
          statsMap[cat].totalAttempts += p.correctCount + p.incorrectCount;
        }
        if (p.mastered) {
          statsMap[cat].mastered += 1;
        }
      }
    });

    const result: CategoryMastery[] = Object.entries(statsMap).map(([category, data]) => {
      const total = data.total;
      const attempted = data.attempted;
      const mastered = data.mastered;
      const accuracy = data.totalAttempts > 0 ? Math.round((data.totalCorrect / data.totalAttempts) * 100) : 0;
      const masteryPercentage = total > 0 ? Math.round((mastered / total) * 100) : 0;

      let status: 'critical' | 'moderate' | 'mastered' | 'unstarted' = 'unstarted';
      let recommendation = 'Not started yet. Begin foundational practice.';

      if (attempted === 0) {
        status = 'unstarted';
        recommendation = 'Complete 5–10 questions to establish baseline mastery.';
      } else if (masteryPercentage >= 75) {
        status = 'mastered';
        recommendation = 'High mastery level. Periodic review keeps recall sharp.';
      } else if (masteryPercentage >= 40 || accuracy >= 60) {
        status = 'moderate';
        recommendation = 'Solid momentum. Target missed items to reach full mastery.';
      } else {
        status = 'critical';
        recommendation = 'Priority focus area. Drill fundamentals and review explanations.';
      }

      return {
        category,
        total,
        attempted,
        mastered,
        accuracy,
        masteryPercentage,
        status,
        recommendation,
      };
    });

    const priorityOrder = { critical: 0, unstarted: 1, moderate: 2, mastered: 3 };
    return result.sort((a, b) => priorityOrder[a.status] - priorityOrder[b.status] || a.masteryPercentage - b.masteryPercentage);
  }, [pool, progress]);

  const nextPriorityTopic = categoryStats[0] || null;

  const last7Days = useMemo(() => {
    const today = new Date();
    const days = [];

    for (let i = 6; i >= 0; i--) {
      const date = subDays(today, i);
      const daySessions = sessions.filter(s => {
        const sessionDate = new Date(s.createdAt);
        return isSameDay(sessionDate, date);
      });

      const questionsCount = daySessions.reduce((acc, s) => acc + s.totalQuestions, 0);
      const avgScore = daySessions.length > 0
        ? Math.round(daySessions.reduce((acc, s) => acc + s.score, 0) / daySessions.length)
        : 0;

      days.push({
        date,
        dayName: format(date, 'EEE'),
        dateStr: format(date, 'MMM d'),
        isToday: i === 0,
        questionsCount,
        avgScore,
        metGoal: questionsCount >= (userProfile?.dailyGoal || 20),
      });
    }

    return days;
  }, [sessions, userProfile]);

  const weeklyQuestionsTotal = last7Days.reduce((acc, d) => acc + d.questionsCount, 0);
  const dailyGoal = userProfile?.dailyGoal || 20;

  const overallMastery = useMemo(() => {
    const totalQ = pool.length;
    if (totalQ === 0) return 0;
    const totalMastered = Object.values(progress).filter(p => p.mastered).length;
    return Math.round((totalMastered / totalQ) * 100);
  }, [pool, progress]);

  const roadmapStages = [
    { level: 1, title: 'Foundations', req: '0–25% mastery', unlocked: true, current: overallMastery < 25 },
    { level: 2, title: 'Remediation', req: '25–50% mastery', unlocked: overallMastery >= 25, current: overallMastery >= 25 && overallMastery < 50 },
    { level: 3, title: 'Speed & Precision', req: '50–75% mastery', unlocked: overallMastery >= 50, current: overallMastery >= 50 && overallMastery < 75 },
    { level: 4, title: 'Assessment Ready', req: '75%+ mastery', unlocked: overallMastery >= 75, current: overallMastery >= 75 },
  ];

  const tabs: Array<{ id: RoadmapTab; label: string; icon: React.ReactNode }> = [
    { id: 'journey', label: 'Path & Focus', icon: <Compass className="w-3.5 h-3.5" /> },
    { id: 'topics', label: `Topics (${categoryStats.length})`, icon: <Target className="w-3.5 h-3.5" /> },
    { id: 'activity', label: '7-Day Volume', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 flex flex-col justify-between space-y-5 flex-1 min-w-0">
      {/* Header with Spring Segmented Control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white tracking-tight">
              Study Roadmap
            </h2>
            <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {overallMastery}% mastery
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Adaptive progression & priority focus areas
          </p>
        </div>

        {/* Spring-animated Tab Control */}
        <div
          className="inline-flex items-center bg-slate-100/90 dark:bg-slate-800/80 p-1 rounded-xl self-start sm:self-auto overflow-x-auto max-w-full"
          role="tablist"
          aria-label="Study roadmap views"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'relative px-3 py-1.5 min-h-[36px] sm:min-h-[32px] rounded-lg text-xs font-semibold transition-colors flex items-center space-x-1.5 whitespace-nowrap cursor-pointer',
                  isActive
                    ? 'text-slate-950 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="roadmap-active-tab"
                    transition={SPRING_TAB}
                    className="absolute inset-0 bg-white dark:bg-slate-700 rounded-lg shadow-2xs"
                  />
                )}
                <span className="relative z-10 flex items-center space-x-1.5">
                  {tab.icon}
                  <span>{tab.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Body with Crisp Opacity + Y Transition */}
      <div className="flex-1 flex flex-col justify-between min-w-0">
        <AnimatePresence mode="wait">
          {activeTab === 'journey' && (
            <motion.div
              key="journey"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE_OUT_EXPO } }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
              className="space-y-5 flex-1 flex flex-col justify-between"
            >
              {/* Architectural 4-Stage Milestone Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800">
                {roadmapStages.map((stage) => (
                  <div
                    key={stage.level}
                    className={cn(
                      'p-3.5 transition-colors relative',
                      stage.current
                        ? 'bg-blue-50/60 dark:bg-blue-950/30'
                        : stage.unlocked
                          ? 'bg-white dark:bg-slate-900'
                          : 'bg-slate-50/70 dark:bg-slate-900/50 opacity-60'
                    )}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className={cn(
                        'font-mono text-[11px] font-semibold tabular-nums',
                        stage.current
                          ? 'text-blue-600 dark:text-blue-400'
                          : stage.unlocked
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                      )}>
                        0{stage.level}.
                      </span>
                      {stage.unlocked ? (
                        <CheckCircle2 className={cn('w-3.5 h-3.5', stage.current ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-500')} />
                      ) : (
                        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-600">Locked</span>
                      )}
                    </div>
                    <h3 className="font-semibold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                      {stage.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">
                      {stage.req}
                    </p>
                  </div>
                ))}
              </div>

              {/* Priority Focus Spotlight */}
              {nextPriorityTopic && (
                <div className="bg-slate-950 dark:bg-slate-800/80 text-white rounded-xl p-5 border border-slate-800 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="font-mono text-[11px] font-medium text-blue-400">
                      Recommended next drill
                    </div>
                    <h3 className="font-display text-lg sm:text-xl font-bold text-white leading-tight truncate">
                      {nextPriorityTopic.category}
                    </h3>
                    <p className="text-slate-300 text-xs sm:text-sm leading-relaxed max-w-xl">
                      {nextPriorityTopic.recommendation}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-400 pt-1 tabular-nums">
                      <span>{nextPriorityTopic.total} questions</span>
                      <span>·</span>
                      <span>{nextPriorityTopic.mastered}/{nextPriorityTopic.total} mastered</span>
                      <span>·</span>
                      <span>{nextPriorityTopic.accuracy}% accuracy</span>
                    </div>
                  </div>

                  {onPracticeCategory && (
                    <motion.button
                      type="button"
                      whileTap={TACTILE_TAP}
                      onClick={() => onPracticeCategory(nextPriorityTopic.category)}
                      className="inline-flex items-center justify-center space-x-2 px-4 py-2.5 min-h-[44px] bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs sm:text-sm rounded-xl transition-colors shrink-0 self-stretch sm:self-center cursor-pointer whitespace-nowrap"
                    >
                      <Zap className="w-4 h-4 fill-current shrink-0" />
                      <span>Practice Now</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </motion.button>
                  )}
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'topics' && (
            <motion.div
              key="topics"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE_OUT_EXPO } }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Ordered by priority — weakest domains first</span>
                {onOpenStudyHub && (
                  <button
                    type="button"
                    onClick={onOpenStudyHub}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                  >
                    Open Study Guides →
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200/80 dark:border-slate-800 rounded-xl max-h-[340px] overflow-y-auto overscroll-contain-y gpu-scroll" data-lenis-prevent>
                {categoryStats.map((item) => {
                  const isSelected = selectedCategoryDetails === item.category;
                  const statusText =
                    item.status === 'critical'
                      ? 'Priority focus'
                      : item.status === 'mastered'
                        ? 'Mastered'
                        : item.status === 'moderate'
                          ? 'In progress'
                          : 'Unstarted';

                  return (
                    <div key={item.category} className="p-3.5 sm:p-4 bg-white dark:bg-slate-900/60">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <h4 className="font-semibold text-slate-900 dark:text-white text-sm truncate">
                              {item.category}
                            </h4>
                            <span className={cn(
                              'text-[11px] font-medium',
                              item.status === 'critical'
                                ? 'text-amber-600 dark:text-amber-400'
                                : item.status === 'mastered'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-400 dark:text-slate-500'
                            )}>
                              {statusText}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                            {item.recommendation}
                          </p>
                        </div>

                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                          {item.masteryPercentage}%
                        </span>
                      </div>

                      <div className="mt-2.5 space-y-1.5">
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: Math.max(0.02, item.masteryPercentage / 100) }}
                            transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                            className={cn(
                              'h-full w-full origin-left rounded-full',
                              item.status === 'mastered'
                                ? 'bg-emerald-500'
                                : item.status === 'critical'
                                  ? 'bg-amber-500'
                                  : 'bg-blue-600'
                            )}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>{item.mastered}/{item.total} mastered · {item.accuracy}% accuracy</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <button
                              type="button"
                              onClick={() => setSelectedCategoryDetails(isSelected ? null : item.category)}
                              className="inline-flex items-center space-x-1 text-slate-500 hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
                            >
                              <Lightbulb className="w-3 h-3 text-amber-500" />
                              <span>{isSelected ? 'Hide tip' : 'Tip'}</span>
                            </button>
                            {onPracticeCategory && (
                              <button
                                type="button"
                                onClick={() => onPracticeCategory(item.category)}
                                className="inline-flex items-center space-x-0.5 text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                              >
                                <span>Practice</span>
                                <ChevronRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <AnimatePresence>
                        {isSelected && (
                          <motion.div
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0, transition: { duration: 0.16, ease: EASE_OUT_EXPO } }}
                            exit={{ opacity: 0, y: -2, transition: { duration: 0.1 } }}
                            className="mt-2.5 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-lg text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                          >
                            {item.category.includes('Numerical') && 'Use percentage change shortcuts and simplify ratios before touching the calculator.'}
                            {item.category.includes('Verbal') && 'Rely strictly on stated passage facts—never bring outside assumptions into True/False/Cannot Say items.'}
                            {item.category.includes('Logical') && 'Check movement rules first (rotation, reflection, grid shift) before tracking shape or shading changes.'}
                            {item.category.includes('Situational') && 'Prioritize ownership, transparent stakeholder communication, and structured escalation.'}
                            {!item.category.includes('Numerical') && !item.category.includes('Verbal') && !item.category.includes('Logical') && !item.category.includes('Situational') && 'Break prompts down into explicit rules or formulas to stabilize accuracy under time pressure.'}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {activeTab === 'activity' && (
            <motion.div
              key="activity"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE_OUT_EXPO } }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  7-day volume: <strong className="text-slate-900 dark:text-white">{weeklyQuestionsTotal} questions</strong>
                </span>
                <span>Target: {dailyGoal} Qs/day</span>
              </div>

              <div className="grid grid-cols-7 gap-2 sm:gap-3 pt-1">
                {last7Days.map((day, i) => {
                  const scaleRatio = Math.min(Math.max(day.questionsCount / (dailyGoal * 1.5), day.questionsCount > 0 ? 0.14 : 0.06), 1);
                  return (
                    <div key={day.dateStr} className="flex flex-col items-center space-y-2 min-w-0">
                      <div className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
                        {day.questionsCount}
                      </div>

                      <div className="w-full h-24 bg-slate-100 dark:bg-slate-800/80 rounded-lg relative overflow-hidden p-1 flex items-end">
                        <motion.div
                          initial={{ scaleY: 0 }}
                          animate={{ scaleY: scaleRatio }}
                          transition={{ duration: 0.45, ease: EASE_OUT_EXPO, delay: i * 0.03 }}
                          className={cn(
                            'w-full h-full rounded-md origin-bottom',
                            day.metGoal
                              ? 'bg-emerald-500'
                              : day.questionsCount > 0
                                ? 'bg-blue-600 dark:bg-blue-500'
                                : 'bg-slate-300 dark:bg-slate-700 opacity-40'
                          )}
                        />
                      </div>

                      <div className="text-center">
                        <div className={cn(
                          'text-[11px] font-semibold',
                          day.isToday ? 'text-blue-600 dark:text-blue-400' : 'text-slate-700 dark:text-slate-300'
                        )}>
                          {day.dayName}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 dark:text-slate-500 hidden sm:block">
                          {day.dateStr}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
