import React, { useState, useMemo } from 'react';
import { QuizSession } from '../types';
import {
  History,
  ArrowRight,
  Cloud,
  HardDrive,
  Play,
  Zap,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { format, isToday, isSameDay, subDays } from 'date-fns';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';
import { SPRING_TAB, TACTILE_TAP, EASE_OUT_EXPO } from '../lib/motion';

interface RecentSessionsListProps {
  sessions: QuizSession[];
  loading?: boolean;
  onViewReport: (session: QuizSession) => void;
  onStartNew: () => void;
  onQuickStart?: () => void;
}

type SessionFilter = 'all' | 'passed' | 'review';

export function RecentSessionsList({
  sessions,
  loading = false,
  onViewReport,
  onStartNew,
  onQuickStart,
}: RecentSessionsListProps) {
  const [filter, setFilter] = useState<SessionFilter>('all');
  const [showAll, setShowAll] = useState(false);

  const filteredSessions = useMemo(() => {
    if (filter === 'passed') {
      return sessions.filter(s => s.score >= 70);
    }
    if (filter === 'review') {
      return sessions.filter(s => s.score < 70);
    }
    return sessions;
  }, [sessions, filter]);

  const displayedSessions = showAll ? filteredSessions : filteredSessions.slice(0, 6);

  const stats = useMemo(() => {
    if (sessions.length === 0) return { avgAccuracy: 0, totalTime: 0, passedCount: 0, bestScore: 0 };
    const totalScore = sessions.reduce((acc, s) => acc + (s.score || 0), 0);
    const avgAccuracy = Math.round(totalScore / sessions.length);
    const totalTime = sessions.reduce((acc, s) => acc + (s.timeTaken || 0), 0);
    const passedCount = sessions.filter(s => s.score >= 70).length;
    const bestScore = Math.max(...sessions.map(s => s.score || 0));
    return { avgAccuracy, totalTime, passedCount, bestScore };
  }, [sessions]);

  const formatSessionDate = (rawDate: any) => {
    try {
      const d = rawDate instanceof Date ? rawDate : new Date(rawDate);
      if (isNaN(d.getTime())) {
        return { fullDate: 'Recently', timeString: '', relativeLabel: 'Recent' };
      }
      const fullDate = format(d, 'MMM d, yyyy');
      const timeString = format(d, 'h:mm a');
      const relativeLabel = isToday(d)
        ? 'Today'
        : isSameDay(d, subDays(new Date(), 1))
          ? 'Yesterday'
          : format(d, 'EEE');
      return { fullDate, timeString, relativeLabel };
    } catch {
      return { fullDate: 'Recently', timeString: '', relativeLabel: 'Recent' };
    }
  };

  const formatTotalTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || seconds <= 0) return '< 1m';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins === 0) return `${secs}s`;
    if (secs === 0) return `${mins}m`;
    return `${mins}m ${secs}s`;
  };

  const formatCumulativeTime = (seconds: number) => {
    if (!seconds || seconds <= 0) return '0m';
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
  };

  const filterTabs: Array<{ id: SessionFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: sessions.length },
    { id: 'passed', label: 'Passed', count: stats.passedCount },
    { id: 'review', label: 'Review', count: sessions.length - stats.passedCount },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden flex flex-col flex-1 min-w-0">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-950 dark:text-white tracking-tight">
              Recent Sessions
            </h2>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums">
              {sessions.length} recorded
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Accuracy, pacing, and full question reviews across local and cloud history
          </p>
        </div>

        {/* Spring Filter Control */}
        {sessions.length > 0 && (
          <div className="inline-flex items-center bg-slate-100/90 dark:bg-slate-800/80 p-1 rounded-xl self-start sm:self-auto shrink-0">
            {filterTabs.map((tab) => {
              const isActive = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    'relative px-2.5 py-1.5 min-h-[34px] sm:min-h-[28px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer',
                    isActive
                      ? 'text-slate-950 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sessions-filter-pill"
                      transition={SPRING_TAB}
                      className="absolute inset-0 bg-white dark:bg-slate-700 rounded-lg shadow-2xs"
                    />
                  )}
                  <span className="relative z-10 tabular-nums">
                    {tab.label} ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Unified Architectural 4-Column Summary Strip (Zero Nested Cards) */}
      {sessions.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
          <div className="px-4 sm:px-5 py-3 min-w-0">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Avg accuracy</div>
            <div className="font-mono text-base sm:text-lg font-bold text-slate-950 dark:text-white tabular-nums mt-0.5">
              {stats.avgAccuracy}%
            </div>
          </div>
          <div className="px-4 sm:px-5 py-3 min-w-0">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">High score</div>
            <div className="font-mono text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {stats.bestScore}%
            </div>
          </div>
          <div className="px-4 sm:px-5 py-3 min-w-0">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Time invested</div>
            <div className="font-mono text-base sm:text-lg font-bold text-slate-950 dark:text-white tabular-nums mt-0.5">
              {formatCumulativeTime(stats.totalTime)}
            </div>
          </div>
          <div className="px-4 sm:px-5 py-3 min-w-0">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Pass rate</div>
            <div className="font-mono text-base sm:text-lg font-bold text-slate-950 dark:text-white tabular-nums mt-0.5">
              {sessions.length > 0 ? Math.round((stats.passedCount / sessions.length) * 100) : 0}%
            </div>
          </div>
        </div>
      )}

      {/* Main List Body */}
      <div className="flex-1 flex flex-col">
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center text-slate-400 text-sm space-y-2">
            <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <span>Loading sessions...</span>
          </div>
        ) : sessions.length === 0 ? (
          <div className="py-12 px-5 flex flex-col items-center justify-center text-center space-y-4 max-w-md mx-auto">
            <History className="w-8 h-8 text-slate-400 dark:text-slate-500" />
            <div className="space-y-1">
              <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                No completed sessions yet
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                Finish a practice drill or timed simulation and your score, pacing, and answer breakdowns will appear here automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {onQuickStart && (
                <motion.button
                  type="button"
                  whileTap={TACTILE_TAP}
                  onClick={onQuickStart}
                  className="px-4 py-2.5 min-h-[44px] bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold transition-colors inline-flex items-center space-x-1.5 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  <span>Quick 15 Qs</span>
                </motion.button>
              )}
              <motion.button
                type="button"
                whileTap={TACTILE_TAP}
                onClick={onStartNew}
                className="px-4 py-2.5 min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors inline-flex items-center space-x-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start Simulation</span>
              </motion.button>
            </div>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-2 text-slate-500">
            <p className="text-sm">No sessions match the selected filter.</p>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Show all {sessions.length} sessions
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {displayedSessions.map((session, index) => {
              const { fullDate, timeString, relativeLabel } = formatSessionDate(session.createdAt);
              const totalTimeText = formatTotalTime(session.timeTaken);
              const isPassed = session.score >= 70;
              const isLocal = !session.id || session.id.startsWith('local_');
              const secPerQuestion = session.totalQuestions > 0 ? Math.round(session.timeTaken / session.totalQuestions) : 0;

              return (
                <div
                  key={session.id || `session-${index}-${session.createdAt}`}
                  className="px-5 py-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors group flex flex-col md:flex-row md:items-center justify-between gap-3.5"
                >
                  {/* Left: Unboxed Typographic Metadata */}
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {session.company ? `${session.company} Simulation` : 'Aptitude Simulation'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {relativeLabel}, {fullDate}{timeString ? ` · ${timeString}` : ''}
                      </span>
                      <span
                        className="inline-flex items-center text-slate-400 dark:text-slate-500"
                        title={isLocal ? 'Saved locally on this device' : 'Synced to cloud'}
                      >
                        {isLocal ? <HardDrive className="w-3 h-3" /> : <Cloud className="w-3 h-3 text-emerald-500" />}
                      </span>
                    </div>

                    {session.categoriesAttempted && session.categoriesAttempted.length > 0 && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {session.categoriesAttempted.join(' · ')}
                      </div>
                    )}
                  </div>

                  {/* Right: Tabular Duration, Score & Action */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between md:justify-end gap-4 sm:gap-6 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 dark:border-slate-800/80">
                    <div className="text-left sm:text-right min-w-[76px]">
                      <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                        {totalTimeText}
                      </div>
                      {secPerQuestion > 0 && (
                        <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                          ~{secPerQuestion}s/q
                        </div>
                      )}
                    </div>

                    <div className="text-left sm:text-right min-w-[104px]">
                      <div className="flex items-baseline sm:justify-end gap-1.5">
                        <span className={cn(
                          'font-mono text-base font-bold tabular-nums',
                          isPassed ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                        )}>
                          {session.score}%
                        </span>
                        <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                          {session.correctAnswers}/{session.totalQuestions}
                        </span>
                      </div>
                      <div className="w-24 bg-slate-100 dark:bg-slate-800 h-1 rounded-full overflow-hidden mt-1.5 sm:ml-auto">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: Math.min(1, Math.max(0.05, session.score / 100)) }}
                          transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
                          className={cn(
                            'h-full w-full origin-left rounded-full',
                            isPassed ? 'bg-emerald-500' : 'bg-amber-500'
                          )}
                        />
                      </div>
                    </div>

                    <motion.button
                      type="button"
                      whileTap={TACTILE_TAP}
                      onClick={() => onViewReport(session)}
                      className="w-full sm:w-auto px-3.5 py-2 min-h-[44px] sm:min-h-[36px] bg-slate-100 hover:bg-slate-900 dark:bg-slate-800 dark:hover:bg-white text-slate-800 hover:text-white dark:text-slate-200 dark:hover:text-slate-950 rounded-xl text-xs font-semibold transition-colors inline-flex items-center justify-center space-x-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <span>Review</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </motion.button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filteredSessions.length > 6 && (
          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 text-center">
            <button
              type="button"
              onClick={() => setShowAll(prev => !prev)}
              className="inline-flex items-center space-x-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-1 cursor-pointer"
            >
              <span>{showAll ? 'Show fewer sessions' : `View all ${filteredSessions.length} sessions`}</span>
              {showAll ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
