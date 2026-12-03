import { useMemo, useState } from 'react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  subDays,
  addMonths,
  subMonths,
  parseISO,
  isValid,
  isSameMonth,
  isToday,
  isFuture,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Flame, Zap } from 'lucide-react';
import { QuizSession, UserProfile } from '../types';
import { cn } from '../lib/utils';

interface StreakCalendarProps {
  userProfile: UserProfile | null;
  sessions: QuizSession[];
  onQuickStart?: () => void;
}

interface DayActivity {
  inStreak: boolean;
  sessionCount: number;
  questionsAnswered: number;
  avgScore: number | null;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MILESTONES = [3, 7, 14, 30, 60, 100];

export function StreakCalendar({ userProfile, sessions, onQuickStart }: StreakCalendarProps) {
  const today = useMemo(() => new Date(), []);
  const [viewMonth, setViewMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => format(new Date(), 'yyyy-MM-dd'));

  const currentStreak = Math.max(0, userProfile?.streak ?? 0);

  // Build lookup map of active study days from both userProfile.streak and recorded quiz sessions
  const activityMap = useMemo(() => {
    const map = new Map<string, DayActivity>();

    const ensureEntry = (key: string): DayActivity => {
      let entry = map.get(key);
      if (!entry) {
        entry = { inStreak: false, sessionCount: 0, questionsAnswered: 0, avgScore: null };
        map.set(key, entry);
      }
      return entry;
    };

    // 1. Mark consecutive days from userProfile.streak anchored at userProfile.lastActive
    if (currentStreak > 0) {
      let anchorDate = today;
      if (userProfile?.lastActive) {
        const parsed = parseISO(userProfile.lastActive);
        if (isValid(parsed)) {
          anchorDate = parsed;
        }
      }
      for (let i = 0; i < currentStreak; i++) {
        const key = format(subDays(anchorDate, i), 'yyyy-MM-dd');
        ensureEntry(key).inStreak = true;
      }
    }

    // 2. Overlay recorded quiz sessions for rich daily counts and past history
    const scoreTotals = new Map<string, number>();
    for (const session of sessions) {
      if (!session.createdAt) continue;
      const dateObj = session.createdAt instanceof Date ? session.createdAt : new Date(session.createdAt);
      if (!isValid(dateObj)) continue;
      const key = format(dateObj, 'yyyy-MM-dd');
      const entry = ensureEntry(key);
      entry.sessionCount += 1;
      entry.questionsAnswered += session.totalQuestions || 0;
      scoreTotals.set(key, (scoreTotals.get(key) || 0) + (session.score || 0));
    }

    for (const [key, totalScore] of scoreTotals.entries()) {
      const entry = map.get(key);
      if (entry && entry.sessionCount > 0) {
        entry.avgScore = Math.round(totalScore / entry.sessionCount);
      }
    }

    return map;
  }, [currentStreak, userProfile?.lastActive, sessions, today]);

  const monthStart = startOfMonth(viewMonth);
  const monthEnd = endOfMonth(viewMonth);
  const monthDays = useMemo(() => eachDayOfInterval({ start: monthStart, end: monthEnd }), [monthStart, monthEnd]);
  const leadingEmptyDays = monthStart.getDay();

  const isViewingCurrentMonth = isSameMonth(viewMonth, today);
  const todayKey = format(today, 'yyyy-MM-dd');
  const todayActivity = activityMap.get(todayKey);
  const isTodayActive = Boolean(todayActivity && (todayActivity.inStreak || todayActivity.sessionCount > 0));

  const activeDaysInMonth = useMemo(() => {
    return monthDays.reduce((count, day) => {
      const entry = activityMap.get(format(day, 'yyyy-MM-dd'));
      return entry && (entry.inStreak || entry.sessionCount > 0) ? count + 1 : count;
    }, 0);
  }, [monthDays, activityMap]);

  // Next streak milestone calculation for encouragement
  const nextMilestone = useMemo(() => {
    const target = MILESTONES.find((m) => m > currentStreak) ?? currentStreak + 30;
    const prevMilestone = [...MILESTONES].reverse().find((m) => m <= currentStreak) ?? 0;
    const span = Math.max(1, target - prevMilestone);
    const pct = Math.min(100, Math.round(((currentStreak - prevMilestone) / span) * 100));
    return {
      target,
      remaining: Math.max(0, target - currentStreak),
      pct: currentStreak === 0 ? 0 : Math.max(8, pct),
    };
  }, [currentStreak]);

  const selectedDateObj = useMemo(() => {
    const parsed = parseISO(selectedDateKey);
    return isValid(parsed) ? parsed : today;
  }, [selectedDateKey, today]);

  const selectedActivity = activityMap.get(selectedDateKey);

  const handlePrevMonth = () => setViewMonth((prev) => subMonths(prev, 1));
  const handleNextMonth = () => {
    if (!isViewingCurrentMonth) {
      setViewMonth((prev) => addMonths(prev, 1));
    }
  };
  const handleJumpToday = () => {
    setViewMonth(startOfMonth(today));
    setSelectedDateKey(todayKey);
  };

  const getEncouragementLine = () => {
    if (currentStreak === 0) {
      return 'Complete a quick session today to start a new study streak.';
    }
    if (!isTodayActive) {
      return `Log a session today to extend your ${currentStreak}-day streak.`;
    }
    if (nextMilestone.remaining === 1) {
      return `1 more day to hit your ${nextMilestone.target}-day consistency milestone.`;
    }
    return `${nextMilestone.remaining} days to your ${nextMilestone.target}-day milestone. Great rhythm.`;
  };

  return (
    <section
      aria-label="Streak Calendar"
      className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
    >
      {/* Header & Streak Metric */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              Streak Calendar
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                <Flame className="w-3.5 h-3.5 shrink-0" />
                {currentStreak} {currentStreak === 1 ? 'day' : 'days'} active streak
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {activeDaysInMonth} active {activeDaysInMonth === 1 ? 'day' : 'days'} in {format(viewMonth, 'MMM')}
              </span>
            </div>
          </div>

          {/* Month Navigation Controls */}
          <div className="flex items-center gap-1 shrink-0">
            {!isViewingCurrentMonth && (
              <button
                type="button"
                onClick={handleJumpToday}
                className="px-2 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-[84px] text-center tabular-nums">
              {format(viewMonth, 'MMM yyyy')}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              disabled={isViewingCurrentMonth}
              aria-label="Next month"
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Milestone Consistency Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-slate-600 dark:text-slate-400 truncate pr-2">
              {getEncouragementLine()}
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">
              {currentStreak}/{nextMilestone.target}d
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-500 dark:bg-amber-400 rounded-full transition-all duration-500"
              style={{ width: `${nextMilestone.pct}%` }}
            />
          </div>
        </div>
      </div>

      {/* 7-Column Calendar Grid */}
      <div>
        <div className="grid grid-cols-7 gap-1.5 mb-2 text-center">
          {WEEKDAYS.map((dayName) => (
            <div
              key={dayName}
              className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 select-none"
            >
              {dayName.slice(0, 2)}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5" role="grid" aria-label={format(viewMonth, 'MMMM yyyy')}>
          {Array.from({ length: leadingEmptyDays }).map((_, idx) => (
            <div key={`pad-${idx}`} className="aspect-square" aria-hidden="true" />
          ))}

          {monthDays.map((day) => {
            const key = format(day, 'yyyy-MM-dd');
            const activity = activityMap.get(key);
            const inStreak = Boolean(activity?.inStreak);
            const hasSessions = Boolean(activity && activity.sessionCount > 0);
            const isHighActivity = Boolean(activity && (activity.sessionCount >= 2 || activity.questionsAnswered >= 20));
            const dayIsToday = isToday(day);
            const dayIsFuture = isFuture(day) && !dayIsToday;
            const isSelected = selectedDateKey === key;

            const statusLabel = inStreak
              ? hasSessions
                ? `Active streak day, ${activity?.sessionCount} session${activity?.sessionCount === 1 ? '' : 's'}`
                : 'Active streak day'
              : hasSessions
                ? `Studied, ${activity?.sessionCount} session${activity?.sessionCount === 1 ? '' : 's'}`
                : dayIsFuture
                  ? 'Upcoming day'
                  : 'No session recorded';

            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedDateKey(key)}
                aria-label={`${format(day, 'MMMM d, yyyy')} — ${statusLabel}`}
                aria-pressed={isSelected}
                className={cn(
                  'aspect-square rounded-xl flex flex-col items-center justify-center text-xs font-semibold tabular-nums transition-colors relative cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600',
                  // Active state fill hierarchy
                  inStreak && isHighActivity
                    ? 'bg-amber-500 text-white dark:bg-amber-500 dark:text-slate-950'
                    : inStreak
                      ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200 border border-amber-300/80 dark:border-amber-500/40'
                      : hasSessions
                        ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200 border border-emerald-300/70 dark:border-emerald-500/35'
                        : dayIsFuture
                          ? 'text-slate-400/70 dark:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          : 'bg-slate-50 text-slate-600 dark:bg-slate-800/50 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800',
                  // Today ring
                  dayIsToday && !isSelected && 'ring-2 ring-blue-600 dark:ring-blue-400 ring-offset-1 ring-offset-white dark:ring-offset-slate-900',
                  // Selected highlight
                  isSelected && 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 ring-offset-white dark:ring-offset-slate-900'
                )}
              >
                <span>{format(day, 'd')}</span>
                {(inStreak || hasSessions) && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'w-1 h-1 rounded-full mt-0.5',
                      inStreak && isHighActivity
                        ? 'bg-white/90 dark:bg-slate-950/80'
                        : inStreak
                          ? 'bg-amber-600 dark:bg-amber-300'
                          : 'bg-emerald-600 dark:bg-emerald-300'
                    )}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Summary + Legend */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0 truncate text-slate-600 dark:text-slate-300 tabular-nums">
            <span className="font-semibold text-slate-900 dark:text-white">
              {format(selectedDateObj, 'EEE, MMM d')}
            </span>
            <span className="mx-1.5 text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            {selectedActivity && selectedActivity.sessionCount > 0 ? (
              <span>
                {selectedActivity.sessionCount} {selectedActivity.sessionCount === 1 ? 'session' : 'sessions'}
                {' · '}
                {selectedActivity.questionsAnswered} Qs
                {selectedActivity.avgScore !== null ? ` · ${selectedActivity.avgScore}% avg` : ''}
              </span>
            ) : selectedActivity?.inStreak ? (
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                Active streak day
              </span>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                {isFuture(selectedDateObj) && !isToday(selectedDateObj)
                  ? 'Upcoming study day'
                  : 'No activity logged'}
              </span>
            )}
          </div>

          {!isTodayActive && onQuickStart && (
            <button
              type="button"
              onClick={onQuickStart}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Study now</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-200 dark:bg-amber-500/35 border border-amber-400/70 inline-block" />
              Streak
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
              High Focus
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-200 dark:bg-emerald-500/30 border border-emerald-400/70 inline-block" />
              Past Study
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs ring-2 ring-blue-600 dark:ring-blue-400 inline-block" />
            Today
          </span>
        </div>
      </div>
    </section>
  );
}
