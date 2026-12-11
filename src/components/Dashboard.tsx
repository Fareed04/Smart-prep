import React, { useEffect, useState, useMemo } from 'react';
import Markdown from 'react-markdown';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType, isFirestoreQuotaExceeded, FIRESTORE_DATABASE_UPGRADE_URL, FIRESTORE_PRICING_URL } from '../lib/firebase';
import { getLocalQuizSessions } from './ReportScreen';
import { QuizSession, Question, QuestionProgress, UserProfile } from '../types';
import { Play, TrendingUp, Target, AlertCircle, Award, Flame, Zap, Trophy, Star, Sparkles, Database, ExternalLink, X, CheckCircle2, Building2, ArrowRight, ArrowUpRight } from 'lucide-react';
import { format, isToday } from 'date-fns';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { motion } from 'motion/react';
import { StudyRoadmap } from './StudyRoadmap';
import { RecentSessionsList } from './RecentSessionsList';
import { StreakCalendar } from './StreakCalendar';
import { cn } from '../lib/utils';
import { EASE_OUT_EXPO, TACTILE_TAP, STAGGER_CONTAINER, STAGGER_ITEM } from '../lib/motion';

interface DashboardProps {
  onStartNew: () => void;
  onQuickStart: () => void;
  onStartZen?: () => void;
  onUpgradePool?: () => void;
  onViewReport: (session: QuizSession) => void;
  onOpenStudyHub: () => void;
  onOpenCompanyIntel?: (company?: string) => void;
  onPracticeCategory?: (category: string) => void;
  errorMessage?: string | null;
  pool: Question[];
  progress: Record<string, QuestionProgress>;
  userProfile: UserProfile | null;
}

const EMPLOYER_PRESETS = ['KPMG', 'PwC', 'Deloitte', 'EY', 'Goldman Sachs', 'McKinsey', 'Google'];

export function Dashboard({ onStartNew, onQuickStart, onStartZen, onUpgradePool, onViewReport, onOpenStudyHub, onOpenCompanyIntel, onPracticeCategory, errorMessage, pool, progress, userProfile }: DashboardProps) {
  const [sessions, setSessions] = useState<QuizSession[]>(() => getLocalQuizSessions());
  const [loading, setLoading] = useState(false);
  const [studyTips, setStudyTips] = useState<string | null>(null);
  const [showQuotaBanner, setShowQuotaBanner] = useState(true);

  useEffect(() => {
    const local = getLocalQuizSessions();
    if (local.length > 0) {
      setSessions(local.map(loc => ({
        ...loc,
        createdAt: loc.createdAt ? new Date(loc.createdAt) : new Date(),
      })));
    }

    if (!auth.currentUser) return;

    const q = query(
      collection(db, 'quizSessions'),
      where('userId', '==', auth.currentUser.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const cloudData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        createdAt: doc.data().createdAt?.toDate ? doc.data().createdAt.toDate() : (doc.data().createdAt ? new Date(doc.data().createdAt) : new Date()),
      })) as QuizSession[];

      const merged = [...cloudData];
      const localSessions = getLocalQuizSessions();
      for (const loc of localSessions) {
        const locDate = loc.createdAt ? new Date(loc.createdAt) : new Date();
        const alreadyInCloud = merged.some(m => m.id === loc.id || (m.createdAt && new Date(m.createdAt).getTime() === locDate.getTime()));
        if (!alreadyInCloud) {
          merged.push({
            ...loc,
            createdAt: locDate,
          });
        }
      }
      merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setSessions(merged);
      setLoading(false);
    }, (error) => {
      console.warn('Unable to sync sessions from cloud; using local offline storage:', error);
      try {
        handleFirestoreError(error, OperationType.LIST, 'quizSessions');
      } catch {
        // Quota or network error handled gracefully
      }
      setLoading(false);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const averageScore = sessions.length > 0
    ? Math.round(sessions.reduce((acc, s) => acc + s.score, 0) / sessions.length)
    : 0;

  const totalQuestionsAnswered = sessions.reduce((acc, s) => acc + s.totalQuestions, 0);

  const totalPoolSize = pool.length;
  const masteredCount = Object.values(progress).filter(p => p.mastered).length;
  const masteryPercentage = totalPoolSize > 0 ? Math.round((masteredCount / totalPoolSize) * 100) : 0;

  const getRank = (level: number) => {
    if (level >= 76) return 'Partner';
    if (level >= 51) return 'Director';
    if (level >= 36) return 'Senior Manager';
    if (level >= 21) return 'Manager';
    if (level >= 11) return 'Senior Associate';
    if (level >= 6) return 'Associate';
    return 'Intern';
  };

  const xpProgress = userProfile ? (userProfile.xp % 1000) / 10 : 0;

  const questionsAnsweredToday = useMemo(() => {
    return sessions
      .filter(s => isToday(s.createdAt))
      .reduce((total, session) => total + session.totalQuestions, 0);
  }, [sessions]);

  const dailyGoal = userProfile?.dailyGoal || 20;
  const goalProgress = Math.min((questionsAnsweredToday / dailyGoal) * 100, 100);

  const chartData = [...sessions]
    .slice(0, 10)
    .reverse()
    .map((session) => ({
      name: format(session.createdAt, 'MMM d'),
      score: session.score,
    }));

  const numericalQuestions = pool.filter(q => q.category === 'Numerical Reasoning');
  const masteredNumerical = numericalQuestions.filter(q => progress[q.id]?.mastered).length;
  const isNumericalMaster = numericalQuestions.length > 0 && (masteredNumerical / numericalQuestions.length) >= 0.5;

  const verbalQuestions = pool.filter(q => q.category === 'Verbal Reasoning');
  const masteredVerbal = verbalQuestions.filter(q => progress[q.id]?.mastered).length;
  const isVerbalMaster = verbalQuestions.length > 0 && (masteredVerbal / verbalQuestions.length) >= 0.5;

  const isEarlyBird = sessions.some(s => new Date(s.createdAt).getHours() < 8);
  const isNightOwl = sessions.some(s => new Date(s.createdAt).getHours() >= 22);
  const tenDayStreak = (userProfile?.streak || 0) >= 10;

  const badges = [
    { id: 'first', title: 'First Steps', active: sessions.length > 0, desc: 'Complete 1 simulation' },
    { id: 'streak3', title: 'Consistent', active: (userProfile?.streak || 0) >= 3, desc: 'Maintain a 3-day streak' },
    { id: 'streak10', title: 'Unstoppable', active: tenDayStreak, desc: 'Maintain a 10-day streak' },
    { id: 'early', title: 'Early Bird', active: isEarlyBird, desc: 'Practice before 8:00 AM' },
    { id: 'night', title: 'Night Owl', active: isNightOwl, desc: 'Practice after 10:00 PM' },
    { id: 'numerical', title: 'Numbers Whiz', active: isNumericalMaster, desc: 'Master 50% of Numerical' },
    { id: 'verbal', title: 'Wordsmith', active: isVerbalMaster, desc: 'Master 50% of Verbal' },
    { id: 'master5', title: 'Rising Star', active: masteredCount >= 5, desc: 'Master 5 unique questions' },
  ];

  const unlockedBadgesCount = badges.filter(b => b.active).length;
  const userDisplayName = auth.currentUser?.displayName || (auth.currentUser?.email ? auth.currentUser.email.split('@')[0] : '');

  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="show"
      className="max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8"
    >
      {/* Editorial Header & Disciplined Action Hierarchy */}
      <motion.div
        variants={STAGGER_ITEM}
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="space-y-2 min-w-0">
          {userProfile && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center space-x-1.5 text-slate-700 dark:text-slate-300 font-semibold tabular-nums">
                <Flame className={cn('w-3.5 h-3.5', userProfile.streak > 0 ? 'text-orange-500' : 'text-slate-400')} />
                <span>{userProfile.streak} day streak</span>
              </span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="inline-flex items-center space-x-1.5 tabular-nums">
                <Award className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{getRank(userProfile.level)}</span>
                <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">Lv.{userProfile.level}</span>
              </span>
              {totalPoolSize > 0 && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-mono text-[11px] tabular-nums">{totalPoolSize} questions indexed</span>
                </>
              )}
            </div>
          )}

          <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-extrabold text-slate-950 dark:text-white tracking-tight leading-[1.08] truncate">
            Welcome back{userDisplayName ? `, ${userDisplayName}` : ''}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
            Pick up your study roadmap, launch a timed sprint, or brief yourself on a target firm.
          </p>
        </div>

        {/* Disciplined Controls: 1 Primary CTA + Quiet Hairline Secondaries */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto shrink-0">
          <motion.button
            type="button"
            whileTap={TACTILE_TAP}
            onClick={onQuickStart}
            className="inline-flex items-center justify-center space-x-2 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 px-3.5 sm:px-4 py-2.5 rounded-xl font-semibold transition-colors border border-slate-200/90 dark:border-slate-800 text-xs sm:text-sm cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            <Zap className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Quick 15 Qs</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={TACTILE_TAP}
            onClick={onStartZen ? onStartZen : onStartNew}
            className="inline-flex items-center justify-center space-x-2 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 px-3.5 sm:px-4 py-2.5 rounded-xl font-semibold transition-colors border border-slate-200/90 dark:border-slate-800 text-xs sm:text-sm cursor-pointer min-h-[44px] whitespace-nowrap"
            title="Start a distraction-free Zen Assessment"
          >
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Zen Quiz</span>
          </motion.button>

          {onOpenCompanyIntel && (
            <motion.button
              type="button"
              whileTap={TACTILE_TAP}
              onClick={() => onOpenCompanyIntel('KPMG')}
              className="inline-flex items-center justify-center space-x-2 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 px-3.5 sm:px-4 py-2.5 rounded-xl font-semibold transition-colors border border-slate-200/90 dark:border-slate-800 text-xs sm:text-sm cursor-pointer min-h-[44px] whitespace-nowrap"
              title="Research organization background, culture & assessment style"
            >
              <Building2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Company Intel</span>
            </motion.button>
          )}

          <motion.button
            type="button"
            whileTap={TACTILE_TAP}
            onClick={onStartNew}
            className="inline-flex items-center justify-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white px-4 sm:px-5 py-2.5 rounded-xl font-semibold transition-colors shadow-xs text-xs sm:text-sm cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current shrink-0" />
            <span>New Simulation</span>
          </motion.button>
        </div>
      </motion.div>

      {/* Cloud Quota Notice (Quiet Architectural Callout) */}
      {isFirestoreQuotaExceeded && showQuotaBanner && (
        <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 rounded-2xl p-4 sm:p-5 relative">
          <button
            type="button"
            onClick={() => setShowQuotaBanner(false)}
            aria-label="Dismiss banner"
            className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="flex items-start space-x-3.5 pr-8">
            <Database className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Local storage active — daily cloud write quota reached
              </div>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                Your assessments, scores, answers, and study progress are safely preserved on this device. Cloud sync resumes automatically when limits reset.
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs">
                <a
                  href={FIRESTORE_DATABASE_UPGRADE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-1 font-semibold text-amber-800 dark:text-amber-300 hover:underline"
                >
                  <span>Upgrade quota settings</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href={FIRESTORE_PRICING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center space-x-1 font-medium text-slate-600 dark:text-slate-400 hover:underline"
                >
                  <span>Spark plan limits</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {errorMessage && !errorMessage.includes('quota') && !errorMessage.includes('Quota') && (
        <div className="bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 p-4 rounded-2xl flex items-start space-x-3 border border-red-200/80 dark:border-red-900/50">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <p className="text-sm font-medium leading-relaxed">{errorMessage}</p>
        </div>
      )}

      {studyTips && (
        <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 flex items-start space-x-4">
          <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-1" />
          <div className="space-y-2 flex-1 min-w-0">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Study Recommendations</h3>
            <div className="prose prose-sm dark:prose-invert max-w-none prose-p:leading-relaxed">
              <Markdown>{studyTips}</Markdown>
            </div>
          </div>
        </div>
      )}

      {/* ASYMMETRIC BENTO GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7">
        {/* ROW 1: Hero Study Roadmap (8 cols) & Daily Target + Progression (4 cols) */}
        <motion.div variants={STAGGER_ITEM} className="lg:col-span-7 xl:col-span-8 flex flex-col min-w-0">
          <StudyRoadmap
            pool={pool}
            progress={progress}
            sessions={sessions}
            userProfile={userProfile}
            onPracticeCategory={onPracticeCategory}
            onOpenStudyHub={onOpenStudyHub}
          />
        </motion.div>

        <motion.div variants={STAGGER_ITEM} className="lg:col-span-5 xl:col-span-4 space-y-6 flex flex-col min-w-0">
          {/* Daily Goal Card */}
          {userProfile && (
            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">Daily Target</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    Goal: {dailyGoal} questions today
                  </p>
                </div>
                <Target className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </div>

              <div className="flex items-center justify-center my-2">
                <div className="relative w-32 h-32">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      className="stroke-slate-100 dark:stroke-slate-800"
                      strokeWidth="7"
                      fill="none"
                    />
                    <motion.circle
                      cx="50"
                      cy="50"
                      r="40"
                      className="stroke-emerald-500"
                      strokeWidth="7"
                      fill="none"
                      strokeLinecap="round"
                      strokeDasharray={`${2 * Math.PI * 40}`}
                      initial={{ strokeDashoffset: 2 * Math.PI * 40 }}
                      animate={{ strokeDashoffset: 2 * Math.PI * 40 * (1 - goalProgress / 100) }}
                      transition={{ duration: 0.9, ease: EASE_OUT_EXPO, delay: 0.15 }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    {goalProgress >= 100 ? (
                      <div className="text-emerald-600 dark:text-emerald-400 text-center">
                        <Trophy className="w-7 h-7 mx-auto" />
                        <span className="text-[11px] font-semibold block mt-1">Complete</span>
                      </div>
                    ) : (
                      <>
                        <span className="font-display text-3xl font-extrabold text-slate-950 dark:text-white leading-none tabular-nums">
                          {questionsAnsweredToday}
                        </span>
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                          of {dailyGoal}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <p className="text-xs text-center font-medium text-slate-500 dark:text-slate-400 mt-2">
                {goalProgress >= 100 ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Daily target completed.</span>
                ) : (
                  <span className="tabular-nums">{dailyGoal - questionsAnsweredToday} remaining to hit today&apos;s pace.</span>
                )}
              </p>
            </div>
          )}

          {/* Unified Level XP & Pool Mastery Progression Card */}
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 space-y-5 flex-1 flex flex-col justify-center">
            {userProfile && (
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <Zap className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      Level {userProfile.level} progression
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                    {Math.round(xpProgress)}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: Math.max(0.02, xpProgress / 100) }}
                    transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
                    className="h-full w-full bg-blue-600 dark:bg-blue-500 rounded-full origin-left"
                  />
                </div>
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {userProfile.xp % 1000} / 1,000 XP to Level {userProfile.level + 1}
                </div>
              </div>
            )}

            {totalPoolSize > 0 && (
              <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <Star className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      Question bank mastery
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
                    {masteryPercentage}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: Math.max(0.02, masteryPercentage / 100) }}
                    transition={{ duration: 0.7, ease: EASE_OUT_EXPO, delay: 0.08 }}
                    className="h-full w-full bg-amber-500 rounded-full origin-left"
                  />
                </div>
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {masteredCount} of {totalPoolSize} questions mastered
                </div>
              </div>
            )}
          </div>
        </motion.div>

        {/* QUIETER EDITORIAL COMPANY INTEL BAND (Full-width architectural strip) */}
        {onOpenCompanyIntel && (
          <motion.div
            variants={STAGGER_ITEM}
            className="lg:col-span-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 min-w-0"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-2 min-w-0 max-w-3xl">
                <div className="flex items-center space-x-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>Employer Intelligence Dossiers</span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-950 dark:text-white tracking-tight">
                  Research firm culture, values matrices, and assessment style
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Generate targeted briefs covering business models, 2024–2026 strategic priorities, and interview talking points before sitting a firm&apos;s exam.
                </p>

                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 pt-1">
                  <span className="text-xs text-slate-400 dark:text-slate-500 mr-1">Quick briefs:</span>
                  {EMPLOYER_PRESETS.map((company) => (
                    <button
                      key={company}
                      type="button"
                      onClick={() => onOpenCompanyIntel(company)}
                      className="inline-flex items-center space-x-0.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/80 hover:bg-emerald-50 hover:text-emerald-800 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-300 transition-colors cursor-pointer tactile-press"
                    >
                      <span>{company}</span>
                      <ArrowUpRight className="w-3 h-3 opacity-60" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0 lg:w-56">
                <motion.button
                  type="button"
                  whileTap={TACTILE_TAP}
                  onClick={() => onOpenCompanyIntel('KPMG')}
                  className="w-full min-h-[44px] inline-flex items-center justify-center space-x-2 bg-slate-950 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-950 font-semibold px-4 py-2.5 rounded-xl transition-colors cursor-pointer text-sm whitespace-nowrap"
                >
                  <span>Open KPMG Brief</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={TACTILE_TAP}
                  onClick={() => onOpenCompanyIntel()}
                  className="w-full min-h-[44px] inline-flex items-center justify-center bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium px-4 py-2 rounded-xl transition-colors border border-slate-200 dark:border-slate-700 cursor-pointer text-xs whitespace-nowrap"
                >
                  Search another employer
                </motion.button>
              </div>
            </div>
          </motion.div>
        )}

        {/* ROW 2: Unified Metric Strip + Performance Trend (8 cols) & Monthly Streak Calendar (4 cols) */}
        <motion.div variants={STAGGER_ITEM} className="lg:col-span-7 xl:col-span-8 space-y-5 flex flex-col min-w-0">
          {/* Unified Architectural 3-Column KPI Strip */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 grid grid-cols-3 divide-x divide-slate-200/80 dark:divide-slate-800/80">
            <div className="p-4 sm:p-5 min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Average score</div>
              <div className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white mt-1 tabular-nums">
                {averageScore}%
              </div>
            </div>
            <div className="p-4 sm:p-5 min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Question bank</div>
              <div className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white mt-1 tabular-nums">
                {totalPoolSize}
              </div>
            </div>
            <div className="p-4 sm:p-5 min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">Total answered</div>
              <div className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white mt-1 tabular-nums">
                {totalQuestionsAnswered}
              </div>
            </div>
          </div>

          {/* Performance Trend Chart */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 space-y-4 flex-1 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2 min-w-0">
                <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white truncate">
                  Score trajectory
                </h2>
              </div>
              {sessions.length > 0 && (
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  Latest {sessions[0].score}%
                </span>
              )}
            </div>
            <div className="h-48 sm:h-52 w-full min-w-0">
              {sessions.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 6, right: 16, left: -20, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#64748b" opacity={0.16} vertical={false} />
                    <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} dy={8} />
                    <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} domain={[0, 100]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid rgba(148,163,184,0.2)',
                        borderRadius: '10px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      itemStyle={{ color: '#60a5fa', fontWeight: 600 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="score"
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#2563eb', strokeWidth: 2, stroke: '#ffffff' }}
                      activeDot={{ r: 5.5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-slate-400 dark:text-slate-500 text-center px-4">
                  Complete your first simulation to plot score progression
                </div>
              )}
            </div>
          </div>
        </motion.div>

        {/* Streak Calendar in Row 2 (Right side) */}
        <motion.div variants={STAGGER_ITEM} className="lg:col-span-5 xl:col-span-4 flex flex-col min-w-0">
          <StreakCalendar
            userProfile={userProfile}
            sessions={sessions}
            onQuickStart={onQuickStart}
          />
        </motion.div>

        {/* ROW 3: Recent Sessions (8 cols) & Milestones (4 cols) */}
        <motion.div variants={STAGGER_ITEM} className="lg:col-span-7 xl:col-span-8 flex flex-col min-w-0">
          <RecentSessionsList
            sessions={sessions}
            loading={loading}
            onViewReport={onViewReport}
            onStartNew={onStartNew}
            onQuickStart={onQuickStart}
          />
        </motion.div>

        {/* Milestones in Row 3 (4 cols) — Single-Elevation Hairline Rows */}
        <motion.div
          variants={STAGGER_ITEM}
          className="lg:col-span-5 xl:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 flex flex-col overflow-hidden min-w-0"
        >
          <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 shrink-0 flex items-baseline justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white truncate">Milestones</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Earned through consistent practice</p>
            </div>
            <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
              {unlockedBadgesCount}/{badges.length}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 overflow-y-auto flex-1 overscroll-contain-y gpu-scroll" data-lenis-prevent>
            {badges.map((badge, idx) => (
              <div
                key={badge.id}
                className={cn(
                  'px-5 py-3.5 flex items-center justify-between gap-3 transition-colors',
                  badge.active ? 'opacity-100' : 'opacity-50'
                )}
              >
                <div className="flex items-baseline gap-3 min-w-0">
                  <span className="font-mono text-[11px] font-medium text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {badge.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {badge.desc}
                    </div>
                  </div>
                </div>
                {badge.active ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-600 shrink-0">Locked</span>
                )}
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}
