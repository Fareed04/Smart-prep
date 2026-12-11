import React, { useState, useEffect } from 'react';
import { UploadScreen } from './components/UploadScreen';
import { ProcessingScreen } from './components/ProcessingScreen';
import { ReadyScreen } from './components/ReadyScreen';
import { QuizScreen } from './components/QuizScreen';
import { ReportScreen } from './components/ReportScreen';
import { LoginScreen } from './components/LoginScreen';
import { Dashboard } from './components/Dashboard';
import { StudyHub } from './components/StudyHub';
import { CompanyIntel } from './components/CompanyIntel';
import { extractQuestionsFromFiles, generateQuizFromPool, deduplicateQuestions, generateMockAssessment, migrateLegacyQuestions } from './lib/gemini';
import { QuizState, Question, QuestionProgress, UserProfile } from './types';
import { auth, logOut, db, handleFirestoreError, OperationType, onFirestoreQuotaStateChange, isFirestoreQuotaExceeded, markFirestoreQuotaExceeded, canWriteToFirestore } from './lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, setDoc, getDoc, updateDoc, increment, deleteField } from 'firebase/firestore';
import { LogOut, LayoutDashboard, BookOpen, BatteryWarning, Sparkles, Building2, Menu, X as CloseIcon, ChevronRight, Sun, Moon } from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import confetti from 'canvas-confetti';
import { cn } from './lib/utils';
import { VIEW_VARIANTS, SPRING_TAB, TACTILE_TAP, MODAL_OVERLAY_VARIANTS, MODAL_CONTENT_VARIANTS, EASE_OUT_EXPO } from './lib/motion';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

type AppState = 'login' | 'dashboard' | 'upload' | 'processing' | 'ready' | 'quiz' | 'report' | 'study' | 'company_intel';

const STORAGE_KEY_STATE = 'smartprep_quiz_state';
const STORAGE_KEY_POOL = 'smartprep_question_pool';
const STORAGE_KEY_APP_STATE = 'smartprep_app_state';

export default function App() {
  const [appState, setAppState] = useState<AppState>('login');
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [processingStatus, setProcessingStatus] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [extractedPool, setExtractedPool] = useState<Question[]>([]);
  const [questionProgress, setQuestionProgress] = useState<Record<string, QuestionProgress>>({});
  const [masteryMode, setMasteryMode] = useState(true);
  const [selectedCompany, setSelectedCompany] = useState<string>('All');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('All');
  const [quizDuration, setQuizDuration] = useState<number>(60);
  const [isPracticeMode, setIsPracticeMode] = useState<boolean>(false);
  const [quizState, setQuizState] = useState<QuizState>({
    questions: [],
    currentIndex: 0,
    answers: {},
    isFinished: false,
    timeRemaining: 60 * 60, // Default 60 minutes
    flaggedQuestions: []
  });

  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isViewingPastReport, setIsViewingPastReport] = useState(false);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(isFirestoreQuotaExceeded);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [isCharging, setIsCharging] = useState<boolean>(false);
  const [dismissedBatteryWarning, setDismissedBatteryWarning] = useState<boolean>(false);
  const [hasBatteryAutoSaved, setHasBatteryAutoSaved] = useState<boolean>(false);
  const [showResumeModal, setShowResumeModal] = useState<boolean>(false);
  const [isZenMode, setIsZenMode] = useState<boolean>(() => {
    return localStorage.getItem('smartprep_zen_quiz_mode') !== 'false';
  });
  const [intelCompany, setIntelCompany] = useState<string>('KPMG');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  useEffect(() => {
    localStorage.setItem('smartprep_zen_quiz_mode', String(isZenMode));
  }, [isZenMode]);

  // Close mobile navigation drawer when switching views
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [appState]);

  // Initialize fluid inertia scrolling with Lenis
  useEffect(() => {
    // Respect user's system preferences for reduced motion
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const lenis = new Lenis({
      autoRaf: true,
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.1,
    });

    (window as any).__lenis = lenis;

    return () => {
      lenis.destroy();
      delete (window as any).__lenis;
    };
  }, []);

  // Smooth scroll to top on screen transitions
  useEffect(() => {
    if ((window as any).__lenis) {
      (window as any).__lenis.scrollTo(0, { immediate: false, duration: 0.8 });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [appState]);

  // Trigger auto-save on critical battery level
  useEffect(() => {
    if (batteryLevel !== null && batteryLevel < 0.10 && !isCharging) {
      if (appState === 'quiz' && quizState.questions.length > 0 && !quizState.isFinished) {
        if (!hasBatteryAutoSaved) {
          try {
            localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(quizState));
            localStorage.setItem(STORAGE_KEY_APP_STATE, 'quiz');
            setHasBatteryAutoSaved(true);
            console.log("[Battery] Critical battery auto-save completed successfully.");
          } catch (e) {
            console.error("[Battery] Critical battery auto-save failed:", e);
          }
        }
      }
    } else {
      // Reset auto-save state if battery is healthy or charging
      setHasBatteryAutoSaved(false);
    }
  }, [batteryLevel, isCharging, appState, quizState, hasBatteryAutoSaved]);

  // Battery Status Listener
  useEffect(() => {
    if ('getBattery' in navigator) {
      // @ts-ignore
      navigator.getBattery().then((battery: any) => {
        setBatteryLevel(battery.level);
        setIsCharging(battery.charging);

        const updateBatteryInfo = () => {
          setBatteryLevel(battery.level);
          setIsCharging(battery.charging);
          if (battery.charging || battery.level >= 0.1) {
            setDismissedBatteryWarning(false);
          }
        };

        battery.addEventListener('levelchange', updateBatteryInfo);
        battery.addEventListener('chargingchange', updateBatteryInfo);

        return () => {
          battery.removeEventListener('levelchange', updateBatteryInfo);
          battery.removeEventListener('chargingchange', updateBatteryInfo);
        };
      });
    }
  }, []);

  // Online/Offline Listener
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Firestore Quota Listener
  useEffect(() => {
    return onFirestoreQuotaStateChange((status) => {
      setIsQuotaExceeded(status);
    });
  }, []);

  // Load saved state on mount (Local Storage)
  useEffect(() => {
    try {
      const savedPool = localStorage.getItem(STORAGE_KEY_POOL);
      const savedQuizState = localStorage.getItem(STORAGE_KEY_STATE);
      const savedAppState = localStorage.getItem(STORAGE_KEY_APP_STATE);

      if (savedPool) setExtractedPool(JSON.parse(savedPool));
      if (savedQuizState) setQuizState(JSON.parse(savedQuizState));
      
      // Determine if there is a saved resumable session, but we will prompt via the dashboard instead
      // of forcing the user into the quiz immediately.
      // if (savedAppState && (savedAppState === 'quiz' || savedAppState === 'ready')) {
      //   setAppState(savedAppState as AppState);
      // }
    } catch (e) {
      console.error("Failed to restore local session", e);
    }
  }, []);

  // Save state on change (Local Storage)
  useEffect(() => {
    if (extractedPool.length > 0) {
      localStorage.setItem(STORAGE_KEY_POOL, JSON.stringify(extractedPool));
    } else {
      localStorage.removeItem(STORAGE_KEY_POOL);
    }
  }, [extractedPool]);

  useEffect(() => {
    if (quizState.questions.length > 0 && !quizState.isFinished) {
      localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(quizState));
    } else if (quizState.isFinished) {
      localStorage.removeItem(STORAGE_KEY_STATE);
    }
  }, [quizState]);

  useEffect(() => {
    if (['quiz', 'ready'].includes(appState)) {
      localStorage.setItem(STORAGE_KEY_APP_STATE, appState);
    } else {
      localStorage.removeItem(STORAGE_KEY_APP_STATE);
    }
  }, [appState]);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Auth & Cloud Sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      
      if (currentUser) {
        // Fetch cloud pool and profile
        let hasActiveSession = false;
        try {
          const profileDoc = await getDoc(doc(db, 'profiles', currentUser.uid));
          if (profileDoc.exists()) {
            const data = profileDoc.data() as UserProfile;
            setUserProfile(data);
            try { localStorage.setItem('smartprep_profile', JSON.stringify(data)); } catch {}
          } else {
            const initialProfile: UserProfile = {
              uid: currentUser.uid,
              xp: 0,
              level: 1,
              streak: 1,
              lastActive: new Date().toISOString(),
              achievements: [],
              dailyGoal: 20
            };
            if (canWriteToFirestore()) {
              await setDoc(doc(db, 'profiles', currentUser.uid), initialProfile);
            }
            setUserProfile(initialProfile);
            try { localStorage.setItem('smartprep_profile', JSON.stringify(initialProfile)); } catch {}
          }
        } catch (e: any) {
          console.warn("Cloud profile fetch skipped or failed; using local backup:", e);
          const rawProf = localStorage.getItem('smartprep_profile');
          if (rawProf) {
            try { setUserProfile(JSON.parse(rawProf)); } catch {}
          } else {
            setUserProfile({
              uid: currentUser.uid,
              xp: 0,
              level: 1,
              streak: 1,
              lastActive: new Date().toISOString(),
              achievements: [],
              dailyGoal: 20
            });
          }
          const errStr = e?.message || e?.code || '';
          if (errStr.includes('Quota') || errStr.includes('resource-exhausted')) {
            markFirestoreQuotaExceeded();
          }
        }

        try {
          const poolDoc = await getDoc(doc(db, 'questionPools', currentUser.uid));
          if (poolDoc.exists()) {
            const data = poolDoc.data();
            if (data.pool) {
              try {
                const parsedPool = JSON.parse(data.pool);
                if (parsedPool.length > 0) {
                  setExtractedPool(parsedPool);
                }
              } catch (e) {
                console.error("Failed to parse pool from cloud", e);
              }
            }
            if (data.progress) {
              try {
                const parsedProgress = JSON.parse(data.progress);
                setQuestionProgress(parsedProgress);
              } catch (e) {
                console.error("Failed to parse progress from cloud", e);
              }
            }
            if (data.activeSession) {
              try {
                const parsedSession = JSON.parse(data.activeSession);
                const cleared = JSON.parse(localStorage.getItem('smartprep_cleared_sessions') || '[]');
                
                // For legacy sessions without an ID, check if we cleared a legacy session recently
                const isSessionClearedLocally = (parsedSession.sessionId && cleared.includes(parsedSession.sessionId)) || 
                                                (!parsedSession.sessionId && localStorage.getItem('smartprep_cleared_legacy') === 'true');
                
                if (!isSessionClearedLocally) {
                  if (!parsedSession.sessionId) {
                    parsedSession.sessionId = "legacy_" + Math.random().toString(36).substring(2, 10);
                  }
                  setQuizState(parsedSession);
                  hasActiveSession = true;
                } else {
                  console.log("Ignoring cloud session because it was cleared locally.");
                  if (canWriteToFirestore()) {
                    try {
                      updateDoc(doc(db, 'questionPools', currentUser.uid), {
                        activeSession: deleteField()
                      });
                    } catch(e) {}
                  }
                }
              } catch (e) {
                console.error("Failed to parse active session from cloud", e);
              }
            }
          }
        } catch (e: any) {
          console.warn("Cloud pool fetch unavailable; relying on local storage pool:", e);
          const errStr = e?.message || e?.code || '';
          if (errStr.includes('Quota') || errStr.includes('resource-exhausted')) {
            markFirestoreQuotaExceeded();
          }
        }

        const savedAppState = localStorage.getItem(STORAGE_KEY_APP_STATE);
        if (hasActiveSession) {
          setAppState('dashboard');
          setShowResumeModal(true);
        } else if (savedAppState && (savedAppState === 'quiz' || savedAppState === 'ready')) {
          setAppState('dashboard');
          setShowResumeModal(true);
        } else {
          setAppState('dashboard');
        }
      } else {
        setAppState('login');
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const handleGenerateMock = React.useCallback(async (company: string, isAdaptive?: boolean) => {
    setAppState('processing');
    setProgress(0);
    setProcessingStatus(`Generating ${isAdaptive ? 'adaptive AI' : 'mock'} assessment for ${company}...`);
    setErrorMessage(null);
    setSelectedCompany(company);

    try {
      // Create a fake progress loop to show activity
      let simProgress = 0;
      const progressInterval = setInterval(() => {
        simProgress += 5;
        if (simProgress <= 90) {
          setProgress(simProgress);
        }
      }, 500);

      // We still generate a base set of questions. For adaptive, we'll only use the first one and discard the rest.
      const mockQuestions = await generateMockAssessment(company);
      clearInterval(progressInterval);
      setProgress(100);
      setProcessingStatus("Assessment initialized successfully!");

      const mergedPool = deduplicateQuestions([...extractedPool, ...mockQuestions]);
      setExtractedPool(mergedPool);

      if (user && canWriteToFirestore()) {
        setDoc(doc(db, 'questionPools', user.uid), { 
          pool: JSON.stringify(mergedPool),
          progress: JSON.stringify(questionProgress)
        }, { merge: true }).catch((err) => {
          console.warn("Cloud pool sync skipped:", err);
          if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota')) {
            markFirestoreQuotaExceeded();
          }
        });
      }

      setTimeout(() => {
        setQuizDuration(10);
        setQuizState({
          questions: isAdaptive ? [mockQuestions[0]] : mockQuestions,
          currentIndex: 0,
          answers: {},
          isFinished: false,
          timeRemaining: 10 * 60,
          flaggedQuestions: [],
          isAdaptive: isAdaptive,
          categoryDifficulties: isAdaptive ? {
            "Numerical Reasoning": "medium",
            "Verbal Reasoning": "medium",
            "Logical / Inductive / Deductive Reasoning": "medium",
            "Situational Judgement / Soft Skills": "medium"
          } : undefined
        });
        setIsViewingPastReport(false);
        setAppState('quiz');
      }, 1000);
    } catch (error) {
      console.error("Mock generation failed:", error);
      setErrorMessage(error instanceof Error ? error.message : "Failed to generate mock assessment. Please try again.");
      setAppState('upload');
    }
  }, [extractedPool, questionProgress, user]);

  const handleAddCompanyQuestionsToPool = React.useCallback(async (company: string): Promise<number> => {
    try {
      const mockQuestions = await generateMockAssessment(company);
      const mergedPool = deduplicateQuestions([...extractedPool, ...mockQuestions]);
      setExtractedPool(mergedPool);

      if (user && canWriteToFirestore()) {
        setDoc(doc(db, 'questionPools', user.uid), { 
          pool: JSON.stringify(mergedPool),
          progress: JSON.stringify(questionProgress)
        }, { merge: true }).catch((err) => {
          console.warn("Cloud pool sync skipped:", err);
          if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota')) {
            markFirestoreQuotaExceeded();
          }
        });
      }

      return mockQuestions.length;
    } catch (e) {
      console.error("Failed to add company questions to pool:", e);
      throw e;
    }
  }, [extractedPool, questionProgress, user]);

  const handleStartProcessing = React.useCallback(async (company: string) => {
    if (files.length === 0) return;
    setAppState('processing');
    setProgress(0);
    setProcessingStatus("Initializing...");
    setErrorMessage(null);
    
    let currentPool = [...extractedPool];

    try {
      const resultQuestions = await extractQuestionsFromFiles(
        files, 
        (p, status) => {
          setProgress(p);
          if (status) setProcessingStatus(status);
        }, 
        company,
        (batch) => {
          // Incremental update
          currentPool = deduplicateQuestions([...currentPool, ...batch]);
          setExtractedPool(currentPool);
          
          // Save to cloud incrementally if database write is available
          if (user && canWriteToFirestore()) {
            setDoc(doc(db, 'questionPools', user.uid), { 
              pool: JSON.stringify(currentPool),
              progress: JSON.stringify(questionProgress)
            }, { merge: true }).catch(err => {
              console.warn("Incremental cloud sync skipped:", err);
              if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota')) {
                markFirestoreQuotaExceeded();
              }
            });
          }
        },
        extractedPool // Pass existing pool for intelligent skipping
      );
      
      if (currentPool.length === 0 && resultQuestions.length === 0) {
        setErrorMessage("Could not extract any questions from the provided files. Please ensure they contain readable text.");
        setAppState('upload');
        return;
      }

      setAppState('ready');
    } catch (error) {
      console.error("Processing failed:", error);
      // If we already got some questions, we can let them stay in 'ready' state instead of going back to 'upload'
      if (currentPool.length > extractedPool.length) {
        setErrorMessage(`Note: Processing was interrupted (${error instanceof Error ? error.message : "Error"}), but some questions were saved.`);
        setAppState('ready');
      } else {
        setErrorMessage(error instanceof Error ? `Processing failed: ${error.message}` : "An error occurred while processing the files. Please try again.");
        setAppState('upload');
      }
    }
  }, [files, extractedPool, questionProgress, user]);

  const handleStartQuiz = React.useCallback(() => {
    const quizQuestions = generateQuizFromPool(extractedPool, questionProgress, masteryMode, selectedCompany, selectedCategory, selectedDifficulty);
    setQuizState({
      sessionId: Math.random().toString(36).substring(2, 15),
      questions: quizQuestions,
      currentIndex: 0,
      answers: {},
      isFinished: false,
      timeRemaining: quizDuration * 60,
      flaggedQuestions: [],
      isPracticeMode: isPracticeMode,
      isZenMode: isZenMode
    });
    setIsViewingPastReport(false);
    setAppState('quiz');
  }, [extractedPool, questionProgress, masteryMode, selectedCompany, selectedCategory, selectedDifficulty, quizDuration, isPracticeMode, isZenMode]);

  const handleStartZenQuiz = React.useCallback(() => {
    setIsZenMode(true);
    if (extractedPool.length === 0) {
      alert("No questions available in the pool. Please upload study materials or generate mock assessments first.");
      setAppState('upload');
      return;
    }
    // Launch a 15-question focused Zen session immediately
    const shuffledPool = [...extractedPool].sort(() => Math.random() - 0.5);
    const quizQuestions = shuffledPool.slice(0, 15);
    
    setQuizDuration(15);
    setQuizState({
      sessionId: Math.random().toString(36).substring(2, 15),
      questions: quizQuestions,
      currentIndex: 0,
      answers: {},
      isFinished: false,
      timeRemaining: 15 * 60,
      flaggedQuestions: [],
      isZenMode: true
    });
    setIsViewingPastReport(false);
    setAppState('quiz');
  }, [extractedPool]);

  // Global Zen Mode keyboard shortcut (Alt+Z)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.altKey && e.key.toLowerCase() === 'z') || (e.ctrlKey && e.key.toLowerCase() === 'j')) {
        e.preventDefault();
        if (appState === 'quiz') {
          setIsZenMode(prev => !prev);
        } else {
          handleStartZenQuiz();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [appState, handleStartZenQuiz]);

  const handleQuickStart = React.useCallback(() => {
    // Select 10 random questions from the pool
    const shuffledPool = [...extractedPool].sort(() => Math.random() - 0.5);
    const quizQuestions = shuffledPool.slice(0, 10);
    
    if (quizQuestions.length === 0) {
      alert("No questions available in the pool. Please upload study materials or generate mock assessments first.");
      setAppState('upload');
      return;
    }

    setQuizDuration(5);
    setQuizState({
      sessionId: Math.random().toString(36).substring(2, 15),
      questions: quizQuestions,
      currentIndex: 0,
      answers: {},
      isFinished: false,
      timeRemaining: 5 * 60,
      flaggedQuestions: [],
      isZenMode: isZenMode
    });
    setIsViewingPastReport(false);
    setAppState('quiz');
  }, [extractedPool, isZenMode]);

  const handleUpgradePool = React.useCallback(async () => {
    try {
      const legacyQuestions = extractedPool.filter(q => q.category === 'Reading Comprehension' && !q.passage && q.question.length > 200);
      if (legacyQuestions.length === 0) return;

      setAppState('processing');
      setProgress(50);
      setProcessingStatus(`Upgrading ${legacyQuestions.length} legacy Reading Comprehension questions...`);

      // Try to migrate them using the LLM helper
      const upgraded = await migrateLegacyQuestions(legacyQuestions);
      
      setProgress(100);
      setProcessingStatus("Format upgrade complete!");

      const updatedPool = extractedPool.map(q => {
        const upgradedQuestion = upgraded.find(u => u.id === q.id);
        if (upgradedQuestion) {
          return upgradedQuestion;
        }
        return q;
      });

      setExtractedPool(updatedPool);
      if (user && canWriteToFirestore()) {
        setDoc(doc(db, 'questionPools', user.uid), { 
          pool: JSON.stringify(updatedPool),
          progress: JSON.stringify(questionProgress)
        }, { merge: true }).catch((err) => {
          console.warn("Pool update cloud sync skipped:", err);
          if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota')) {
            markFirestoreQuotaExceeded();
          }
        });
      }

      setTimeout(() => {
        setAppState('dashboard');
      }, 1500);

    } catch (e: any) {
      console.error(e);
      alert("Upgrade failed: " + e.message);
      setAppState('dashboard');
    }
  }, [extractedPool, user, questionProgress]);

  const handleLeaveQuiz = React.useCallback(() => {
    if (quizState.sessionId) {
      const cleared = JSON.parse(localStorage.getItem('smartprep_cleared_sessions') || '[]');
      cleared.push(quizState.sessionId);
      localStorage.setItem('smartprep_cleared_sessions', JSON.stringify(cleared.slice(-10))); // keep last 10
      if (quizState.sessionId.startsWith('legacy_')) {
        localStorage.setItem('smartprep_cleared_legacy', 'true');
      }
    } else {
      localStorage.setItem('smartprep_cleared_legacy', 'true');
    }
    
    setQuizState(prev => ({ ...prev, isFinished: true })); // Force clear local storage
    if (user && canWriteToFirestore()) {
      updateDoc(doc(db, 'questionPools', user.uid), {
        activeSession: deleteField()
      }).catch((err) => {
        console.warn("Failed to clear active session from cloud", err);
      });
    }
    setAppState('ready');
  }, [user, quizState.sessionId]);

  const handleRestart = React.useCallback(() => {
    setErrorMessage(null);
    setIsViewingPastReport(false);
    setAppState('ready');
  }, []);

  const handleAddMore = React.useCallback(() => {
    setErrorMessage(null);
    setIsViewingPastReport(false);
    setAppState('upload');
  }, []);

  const updateMasteryProgress = React.useCallback((questions: Question[], answers: Record<string, string>) => {
    const newProgress = { ...questionProgress };
    
    questions.forEach(q => {
      const selected = answers[q.id];
      const isCorrect = selected === q.answer;
      
      const current = newProgress[q.id] || {
        correctCount: 0,
        incorrectCount: 0,
        lastAttemptCorrect: false,
        mastered: false
      };
      
      if (isCorrect) {
        current.correctCount += 1;
      } else {
        current.incorrectCount += 1;
      }
      
      current.lastAttemptCorrect = isCorrect;
      
      // Mastery logic: Correct at least twice and last attempt was correct
      if (current.correctCount >= 2 && isCorrect) {
        current.mastered = true;
      } else if (!isCorrect) {
        // If they get it wrong, they lose mastery
        current.mastered = false;
      }
      
      newProgress[q.id] = current;
    });
    
    setQuestionProgress(newProgress);
    if (user && canWriteToFirestore()) {
      setDoc(doc(db, 'questionPools', user.uid), { 
        pool: JSON.stringify(extractedPool),
        progress: JSON.stringify(newProgress)
      }, { merge: true }).catch((err) => {
        console.warn("Cloud progress sync skipped:", err);
        if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota')) {
          markFirestoreQuotaExceeded();
        }
      });
    }
  }, [questionProgress, user, extractedPool]);

  const handleFinishQuiz = React.useCallback(() => {
    updateMasteryProgress(quizState.questions, quizState.answers);
    
    // XP Calculation
    const correctCount = quizState.questions.filter(q => quizState.answers[q.id] === q.answer).length;
    const gainedXp = (correctCount * 50) + 200; // 50 per correct, 200 for finishing
    
    if (userProfile) {
      const newXp = userProfile.xp + gainedXp;
      const newLevel = Math.floor(newXp / 1000) + 1;
      
      const today = new Date().toISOString().split('T')[0];
      const lastActiveDate = userProfile.lastActive?.split('T')[0];
      let newStreak = userProfile.streak;
      
      if (lastActiveDate !== today) {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = yesterday.toISOString().split('T')[0];
        
        if (lastActiveDate === yesterdayStr) {
          newStreak += 1;
        } else {
          newStreak = 1;
        }
      }

      const updatedProfile = {
        ...userProfile,
        xp: newXp,
        level: newLevel,
        streak: newStreak,
        lastActive: new Date().toISOString()
      };
      
      setUserProfile(updatedProfile);
      try { localStorage.setItem('smartprep_profile', JSON.stringify(updatedProfile)); } catch {}

      if (user && canWriteToFirestore()) {
        setDoc(doc(db, 'profiles', user.uid), updatedProfile).catch((err) => {
          console.warn("Profile sync skipped or failed:", err);
          if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota')) {
            markFirestoreQuotaExceeded();
          }
        });
      }

      // Level up celebration!
      if (newLevel > userProfile.level) {
        confetti({
          particleCount: 150,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#2563eb', '#10b981', '#f59e0b']
        });
      }
    }

    if (quizState.sessionId) {
      const cleared = JSON.parse(localStorage.getItem('smartprep_cleared_sessions') || '[]');
      cleared.push(quizState.sessionId);
      localStorage.setItem('smartprep_cleared_sessions', JSON.stringify(cleared.slice(-10)));
      if (quizState.sessionId.startsWith('legacy_')) {
        localStorage.setItem('smartprep_cleared_legacy', 'true');
      }
    } else {
      localStorage.setItem('smartprep_cleared_legacy', 'true');
    }
    
    if (user && canWriteToFirestore()) {
      updateDoc(doc(db, 'questionPools', user.uid), {
        activeSession: deleteField()
      }).catch((err) => {
        console.warn("Failed to clear active session from cloud", err);
      });
    }

    setQuizState(prev => ({ ...prev, isFinished: true }));
    setAppState('report');
  }, [quizState.questions, quizState.answers, updateMasteryProgress, user, userProfile, quizState.sessionId]);

  const handleUploadDifferent = React.useCallback(() => {
    setFiles([]);
    setExtractedPool([]);
    setQuestionProgress({});
    
    // Clear from cloud if writable
    if (user && canWriteToFirestore()) {
      setDoc(doc(db, 'questionPools', user.uid), { 
        pool: "[]",
        progress: "{}"
      }).catch((err) => {
        console.warn("Cloud pool reset skipped:", err);
        if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota')) {
          markFirestoreQuotaExceeded();
        }
      });
    }

    setErrorMessage(null);
    setIsViewingPastReport(false);
    setAppState('upload');
  }, [user]);

  const handleDashboard = React.useCallback(() => {
    setFiles([]);
    setErrorMessage(null);
    setIsViewingPastReport(false);
    setAppState('dashboard');
  }, []);

  const handleViewReport = React.useCallback((session: any) => {
    if (session.questions && session.answers) {
      try {
        const parsedQuestions = JSON.parse(session.questions);
        const parsedAnswers = JSON.parse(session.answers);
        setQuizState({
          questions: parsedQuestions,
          answers: parsedAnswers,
          currentIndex: parsedQuestions.length - 1,
          isFinished: true,
          timeRemaining: 3600 - (session.timeTaken || 0),
          flaggedQuestions: []
        });
        setIsViewingPastReport(true);
        setAppState('report');
      } catch (e) {
        console.error("Failed to parse session data", e);
        setErrorMessage("Could not load the full report for this session.");
      }
    } else {
      setErrorMessage("Full report data is not available for this older session.");
    }
  }, []);

  const handleAddCompany = React.useCallback((company: string) => {
    if (userProfile) {
      const updatedProfile = {
        ...userProfile,
        customCompanies: Array.from(new Set([...(userProfile.customCompanies || []), company]))
      };
      setUserProfile(updatedProfile);
      try { localStorage.setItem('smartprep_profile', JSON.stringify(updatedProfile)); } catch {}
      if (user && canWriteToFirestore()) {
        setDoc(doc(db, 'profiles', user.uid), updatedProfile).catch((err) => {
          console.warn("Failed to add custom company to cloud", err);
          if (err?.code === 'resource-exhausted' || err?.message?.includes('Quota')) {
            markFirestoreQuotaExceeded();
          }
        });
      }
    }
  }, [user, userProfile]);

  if (!isAuthReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-sans text-sm">
        <div className="flex items-center space-x-2.5">
          <div className="w-4 h-4 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-blue-600 animate-spin" />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AppState; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'company_intel', label: 'Company Intel', icon: <Building2 className="w-4 h-4" /> },
    { id: 'study', label: 'Study Guides', icon: <BookOpen className="w-4 h-4" /> },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#f8f9fb] dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 selection:bg-blue-200 dark:selection:bg-blue-900 transition-colors duration-200 overflow-x-clip">
        {appState !== 'quiz' && (
          <header className="bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 sticky top-0 z-40 transition-colors duration-200">
            <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4">
              {/* Zone 1: Brand Lockup */}
              <button
                type="button"
                onClick={() => user && setAppState('dashboard')}
                className={cn(
                  "flex items-center space-x-2.5 min-h-[44px] -ml-1.5 pl-1.5 pr-2.5 rounded-xl transition-colors shrink-0",
                  user ? "cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800/60" : "cursor-default"
                )}
              >
                <div className="w-7 h-7 sm:w-8 sm:h-8 bg-slate-900 dark:bg-white rounded-lg flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4 text-white dark:text-slate-900" />
                </div>
                <span className="font-display font-bold text-lg sm:text-[1.2rem] tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                  Smart-Prep
                </span>
                {!isOnline && (
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400 pl-2 border-l border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    Offline
                  </span>
                )}
              </button>

              {/* Zone 2: Primary Desktop Navigation */}
              {user && (
                <nav className="hidden md:flex items-center space-x-1 h-full" aria-label="Primary">
                  {navItems.map((item) => {
                    const isActive = appState === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAppState(item.id)}
                        className={cn(
                          "relative h-full px-3.5 inline-flex items-center space-x-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap",
                          isActive
                            ? "text-slate-950 dark:text-white"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        )}
                      >
                        <span className={cn(isActive ? "text-blue-600 dark:text-blue-400" : "opacity-75")}>
                          {item.icon}
                        </span>
                        <span>{item.label}</span>
                        {isActive && (
                          <motion.span
                            layoutId="header-nav-underline"
                            transition={SPRING_TAB}
                            className="absolute bottom-0 left-2 right-2 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-full"
                          />
                        )}
                      </button>
                    );
                  })}
                </nav>
              )}

              {/* Zone 3: Desktop Utility Actions */}
              <div className="hidden md:flex items-center space-x-2 shrink-0">
                {user && (
                  <motion.button
                    type="button"
                    whileTap={TACTILE_TAP}
                    onClick={handleStartZenQuiz}
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 transition-colors cursor-pointer whitespace-nowrap"
                    title="Start a distraction-free Zen Quiz (Alt+Z)"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Zen Quiz</span>
                  </motion.button>
                )}

                <button
                  type="button"
                  onClick={() => setIsDarkMode(!isDarkMode)}
                  className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer tactile-press"
                  title="Toggle Dark Mode"
                  aria-label="Toggle Dark Mode"
                >
                  {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>

                {user && (
                  <>
                    <div className="w-px h-4 bg-slate-200 dark:bg-slate-800 mx-1" />
                    <button
                      type="button"
                      onClick={logOut}
                      className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50/70 dark:hover:bg-red-950/30 transition-colors font-medium text-sm cursor-pointer whitespace-nowrap tactile-press"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </>
                )}
              </div>

              {/* Mobile Header Controls (< 768px) */}
              <div className="flex md:hidden items-center space-x-1">
                <button
                  type="button"
                  onClick={() => setIsDarkMode(!isDarkMode)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer tactile-press"
                  title="Toggle Dark Mode"
                  aria-label="Toggle Dark Mode"
                >
                  {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                </button>

                {user && (
                  <button
                    type="button"
                    onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer tactile-press"
                    title="Open Navigation Menu"
                    aria-label="Open Navigation Menu"
                    aria-expanded={isMobileMenuOpen}
                  >
                    {isMobileMenuOpen ? <CloseIcon className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                  </button>
                )}
              </div>
            </div>

            {/* Responsive Mobile Navigation Drawer */}
            <AnimatePresence>
              {isMobileMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE_OUT_EXPO } }}
                  exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
                  className="md:hidden border-t border-slate-200/80 dark:border-slate-800 bg-white/98 dark:bg-slate-950/98 backdrop-blur-md px-4 py-3 shadow-lg"
                >
                  {user && (
                    <div className="pb-2.5 mb-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        Signed in as <span className="text-slate-900 dark:text-white font-semibold">{user.displayName || user.email?.split('@')[0]}</span>
                      </span>
                      {!isOnline && (
                        <span className="text-amber-700 dark:text-amber-400 font-medium shrink-0">Offline</span>
                      )}
                    </div>
                  )}

                  <div className="space-y-1">
                    {navItems.map((item) => {
                      const isActive = appState === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setAppState(item.id);
                            setIsMobileMenuOpen(false);
                          }}
                          className={cn(
                            "w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors min-h-[44px]",
                            isActive
                              ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                              : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900"
                          )}
                        >
                          <div className="flex items-center space-x-3">
                            {item.icon}
                            <span>{item.label}</span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => {
                        handleStartZenQuiz();
                        setIsMobileMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors min-h-[44px]"
                    >
                      <div className="flex items-center space-x-3">
                        <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Zen Assessment</span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </button>
                  </div>

                  {user && (
                    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          logOut();
                          setIsMobileMenuOpen(false);
                        }}
                        className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors min-h-[44px]"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </header>
        )}

        {appState !== 'quiz' && batteryLevel !== null && batteryLevel < 0.10 && !isCharging && !dismissedBatteryWarning && (
          <div className="bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900/60 py-3">
            <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 flex items-start sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center space-x-3 min-w-0">
                <BatteryWarning className="w-5 h-5 text-red-600 dark:text-red-400 mt-0.5 sm:mt-0 shrink-0" />
                <div className="text-sm text-red-800 dark:text-red-200">
                  <span className="font-semibold block sm:inline mb-0.5 sm:mb-0 sm:mr-2 tabular-nums">
                    Low Battery ({Math.round(batteryLevel * 100)}%)
                  </span>
                  Please connect to power before starting a long timed assessment.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDismissedBatteryWarning(true)}
                className="p-1.5 hover:bg-red-100 dark:hover:bg-red-900/50 rounded-lg text-red-600 dark:text-red-400 transition-colors shrink-0 cursor-pointer"
                title="Dismiss"
                aria-label="Dismiss battery warning"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className={cn("flex-1 flex flex-col min-w-0", appState !== 'quiz' ? "pt-4 sm:pt-6 pb-8" : "py-2")}>
          <AnimatePresence mode="wait">
            <motion.div
              key={appState}
              variants={VIEW_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex-1 flex flex-col min-w-0"
            >
              {appState === 'login' && <LoginScreen />}
              {appState === 'dashboard' && (
                <Dashboard
                  onStartNew={() => {
                    if (extractedPool.length > 0) {
                      setAppState('ready');
                    } else {
                      setAppState('upload');
                    }
                  }}
                  onQuickStart={handleQuickStart}
                  onStartZen={handleStartZenQuiz}
                  onUpgradePool={handleUpgradePool}
                  onViewReport={handleViewReport}
                  onOpenStudyHub={() => setAppState('study')}
                  onOpenCompanyIntel={(company) => {
                    if (company) setIntelCompany(company);
                    setAppState('company_intel');
                  }}
                  onPracticeCategory={(category) => {
                    setSelectedCategory(category);
                    if (extractedPool.length > 0) {
                      setAppState('ready');
                    } else {
                      setAppState('upload');
                    }
                  }}
                  errorMessage={errorMessage}
                  pool={extractedPool}
                  progress={questionProgress}
                  userProfile={userProfile}
                />
              )}
              {appState === 'upload' && (
                <UploadScreen
                  files={files}
                  setFiles={setFiles}
                  onStartProcessing={handleStartProcessing}
                  onGenerateMock={handleGenerateMock}
                  customCompanies={userProfile?.customCompanies}
                  onAddCompany={handleAddCompany}
                  errorMessage={errorMessage}
                  isProcessing={false}
                  processingStatus={processingStatus}
                  progress={progress}
                />
              )}
              {appState === 'processing' && (
                <ProcessingScreen progress={progress} status={processingStatus} />
              )}
              {appState === 'ready' && (
                <ReadyScreen
                  pool={extractedPool}
                  onStart={handleStartQuiz}
                  onAddMore={handleAddMore}
                  onUploadDifferent={handleUploadDifferent}
                  masteryMode={masteryMode}
                  setMasteryMode={setMasteryMode}
                  selectedCompany={selectedCompany}
                  setSelectedCompany={setSelectedCompany}
                  selectedCategory={selectedCategory}
                  setSelectedCategory={setSelectedCategory}
                  selectedDifficulty={selectedDifficulty}
                  setSelectedDifficulty={setSelectedDifficulty}
                  quizDuration={quizDuration}
                  setQuizDuration={setQuizDuration}
                  isPracticeMode={isPracticeMode}
                  setIsPracticeMode={setIsPracticeMode}
                  isZenMode={isZenMode}
                  setIsZenMode={setIsZenMode}
                />
              )}
              {appState === 'quiz' && (
                <QuizScreen
                  state={quizState}
                  setState={setQuizState}
                  onFinish={handleFinishQuiz}
                  onLeave={handleLeaveQuiz}
                  isZenMode={isZenMode}
                  onToggleZenMode={() => setIsZenMode(prev => !prev)}
                />
              )}
              {appState === 'report' && (
                <ReportScreen
                  state={quizState}
                  onRestart={handleRestart}
                  onDashboard={handleDashboard}
                  isViewingPastReport={isViewingPastReport}
                  company={selectedCompany}
                />
              )}
              {appState === 'study' && user && (
                <StudyHub
                  user={user}
                  pool={extractedPool}
                  onBack={() => setAppState('dashboard')}
                />
              )}
              {appState === 'company_intel' && (
                <CompanyIntel
                  initialCompany={intelCompany}
                  customCompanies={userProfile?.customCompanies}
                  pool={extractedPool}
                  onBack={() => setAppState('dashboard')}
                  onPracticeCompany={(company) => {
                    setSelectedCompany(company);
                    if (extractedPool.length > 0) {
                      setAppState('ready');
                    } else {
                      setAppState('upload');
                    }
                  }}
                  onGenerateNewQuestions={(company, isAdaptive) => {
                    handleGenerateMock(company, isAdaptive);
                  }}
                  onAddQuestionsToPool={handleAddCompanyQuestionsToPool}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Resume Previous Quiz Modal */}
        <AnimatePresence>
          {appState === 'dashboard' && showResumeModal && (
            <motion.div
              variants={MODAL_OVERLAY_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
            >
              <motion.div
                variants={MODAL_CONTENT_VARIANTS}
                initial="initial"
                animate="animate"
                exit="exit"
                className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800"
              >
                <div className="w-11 h-11 bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 rounded-xl flex items-center justify-center mb-4">
                  <BookOpen className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white mb-1.5">Resume previous session?</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-6">
                  An unfinished assessment is saved locally. You can continue right where you stopped or start fresh.
                </p>
                <div className="flex items-center gap-3">
                  <motion.button
                    type="button"
                    whileTap={TACTILE_TAP}
                    onClick={() => {
                      setShowResumeModal(false);
                      setQuizState({
                        questions: [],
                        currentIndex: 0,
                        answers: {},
                        isFinished: false,
                        timeRemaining: 60 * 60,
                        flaggedQuestions: []
                      });
                      localStorage.removeItem(STORAGE_KEY_STATE);
                      localStorage.removeItem(STORAGE_KEY_APP_STATE);
                    }}
                    className="flex-1 px-4 py-2.5 min-h-[44px] bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Start Fresh
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={TACTILE_TAP}
                    onClick={() => {
                      setShowResumeModal(false);
                      const savedState = localStorage.getItem(STORAGE_KEY_APP_STATE);
                      setAppState(savedState === 'ready' ? 'ready' : 'quiz');
                    }}
                    className="flex-1 px-4 py-2.5 min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Resume Quiz
                  </motion.button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {appState !== 'quiz' && appState !== 'login' && (
          <footer className="mt-auto border-t border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-950 py-4 transition-colors duration-200">
            <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <span className="font-display font-semibold text-slate-800 dark:text-slate-200">Smart-Prep</span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span>Aptitude & Assessment Suite</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                <button
                  type="button"
                  onClick={() => setAppState('company_intel')}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors font-medium cursor-pointer"
                >
                  Company Intel
                </button>
                <button
                  type="button"
                  onClick={() => setAppState('study')}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors font-medium cursor-pointer"
                >
                  Study Guides
                </button>
                <button
                  type="button"
                  onClick={() => setAppState('dashboard')}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors font-medium cursor-pointer"
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if ((window as any).__lenis) {
                      (window as any).__lenis.scrollTo(0, { duration: 0.9 });
                    } else {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Top ↑
                </button>
              </div>
            </div>
          </footer>
        )}
      </div>
    </MotionConfig>
  );
}
