import React, { useEffect, useState, useRef } from 'react';
import { Trophy, Target, AlertCircle, RotateCcw, CheckCircle2, Zap, Download, Clock, Share2, Copy, ArrowLeft } from 'lucide-react';
import { QuizState } from '../types';
import confetti from 'canvas-confetti';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType, canWriteToFirestore, isFirestoreQuotaExceeded, markFirestoreQuotaExceeded } from '../lib/firebase';
import { cn } from '../lib/utils';
import { motion } from 'motion/react';
import { TACTILE_TAP } from '../lib/motion';
import jsPDF from 'jspdf';
import { toPng } from 'html-to-image';

export const STORAGE_KEY_LOCAL_SESSIONS = 'smartprep_local_sessions';

export function saveLocalQuizSession(session: any) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LOCAL_SESSIONS);
    const list: any[] = raw ? JSON.parse(raw) : [];
    const exists = list.some(s => s.id === session.id || (s.createdAt && new Date(s.createdAt).getTime() === new Date(session.createdAt).getTime()));
    if (!exists) {
      list.unshift(session);
      localStorage.setItem(STORAGE_KEY_LOCAL_SESSIONS, JSON.stringify(list.slice(0, 50)));
    }
  } catch (e) {
    console.warn("Failed to save local session", e);
  }
}

export function getLocalQuizSessions(): any[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LOCAL_SESSIONS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

interface ReportScreenProps {
  state: QuizState;
  onRestart: () => void;
  onDashboard: () => void;
  isViewingPastReport?: boolean;
  company?: string;
}

export function ReportScreen({ state, onRestart, onDashboard, isViewingPastReport = false, company }: ReportScreenProps) {
  const totalQuestions = state.questions.length;
  const correctAnswers = state.questions.filter(q => state.answers[q.id] === q.answer).length;
  const score = Math.round((correctAnswers / totalQuestions) * 100);
  const timeTaken = (60 * 60) - state.timeRemaining;
  const [isSaved, setIsSaved] = useState(isViewingPastReport);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isLocalOnlySave, setIsLocalOnlySave] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareSuccess, setShareSuccess] = useState(false);
  const saveInProgress = useRef(false);
  const reportRef = useRef<HTMLDivElement>(null);

  // XP is calculated in App.tsx but we can mirror the logic here for display
  const gainedXp = (correctAnswers * 50) + 200;

  useEffect(() => {
    if (score >= 70 && !isViewingPastReport) {
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 }
      });
    }

    // Save session: Always save locally first so user data is never lost
    const saveSession = async () => {
      if (isSaved || isViewingPastReport || saveInProgress.current) return;
      saveInProgress.current = true;
      
      const categories = Array.from(new Set(state.questions.map(q => q.category)));
      const localId = 'local_' + (state.sessionId || Date.now().toString());
      
      const sessionData = {
        id: localId,
        userId: auth.currentUser?.uid || 'guest',
        score,
        correctAnswers,
        totalQuestions,
        timeTaken,
        categoriesAttempted: categories,
        company: company || 'All',
        questions: JSON.stringify(state.questions),
        answers: JSON.stringify(state.answers),
        isPracticeMode: state.isPracticeMode || false,
        isMockAssessment: !state.isPracticeMode && state.questions.length >= 10,
        isAdaptive: !!state.isAdaptive,
        createdAt: new Date()
      };

      // Guaranteed local persistence
      saveLocalQuizSession(sessionData);
      setIsSaved(true);

      // Cloud sync attempt if permitted
      if (auth.currentUser && canWriteToFirestore()) {
        try {
          await addDoc(collection(db, 'quizSessions'), {
            ...sessionData,
            createdAt: serverTimestamp()
          });
          setSaveError(null);
          setIsLocalOnlySave(false);
        } catch (error: any) {
          console.warn("Cloud save was skipped or failed; data remains intact locally:", error);
          saveInProgress.current = false;
          const errStr = error?.message || error?.code || '';
          if (errStr.includes('Quota') || errStr.includes('resource-exhausted')) {
            markFirestoreQuotaExceeded();
            setIsLocalOnlySave(true);
            setSaveError(null);
          } else {
            try {
              handleFirestoreError(error, OperationType.WRITE, 'quizSessions');
            } catch (e: any) {
              setSaveError(e.message);
            }
          }
        }
      } else {
        if (isFirestoreQuotaExceeded) {
          setIsLocalOnlySave(true);
        }
      }
    };

    saveSession();
  }, [score, correctAnswers, totalQuestions, timeTaken, state.questions, isSaved, isViewingPastReport, company, state.isPracticeMode, state.isAdaptive, state.answers]);

  const handleRetrySave = async () => {
    if (!auth.currentUser || isViewingPastReport || saveInProgress.current) return;
    if (!canWriteToFirestore()) {
      setIsLocalOnlySave(true);
      return;
    }
    saveInProgress.current = true;
    setSaveError(null);
    try {
      const categories = Array.from(new Set(state.questions.map(q => q.category)));
      await addDoc(collection(db, 'quizSessions'), {
        userId: auth.currentUser.uid,
        score,
        correctAnswers,
        totalQuestions,
        timeTaken,
        categoriesAttempted: categories,
        company: company || 'All',
        questions: JSON.stringify(state.questions),
        answers: JSON.stringify(state.answers),
        isPracticeMode: state.isPracticeMode || false,
        isMockAssessment: !state.isPracticeMode && state.questions.length >= 10,
        isAdaptive: !!state.isAdaptive,
        createdAt: serverTimestamp()
      });
      setIsSaved(true);
      setIsLocalOnlySave(false);
      setSaveError(null);
    } catch (error: any) {
      console.error("Error saving quiz session on retry:", error);
      saveInProgress.current = false;
      const errStr = error?.message || error?.code || '';
      if (errStr.includes('Quota') || errStr.includes('resource-exhausted')) {
        markFirestoreQuotaExceeded();
        setIsLocalOnlySave(true);
        setSaveError(null);
      } else {
        try {
          handleFirestoreError(error, OperationType.WRITE, 'quizSessions');
        } catch (e: any) {
          setSaveError(e.message);
        }
      }
    }
  };

  const exportToPDF = async () => {
    if (!reportRef.current) return;
    setIsExporting(true);
    try {
      const imgData = await toPng(reportRef.current, {
        pixelRatio: 2,
        backgroundColor: document.documentElement.classList.contains('dark') ? '#020617' : '#f8fafc',
      });
      
      const width = reportRef.current.offsetWidth;
      const height = reportRef.current.offsetHeight;

      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (height * pdfWidth) / width;
      
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`SmartPrep-Report-${new Date().getTime()}.pdf`);
    } catch (e) {
      console.error("Export failed", e);
    } finally {
      setIsExporting(false);
    }
  };

  const handleShare = async () => {
    setIsSharing(true);
    const text = `I scored ${score}% (${correctAnswers}/${totalQuestions}) on the ${company || 'Smart-Prep'} assessment simulation in ${Math.floor(timeTaken / 60)}m ${timeTaken % 60}s! 🎯`;
    
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Smart-Prep Assessment Result',
          text: text,
        });
      } else {
        await navigator.clipboard.writeText(text);
      }
      setShareSuccess(true);
    } catch (err) {
      console.error('Error sharing:', err);
    } finally {
      setIsSharing(false);
      setTimeout(() => setShareSuccess(false), 3000);
    }
  };

  // Calculate weakness report
  const categoryStats = state.questions.reduce((acc, q) => {
    if (!acc[q.category]) {
      acc[q.category] = { total: 0, correct: 0, timeSpent: 0 };
    }
    acc[q.category].total++;
    if (state.answers[q.id] === q.answer) {
      acc[q.category].correct++;
    }
    if (state.timeSpentPerQuestion && state.timeSpentPerQuestion[q.id]) {
      acc[q.category].timeSpent += state.timeSpentPerQuestion[q.id];
    }
    return acc;
  }, {} as Record<string, { total: number; correct: number; timeSpent: number }>);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}m ${s.toString().padStart(2, '0')}s`;
  };

  const weaknesses = Object.entries(categoryStats)
    .map(([category, stats]) => ({
      category,
      score: (stats.correct / stats.total) * 100,
      total: stats.total
    }))
    .filter(stat => stat.score < 80) // Consider a weakness if below 80%
    .sort((a, b) => a.score - b.score)
    .slice(0, 3); // Top 1-3 categories

  const getActionableAdvice = (category: string) => {
    const adviceMap: Record<string, string> = {
      'Numerical Reasoning': 'Brush up on mental math shortcuts and percentage calculations. Practice GMAT-style Quantitative questions.',
      'Data Analysis': 'Focus on reading charts and tables quickly. Practice identifying trends and performing multi-step calculations.',
      'Reading Comprehension': 'Improve your reading speed and focus on identifying the main point. Look for signal words in the text.',
      'Sentence Correction': 'Review core grammar rules (Subject-Verb Agreement, Parallelism). Practice identifying "conciseness" errors.',
      'Antonyms/Synonyms': 'Build your vocabulary through consistent reading. Focus on understanding word roots and context clues.',
      'Critical Reasoning': 'Learn to map arguments. Practice identifying assumptions and weakening/strengthening factors.',
      'Current Affairs': 'Review Nigerian and global political/economic facts for 2024-2026. Focus on key leadership and policy changes.',
      'Soft Skills / Situational Judgment': 'Study generic core values and professional ethics. Focus on empathy, leadership, and conflict resolution.',
    };
    return adviceMap[category] || 'You need more practice here. Focus on "Work Smarter" tactics for this section.';
  };

  const RECOMMENDED_TIMES: Record<string, number> = {
    'Numerical Reasoning': 60,
    'Verbal Reasoning': 45,
    'Logical Reasoning': 60,
    'Situational Judgement': 45,
    'Reading Comprehension': 90,
    'Abstract Reasoning': 60,
    'Data Analysis': 75,
    'Sentence Correction': 30,
    'Critical Reasoning': 75,
  };

  return (
    <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <motion.button
          type="button"
          whileTap={TACTILE_TAP}
          onClick={onDashboard}
          className="inline-flex items-center space-x-2 px-4 py-2 min-h-[42px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors group cursor-pointer"
          aria-label="Back to Dashboard"
        >
          <ArrowLeft className="w-4 h-4 text-slate-500 dark:text-slate-400 group-hover:-translate-x-0.5 transition-transform" />
          <span className="text-sm font-semibold">Dashboard</span>
        </motion.button>

        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            type="button"
            whileTap={TACTILE_TAP}
            onClick={handleShare}
            disabled={isSharing}
            className="inline-flex items-center space-x-2 px-3.5 py-2 min-h-[42px] bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {shareSuccess ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            ) : navigator.share ? (
              <Share2 className="w-4 h-4" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            <span className="text-xs sm:text-sm font-semibold">
              {shareSuccess ? 'Shared' : isSharing ? 'Sharing...' : 'Share'}
            </span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={TACTILE_TAP}
            onClick={exportToPDF}
            disabled={isExporting}
            className="inline-flex items-center space-x-2 px-3.5 py-2 min-h-[42px] bg-slate-950 dark:bg-white text-white dark:text-slate-950 rounded-xl hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span className="text-xs sm:text-sm font-semibold">{isExporting ? 'Exporting...' : 'Download PDF'}</span>
          </motion.button>
        </div>
      </div>

      <div ref={reportRef} className="space-y-6 sm:space-y-8 bg-[#f8f9fb] dark:bg-slate-950 p-1 sm:p-2 rounded-2xl">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="space-y-1.5">
            <div className="inline-flex items-center space-x-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <Trophy className="w-4 h-4" />
              <span>{company && company !== 'All' ? `${company} Assessment Report` : 'Assessment Report'}</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-950 dark:text-white tracking-tight">
              Simulation Complete
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
              Detailed accuracy breakdown, pacing benchmarks, and question-by-question review.
            </p>
          </div>
        </div>

        {isLocalOnlySave && (
          <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 text-blue-800 dark:text-blue-200 p-4 rounded-xl flex items-start space-x-3">
            <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm leading-relaxed">
              <span className="font-semibold">Saved locally on this device.</span> Daily cloud write quota was reached; sync resumes automatically once reset.
            </div>
          </div>
        )}

        {saveError && !isLocalOnlySave && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 p-4 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-start space-x-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <p className="text-sm">Notice: {saveError} (Saved locally, but cloud sync failed).</p>
            </div>
            <button
              type="button"
              onClick={handleRetrySave}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer"
            >
              Retry Sync
            </button>
          </div>
        )}

        {/* Unified Architectural Score Strip */}
        <div className={cn(
          'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 grid divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800/80',
          isViewingPastReport ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
        )}>
          <div className="p-5 min-w-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Final score</div>
            <div className="font-display text-3xl sm:text-4xl font-extrabold text-slate-950 dark:text-white mt-1 tabular-nums">
              {score}%
            </div>
          </div>
          <div className="p-5 min-w-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Correct answers</div>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="font-display text-3xl sm:text-4xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {correctAnswers}
              </span>
              <span className="font-mono text-sm text-slate-400 dark:text-slate-500 tabular-nums">
                /{totalQuestions}
              </span>
            </div>
          </div>
          <div className="p-5 min-w-0">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Time used</div>
            <div className="font-display text-3xl sm:text-4xl font-extrabold text-slate-950 dark:text-white mt-1 tabular-nums">
              {Math.floor(timeTaken / 60)}m <span className="text-xl text-slate-400 font-mono">{timeTaken % 60}s</span>
            </div>
          </div>
          {!isViewingPastReport && (
            <div className="p-5 min-w-0 bg-blue-50/50 dark:bg-blue-950/30">
              <div className="text-xs font-medium text-blue-700 dark:text-blue-300 flex items-center gap-1">
                <Zap className="w-3.5 h-3.5" />
                <span>XP gained</span>
              </div>
              <div className="font-display text-3xl sm:text-4xl font-extrabold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
                +{gainedXp}
              </div>
            </div>
          )}
        </div>

        {state.isAdaptive && state.categoryDifficulties && (
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden mt-8">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white flex items-center space-x-2">
                <Target className="w-6 h-6 text-purple-600 dark:text-purple-400" />
                <span>Adaptive Difficulty Benchmarks</span>
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
                Your final performance level achieved in each category based on the AI's dynamic scaling.
              </p>
            </div>
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {Object.entries(state.categoryDifficulties).map(([category, difficulty], i) => (
                <div key={i} className="flex flex-col space-y-2 p-4 bg-slate-50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-800">
                  <span className="font-medium text-slate-900 dark:text-white text-sm">{category}</span>
                  <div className="flex items-center justify-between">
                    <span className={cn(
                      "text-sm font-bold uppercase tracking-wider px-2 py-1 rounded",
                      difficulty === 'hard' ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                      difficulty === 'medium' ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" :
                      "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                    )}>
                      {difficulty} Mastery
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white flex items-center space-x-2">
              <Target className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              <span>Weakness Report</span>
            </h2>
          </div>
          <div className="p-6">
            {weaknesses.length > 0 ? (
              <div className="space-y-6">
                {weaknesses.map((w, i) => (
                  <div key={i} className="space-y-2">
                    <div className="flex justify-between text-sm font-medium">
                      <span className="text-slate-900 dark:text-white">{w.category}</span>
                      <span className="text-red-600 dark:text-red-400">{Math.round(w.score)}%</span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-red-500 dark:bg-red-400 rounded-full"
                        style={{ width: `${w.score}%` }}
                      />
                    </div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {getActionableAdvice(w.category)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center space-y-3">
                <div className="p-3 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded-full">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <p className="text-lg font-medium text-slate-900 dark:text-white">Excellent Work!</p>
                <p className="text-slate-600 dark:text-slate-400">You scored above 80% in all categories.</p>
              </div>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white flex items-center space-x-2">
              <Clock className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
              <span>Time Spent per Category</span>
            </h2>
          </div>
          <div className="p-6">
            <div className="space-y-4">
              {Object.entries(categoryStats).map(([category, stats], i) => {
                const percentage = timeTaken > 0 ? (stats.timeSpent / timeTaken) * 100 : 0;
                return (
                  <div key={i} className="space-y-2">
                    <div className="flex justify-between text-sm font-medium">
                      <span className="text-slate-900 dark:text-white">{category}</span>
                      <span className="text-indigo-600 dark:text-indigo-400">{formatTime(stats.timeSpent)}</span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-indigo-500 dark:bg-indigo-400 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden mt-8">
          <div className="p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white flex items-center space-x-2">
              <Clock className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
              <span>Speed & Pacing Analysis</span>
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              Compare your average time per question against recommended targets.
            </p>
          </div>
          <div className="p-6">
            <div className="space-y-6">
              {Object.entries(categoryStats).map(([category, stats], i) => {
                const avgTime = stats.total > 0 ? stats.timeSpent / stats.total : 0;
                const recommendedTime = RECOMMENDED_TIMES[category] || 60; // Default 60s
                const isOverTime = avgTime > recommendedTime;
                const timeDiff = Math.abs(avgTime - recommendedTime);
                const percentage = Math.min((avgTime / (recommendedTime * 2)) * 100, 100);

                return (
                  <div key={i} className="space-y-2">
                    <div className="flex justify-between text-sm font-medium">
                      <span className="text-slate-900 dark:text-white">{category}</span>
                      <div className="flex flex-col items-end">
                        <span className={isOverTime ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"}>
                          Avg: {formatTime(avgTime)} / q
                        </span>
                        <span className="text-xs text-slate-500">
                          Target: {formatTime(recommendedTime)}
                        </span>
                      </div>
                    </div>
                    <div className="relative h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div 
                        className={cn(
                          "h-full rounded-full transition-all",
                          isOverTime ? "bg-red-500 dark:bg-red-400" : "bg-green-500 dark:bg-green-400"
                        )}
                        style={{ width: `${percentage}%` }}
                      />
                      {/* Target line - positioned at 50% since we scale the bar up to 2x recommended time */}
                      <div 
                        className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white z-10"
                        style={{ left: '50%' }}
                      />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isOverTime 
                        ? `You spent ${Math.round(timeDiff)}s longer than recommended on average.`
                        : `Great pacing! You were ${Math.round(timeDiff)}s faster than the target on average.`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {state.flaggedQuestions && state.flaggedQuestions.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden mt-8">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white flex items-center space-x-2">
                 <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-500"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>
                <span>Flagged for Review</span>
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">Questions you marked as difficult during the simulation.</p>
            </div>
            <div className="p-6 space-y-6">
              {state.flaggedQuestions.map((flaggedId, index) => {
                const question = state.questions.find(q => q.id === flaggedId);
                if (!question) return null;
                const isCorrect = state.answers[question.id] === question.answer;
                
                return (
                  <div key={`${question.id}-${index}`} className="p-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/20">
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <div className="flex items-center space-x-2">
                         <span className="font-semibold text-slate-900 dark:text-white">Q{index + 1}</span>
                         <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded text-xs font-medium">{question.category}</span>
                      </div>
                      {isCorrect ? (
                        <span className="flex items-center text-xs font-medium text-green-600 dark:text-green-400"><CheckCircle2 className="w-3 h-3 mr-1"/> Correct</span>
                      ) : (
                        <span className="flex items-center text-xs font-medium text-red-600 dark:text-red-400"><AlertCircle className="w-3 h-3 mr-1"/> Incorrect</span>
                      )}
                    </div>
                    <div className="text-slate-700 dark:text-slate-300 text-sm line-clamp-2 mb-3">
                      {question.question.substring(0, 150)}...
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 p-3 bg-white dark:bg-slate-900 rounded border border-slate-100 dark:border-slate-800">
                       <span className="font-semibold text-amber-600 dark:text-amber-400">Work Smarter: </span>
                       {question.explanation.substring(0, 100)}...
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row justify-center items-center gap-3 pt-4">
        <button
          onClick={onDashboard}
          className="w-full sm:w-auto flex items-center justify-center space-x-2 px-6 py-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs"
        >
          <span>Back to Dashboard</span>
        </button>
        <button
          onClick={exportToPDF}
          disabled={isExporting}
          className="w-full sm:w-auto flex items-center justify-center space-x-2 px-6 py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-xl transition-colors shadow-sm disabled:opacity-50"
        >
          <Download className="w-5 h-5" />
          <span>{isExporting ? 'Generating PDF...' : 'Download Report (PDF)'}</span>
        </button>
        <button
          onClick={onRestart}
          className="w-full sm:w-auto flex items-center justify-center space-x-2 px-6 py-3.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-medium rounded-xl hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors shadow-sm"
        >
          <RotateCcw className="w-5 h-5" />
          <span>Start New Simulation</span>
        </button>
      </div>
    </div>
  );
}
