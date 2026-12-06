import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Calculator as CalcIcon, 
  X, 
  Delete, 
  Trash2, 
  GripHorizontal, 
  Copy, 
  Check, 
  Minus, 
  Maximize2, 
  FileText,
  History,
  CornerDownLeft,
  RotateCcw
} from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, useDragControls } from 'motion/react';

export interface CalculatorProps {
  isOpen?: boolean;
  onToggle?: () => void;
  onClose?: () => void;
  onInsertToNotes?: (value: string) => void;
  hideFloatingTrigger?: boolean;
  forceDark?: boolean;
}

type AngleMode = 'DEG' | 'RAD';
type CalcMode = 'standard' | 'scientific';
type CalcTab = 'keypad' | 'history';

export interface HistoryItem {
  id: string;
  equation: string;
  result: string;
  timestamp: number;
}

const MAX_HISTORY = 5;

// Factorial helper
function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n)) return NaN;
  if (n > 170) return Infinity;
  if (n === 0 || n === 1) return 1;
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

// Clean floating point artifacts
function formatCleanNumber(num: number): string {
  if (isNaN(num)) return 'Error';
  if (!isFinite(num)) return num > 0 ? 'Infinity' : '-Infinity';
  const prec = Number(num.toPrecision(12));
  return String(prec);
}

// Format relative time for history display
function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  return `${diffHours}h ago`;
}

// Safe evaluation of mathematical expressions
function evaluateMathExpression(expr: string, angleMode: AngleMode): { success: boolean; result: string } {
  try {
    let s = expr.trim();
    if (!s) return { success: false, result: '0' };

    s = s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');

    // Auto-balance parentheses
    let openCount = 0;
    for (const char of s) {
      if (char === '(') openCount++;
      if (char === ')') openCount--;
    }
    while (openCount > 0) {
      s += ')';
      openCount--;
    }

    // Replace constants
    s = s.replace(/\bπ\b/g, `(${Math.PI})`);
    s = s.replace(/\be\b/g, `(${Math.E})`);

    // Factorials
    s = s.replace(/(\d+(\.\d+)?)!/g, (_, n) => `factorial(${n})`);

    // Trig transformations respecting angle mode
    const toRad = angleMode === 'DEG' ? `* (${Math.PI} / 180)` : '';
    const fromRad = angleMode === 'DEG' ? `* (180 / ${Math.PI})` : '';

    s = s.replace(/\bsin\(([^)]+)\)/g, `Math.sin(($1) ${toRad})`);
    s = s.replace(/\bcos\(([^)]+)\)/g, `Math.cos(($1) ${toRad})`);
    s = s.replace(/\btan\(([^)]+)\)/g, `Math.tan(($1) ${toRad})`);
    s = s.replace(/\basin\(([^)]+)\)/g, `(Math.asin($1) ${fromRad})`);
    s = s.replace(/\bacos\(([^)]+)\)/g, `(Math.acos($1) ${fromRad})`);
    s = s.replace(/\batan\(([^)]+)\)/g, `(Math.atan($1) ${fromRad})`);

    // Standard Math functions
    s = s.replace(/\bln\(/g, 'Math.log(');
    s = s.replace(/\blog\(/g, 'Math.log10(');
    s = s.replace(/\bsqrt\(/g, 'Math.sqrt(');
    s = s.replace(/\bcbrt\(/g, 'Math.cbrt(');
    s = s.replace(/\babs\(/g, 'Math.abs(');

    // Exponents
    while (s.includes('^')) {
      s = s.replace(/([a-zA-Z0-9_.]+|\([^\(\)]+\))\^([a-zA-Z0-9_.]+|\([^\(\)]+\))/, 'Math.pow($1, $2)');
    }

    // Implicit multiplication
    s = s.replace(/(\d+)\s*\(/g, '$1*(');
    s = s.replace(/\)\s*(\d+)/g, ')*$1');
    s = s.replace(/\)\s*\(/g, ')*(');

    // Division by zero check
    if (/\/0(?![.0-9])/.test(s)) {
      return { success: false, result: 'Cannot divide by 0' };
    }

    const evalFn = new Function('Math', 'factorial', `return (${s});`);
    const rawResult = evalFn(Math, factorial);

    if (typeof rawResult !== 'number' || isNaN(rawResult)) {
      return { success: false, result: 'Error' };
    }

    return { success: true, result: formatCleanNumber(rawResult) };
  } catch {
    return { success: false, result: 'Error' };
  }
}

export function Calculator({ 
  isOpen: controlledIsOpen, 
  onToggle, 
  onClose,
  onInsertToNotes,
  hideFloatingTrigger = false,
  forceDark = false
}: CalculatorProps = {}) {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const isOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen;

  // Mode and settings
  const [calcMode, setCalcMode] = useState<CalcMode>(() => {
    return (localStorage.getItem('smartprep_calc_mode') as CalcMode) || 'standard';
  });
  const [activeTab, setActiveTab] = useState<CalcTab>('keypad');
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG');
  const [isMinimized, setIsMinimized] = useState(false);
  const [expandRecent, setExpandRecent] = useState(false);

  // Math state
  const [display, setDisplay] = useState('0');
  const [equation, setEquation] = useState('');
  const [lastCompletedEq, setLastCompletedEq] = useState('');
  
  // History of the last 5 calculations performed
  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('smartprep_calc_history');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.slice(0, MAX_HISTORY).map((item) => ({
          id: item.id || Math.random().toString(36).substring(2, 9),
          equation: item.equation || '',
          result: String(item.result ?? ''),
          timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now()
        }));
      }
      return [];
    } catch {
      return [];
    }
  });

  const [memory, setMemory] = useState<number | null>(null);
  const [justCalculated, setJustCalculated] = useState(false);
  const [copiedToast, setCopiedToast] = useState(false);
  const [insertedToast, setInsertedToast] = useState(false);
  const [recalledId, setRecalledId] = useState<string | null>(null);
  const [copiedHistoryId, setCopiedHistoryId] = useState<string | null>(null);
  const [insertedHistoryId, setInsertedHistoryId] = useState<string | null>(null);

  const dragControls = useDragControls();

  // Save history and mode
  useEffect(() => {
    localStorage.setItem('smartprep_calc_mode', calcMode);
  }, [calcMode]);

  useEffect(() => {
    try {
      localStorage.setItem('smartprep_calc_history', JSON.stringify(history.slice(0, MAX_HISTORY)));
    } catch {
      // ignore
    }
  }, [history]);

  const handleOpen = () => {
    if (onToggle) onToggle();
    else setInternalIsOpen(true);
    setIsMinimized(false);
  };

  const handleClose = () => {
    if (onClose) onClose();
    else if (onToggle) onToggle();
    else setInternalIsOpen(false);
  };

  // Helper to store calculation to history (limited to last 5)
  const addToHistory = (eq: string, res: string) => {
    const newItem: HistoryItem = {
      id: Math.random().toString(36).substring(2, 9),
      equation: eq,
      result: res,
      timestamp: Date.now()
    };
    setHistory(prev => [newItem, ...prev].slice(0, MAX_HISTORY));
  };

  // Input numbers and dots
  const handleNum = (val: string) => {
    if (display === 'Error' || display === 'Cannot divide by 0' || justCalculated) {
      setDisplay(val === '.' ? '0.' : val);
      setLastCompletedEq('');
      setJustCalculated(false);
      return;
    }
    if (val === '.') {
      if (!display.includes('.')) {
        setDisplay(display + '.');
      }
      return;
    }
    if (display === '0') {
      setDisplay(val);
    } else {
      setDisplay(display + val);
    }
  };

  // Binary operators (+, −, ×, ÷, ^)
  const handleOperator = (op: string) => {
    setJustCalculated(false);
    setLastCompletedEq('');
    if (display === 'Error' || display === 'Cannot divide by 0') {
      setDisplay('0');
      setEquation('');
      return;
    }

    if (equation && display === '0' && /[\+\−\×\÷\^]\s*$/.test(equation)) {
      setEquation(equation.replace(/[\+\−\×\÷\^]\s*$/, `${op} `));
      return;
    }

    setEquation(prev => `${prev}${display} ${op} `);
    setDisplay('0');
  };

  // Immediate unary functions
  const handleUnary = (fn: string) => {
    if (display === 'Error' || display === 'Cannot divide by 0') return;
    const current = Number(display);
    if (isNaN(current)) return;

    let res = 0;
    switch (fn) {
      case '±':
        res = current * -1;
        break;
      case '%':
        res = current / 100;
        break;
      case '1/x':
        if (current === 0) {
          setDisplay('Cannot divide by 0');
          return;
        }
        res = 1 / current;
        break;
      case 'x²':
        res = Math.pow(current, 2);
        break;
      case 'x³':
        res = Math.pow(current, 3);
        break;
      case '√':
        if (current < 0) {
          setDisplay('Error');
          return;
        }
        res = Math.sqrt(current);
        break;
      case '∛':
        res = Math.cbrt(current);
        break;
      case 'n!':
        if (current < 0 || !Number.isInteger(current)) {
          setDisplay('Error');
          return;
        }
        res = factorial(current);
        break;
      case '|x|':
        res = Math.abs(current);
        break;
      case '10ˣ':
        res = Math.pow(10, current);
        break;
      case 'eˣ':
        res = Math.exp(current);
        break;
      case 'ln':
        if (current <= 0) {
          setDisplay('Error');
          return;
        }
        res = Math.log(current);
        break;
      case 'log':
        if (current <= 0) {
          setDisplay('Error');
          return;
        }
        res = Math.log10(current);
        break;
      case 'sin': {
        const rad = angleMode === 'DEG' ? current * (Math.PI / 180) : current;
        res = Math.sin(rad);
        break;
      }
      case 'cos': {
        const rad = angleMode === 'DEG' ? current * (Math.PI / 180) : current;
        res = Math.cos(rad);
        break;
      }
      case 'tan': {
        const rad = angleMode === 'DEG' ? current * (Math.PI / 180) : current;
        res = Math.tan(rad);
        break;
      }
      default:
        return;
    }

    const formatted = formatCleanNumber(res);
    if (fn !== '±') {
      const completedEq = `${fn}(${display}) =`;
      addToHistory(completedEq, formatted);
      setLastCompletedEq(completedEq);
    }
    setDisplay(formatted);
    setJustCalculated(true);
  };

  // Add parentheses or constants
  const handleInsertSymbol = (sym: string) => {
    setLastCompletedEq('');
    if (sym === 'π') {
      setDisplay(String(Math.PI));
      setJustCalculated(true);
    } else if (sym === 'e') {
      setDisplay(String(Math.E));
      setJustCalculated(true);
    } else if (sym === '(') {
      if (display === '0') {
        setEquation(prev => prev + '(');
      } else {
        setEquation(prev => prev + `${display} × (`);
        setDisplay('0');
      }
    } else if (sym === ')') {
      setEquation(prev => prev + `${display}) `);
      setDisplay('0');
    }
  };

  // Evaluate expression
  const calculate = () => {
    if (display === 'Error' || display === 'Cannot divide by 0') return;
    const fullExpr = `${equation}${display}`;
    if (!fullExpr.trim()) return;

    const { success, result } = evaluateMathExpression(fullExpr, angleMode);
    
    if (success) {
      const completedEq = `${fullExpr} =`;
      addToHistory(completedEq, result);
      setDisplay(result);
      setEquation('');
      setLastCompletedEq(completedEq);
      setJustCalculated(true);
    } else {
      setDisplay(result);
      setLastCompletedEq('');
      setJustCalculated(true);
    }
  };

  // Recall a history calculation result into active display
  const recallHistoryResult = (item: HistoryItem) => {
    setDisplay(item.result);
    if (!equation) {
      setLastCompletedEq(item.equation);
      setJustCalculated(true);
    } else {
      setJustCalculated(false);
    }
    setRecalledId(item.id);
    setTimeout(() => setRecalledId(prev => (prev === item.id ? null : prev)), 1200);
    setActiveTab('keypad');
  };

  // Copy history calculation result
  const copyHistoryResult = (item: HistoryItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    navigator.clipboard.writeText(item.result);
    setCopiedHistoryId(item.id);
    setTimeout(() => setCopiedHistoryId(null), 1500);
  };

  // Insert history calculation to scratchpad notes
  const insertHistoryToNotes = (item: HistoryItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (onInsertToNotes) {
      onInsertToNotes(`Calc: ${item.equation} ${item.result}`);
      setInsertedHistoryId(item.id);
      setTimeout(() => setInsertedHistoryId(null), 1500);
    }
  };

  // Memory operations
  const handleMemory = (op: 'MC' | 'MR' | 'M+' | 'M-' | 'MS') => {
    const currentNum = Number(display);
    if (isNaN(currentNum)) return;

    switch (op) {
      case 'MC':
        setMemory(null);
        break;
      case 'MR':
        if (memory !== null) {
          setDisplay(formatCleanNumber(memory));
          setJustCalculated(true);
        }
        break;
      case 'MS':
        setMemory(currentNum);
        break;
      case 'M+':
        setMemory((prev) => (prev ?? 0) + currentNum);
        break;
      case 'M-':
        setMemory((prev) => (prev ?? 0) - currentNum);
        break;
    }
  };

  // Clear operations
  const clearAll = () => {
    setDisplay('0');
    setEquation('');
    setLastCompletedEq('');
    setJustCalculated(false);
  };

  const handleBackspace = () => {
    if (display === 'Error' || display === 'Cannot divide by 0' || justCalculated) {
      clearAll();
      return;
    }
    setDisplay(prev => prev.length > 1 ? prev.slice(0, -1) : '0');
  };

  // Copy result
  const copyResult = () => {
    if (display && display !== 'Error') {
      navigator.clipboard.writeText(display);
      setCopiedToast(true);
      setTimeout(() => setCopiedToast(false), 1500);
    }
  };

  // Insert to rough work notes
  const insertToNotes = () => {
    if (onInsertToNotes && display && display !== 'Error') {
      onInsertToNotes(`Calc: ${equation ? equation + ' ' : ''}${display}`);
      setInsertedToast(true);
      setTimeout(() => setInsertedToast(false), 1500);
    }
  };

  // Keyboard support
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen || isMinimized) return;
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;

      const key = e.key;

      if (/[0-9]/.test(key)) {
        e.preventDefault();
        handleNum(key);
      } else if (key === '.') {
        e.preventDefault();
        handleNum('.');
      } else if (key === '+') {
        e.preventDefault();
        handleOperator('+');
      } else if (key === '-') {
        e.preventDefault();
        handleOperator('−');
      } else if (key === '*') {
        e.preventDefault();
        handleOperator('×');
      } else if (key === '/') {
        e.preventDefault();
        handleOperator('÷');
      } else if (key === '^') {
        e.preventDefault();
        handleOperator('^');
      } else if (key === '(' || key === ')') {
        e.preventDefault();
        handleInsertSymbol(key);
      } else if (key === 'Enter' || key === '=') {
        e.preventDefault();
        calculate();
      } else if (key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (key === 'Escape') {
        e.preventDefault();
        handleClose();
      } else if (key.toLowerCase() === 'c') {
        e.preventDefault();
        clearAll();
      } else if (key.toLowerCase() === 'h') {
        e.preventDefault();
        setActiveTab(prev => prev === 'keypad' ? 'history' : 'keypad');
      } else if (key.toLowerCase() === 'p') {
        e.preventDefault();
        handleInsertSymbol('π');
      } else if (key === '!') {
        e.preventDefault();
        handleUnary('n!');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isMinimized, display, equation, angleMode, justCalculated]);

  // Unclosed parenthesis counter
  const unclosedParens = useMemo(() => {
    let count = 0;
    for (const char of equation) {
      if (char === '(') count++;
      if (char === ')') count--;
    }
    return Math.max(0, count);
  }, [equation]);

  // Responsive font sizing for display readout
  const displayFontSize = useMemo(() => {
    const len = display.length;
    if (len > 14) return 'text-xl sm:text-2xl';
    if (len > 10) return 'text-2xl sm:text-3xl';
    return 'text-3xl sm:text-4xl';
  }, [display]);

  // Floating trigger button when closed
  if (!isOpen) {
    if (hideFloatingTrigger) return null;
    return (
      <button
        onClick={handleOpen}
        className="fixed bottom-6 right-6 p-3.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-full shadow-2xl hover:bg-slate-800 dark:hover:bg-slate-100 transition-all hover:scale-105 active:scale-95 z-40 border border-slate-700/50 flex items-center justify-center group"
        title="Open Calculator (Press C)"
      >
        <CalcIcon className="w-5 h-5 group-hover:rotate-6 transition-transform" />
      </button>
    );
  }

  // Minimized floating pill
  if (isMinimized) {
    return (
      <motion.div
        drag
        dragMomentum={false}
        className="fixed bottom-3 sm:bottom-6 right-3 sm:right-6 z-50 bg-slate-900/95 text-white dark:bg-slate-900/95 border border-slate-700/80 rounded-full shadow-2xl px-3 sm:px-4 py-2 sm:py-2.5 flex items-center space-x-2 sm:space-x-3 backdrop-blur-md cursor-move select-none max-w-[calc(100vw-1.5rem)]"
      >
        <div className="flex items-center space-x-2 min-w-0" onClick={() => setIsMinimized(false)}>
          <CalcIcon className="w-4 h-4 text-indigo-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-300 hidden sm:inline">Calc:</span>
          <span className="font-mono text-xs sm:text-sm font-bold text-white max-w-[100px] sm:max-w-[130px] truncate">{display}</span>
        </div>
        <div className="flex items-center space-x-1 pl-2 border-l border-slate-700 shrink-0">
          <button
            onClick={() => setIsMinimized(false)}
            className="p-1 hover:text-indigo-400 text-slate-400 rounded-lg transition-colors cursor-pointer"
            title="Expand Calculator"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleClose}
            className="p-1 hover:text-rose-400 text-slate-400 rounded-lg transition-colors cursor-pointer"
            title="Close Calculator"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </motion.div>
    );
  }

  const isClearAllState = display === '0' && equation === '';
  const visibleRecent = expandRecent ? history : history.slice(0, 2);

  return (
    <motion.div 
      drag
      dragControls={dragControls}
      dragListener={false}
      dragMomentum={false}
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className={cn(
        forceDark && 'dark',
        "fixed bottom-2 sm:bottom-6 right-2 sm:right-6 left-2 sm:left-auto bg-white dark:bg-slate-900 rounded-2xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.3)] dark:shadow-[0_25px_70px_-15px_rgba(0,0,0,0.75)] border border-slate-200/90 dark:border-slate-800 overflow-hidden z-50 flex flex-col transition-[width] duration-200 max-w-[calc(100vw-1rem)]",
        calcMode === 'scientific' ? "w-full sm:w-[410px]" : "w-full sm:w-[344px]"
      )}
    >
      {/* Studio Window Chrome / Title Bar */}
      <div 
        onPointerDown={(e) => dragControls.start(e)}
        className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-900/95 border-b border-slate-200/80 dark:border-slate-800 cursor-move select-none backdrop-blur-sm"
      >
        {/* Brand & Status */}
        <div className="flex items-center space-x-2">
          <GripHorizontal className="w-3.5 h-3.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors" />
          <div className="flex items-center space-x-1.5 font-semibold text-xs text-slate-800 dark:text-slate-200">
            <div className="w-4 h-4 rounded-md bg-indigo-600/10 dark:bg-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <CalcIcon className="w-3 h-3" />
            </div>
            <span>Calculator</span>
          </div>
          {memory !== null && (
            <span 
              className="text-[10px] font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums"
              title={`Memory Stored: ${memory}`}
            >
              M
            </span>
          )}
        </div>

        {/* View Switcher, Mode, & Window Controls */}
        <div className="flex items-center space-x-1.5" onPointerDown={(e) => e.stopPropagation()}>
          {/* Segmented View Control (Keypad / History) */}
          <div className="flex items-center bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-lg text-[11px] font-medium">
            <button
              onClick={() => setActiveTab('keypad')}
              className={cn(
                "px-2 py-0.5 rounded-md transition-all cursor-pointer",
                activeTab === 'keypad' 
                  ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold" 
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              )}
            >
              Keypad
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={cn(
                "px-2 py-0.5 rounded-md transition-all cursor-pointer flex items-center gap-1 tabular-nums",
                activeTab === 'history' 
                  ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-semibold" 
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              )}
              title="View Last 5 Calculations (H)"
            >
              <span>History</span>
              {history.length > 0 && (
                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                  {history.length}
                </span>
              )}
            </button>
          </div>

          {/* Scientific Mode Toggle */}
          <button
            onClick={() => setCalcMode(prev => prev === 'standard' ? 'scientific' : 'standard')}
            className={cn(
              "px-1.5 py-0.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer",
              calcMode === 'scientific' 
                ? "bg-indigo-600 text-white" 
                : "text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            )}
            title="Toggle Scientific Mode"
          >
            {calcMode === 'scientific' ? 'Sci' : 'Std'}
          </button>

          {/* Angle mode toggle when scientific */}
          {calcMode === 'scientific' && (
            <button
              onClick={() => setAngleMode(prev => prev === 'DEG' ? 'RAD' : 'DEG')}
              className="px-1 text-[10px] font-bold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
              title="Toggle DEG / RAD"
            >
              {angleMode}
            </button>
          )}

          {/* Window action buttons */}
          <button 
            onClick={() => setIsMinimized(true)}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md transition-colors cursor-pointer"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <button 
            onClick={handleClose} 
            className="p-1 text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 rounded-md transition-colors cursor-pointer"
            title="Close (Esc)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      
      {/* Body Area */}
      <div className="p-3 space-y-2.5 bg-white dark:bg-slate-900">
        {/* High-Contrast Calculator Display Screen */}
        <div className="bg-slate-950 rounded-xl p-3 border border-slate-800/90 shadow-inner flex flex-col justify-between min-h-[104px] relative overflow-hidden select-text">
          {/* Top Line: Ans Quick Recall / Unclosed Parens & Active/Completed Expression */}
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums min-h-[1.25rem]">
            <div className="flex items-center gap-1.5 shrink-0">
              {unclosedParens > 0 && (
                <span className="text-[11px] font-semibold text-amber-400 whitespace-nowrap">
                  ({unclosedParens} open)
                </span>
              )}
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => recallHistoryResult(history[0])}
                  className="text-[11px] text-slate-300 hover:text-white transition-colors inline-flex items-center gap-1 bg-slate-900 hover:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  title={`Previous answer: ${history[0].result}. Click to insert.`}
                >
                  <span className="text-indigo-400 font-semibold">Ans</span>
                  <span className="max-w-[90px] overflow-hidden text-ellipsis">{history[0].result}</span>
                </button>
              )}
            </div>

            <div className="min-w-0 flex-1 text-right text-[11px] font-medium text-slate-400 overflow-x-auto no-scrollbar whitespace-nowrap">
              {equation || lastCompletedEq}
            </div>
          </div>

          {/* Bottom Line: Quick Action Toolbar & Full-Width Scrollable Readout */}
          <div className="flex items-end justify-between gap-2 mt-2 pt-1">
            <div className="flex items-center space-x-1 shrink-0 pb-0.5">
              <button
                type="button"
                onClick={copyResult}
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                title="Copy result"
              >
                {copiedToast ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>

              {onInsertToNotes && (
                <button
                  type="button"
                  onClick={insertToNotes}
                  className="p-1.5 text-slate-400 hover:text-amber-300 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                  title="Insert to Scratchpad Notes"
                >
                  {insertedToast ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <FileText className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>

            <div
              className={cn(
                "min-w-0 flex-1 font-mono font-semibold text-white tabular-nums tracking-tight text-right select-all overflow-x-auto no-scrollbar whitespace-nowrap",
                displayFontSize
              )}
            >
              {display}
            </div>
          </div>
        </div>

        {/* Tab 1: Keypad View */}
        {activeTab === 'keypad' && (
          <div className="space-y-2">
            {/* Compact Interactive Recent Tape */}
            {history.length > 0 && (
              <div className="rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-slate-200/70 dark:border-slate-800/80 text-[11px]">
                  <span className="font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <History className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
                    <span>Recent</span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="text-slate-400 dark:text-slate-500">Click to reuse</span>
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {history.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setExpandRecent(prev => !prev)}
                        className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer tabular-nums"
                      >
                        {expandRecent ? 'Show less' : `Show all (${history.length})`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setHistory([]);
                        setExpandRecent(false);
                      }}
                      className="text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer"
                      title="Clear recent calculations"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70 max-h-[156px] overflow-y-auto">
                  {visibleRecent.map((item) => {
                    const cleanEq = item.equation.replace(/\s*=\s*$/, '').trim();
                    const isJustRecalled = recalledId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "group flex items-center justify-between gap-2 px-2.5 py-1.5 transition-colors",
                          isJustRecalled
                            ? "bg-indigo-50 dark:bg-indigo-950/60"
                            : "hover:bg-white dark:hover:bg-slate-800/70"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => recallHistoryResult(item)}
                          className="flex-1 min-w-0 flex items-baseline justify-between gap-2 text-left cursor-pointer"
                          title={`Insert ${item.result} into current calculation`}
                        >
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {cleanEq}
                          </span>
                          <span className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0 group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors">
                            {isJustRecalled ? 'Inserted' : `= ${item.result}`}
                          </span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={(e) => copyHistoryResult(item, e)}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                            title={`Copy ${item.result}`}
                          >
                            {copiedHistoryId === item.id ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                          {onInsertToNotes && (
                            <button
                              type="button"
                              onClick={(e) => insertHistoryToNotes(item, e)}
                              className="p-1 rounded text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                              title="Send to scratchpad notes"
                            >
                              {insertedHistoryId === item.id ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <FileText className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Low-Profile Memory Toolbar */}
            <div className="grid grid-cols-5 gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-0.5">
              {[
                { label: 'MC', op: 'MC' as const, disabled: memory === null },
                { label: 'MR', op: 'MR' as const, disabled: memory === null },
                { label: 'M+', op: 'M+' as const, disabled: false },
                { label: 'M-', op: 'M-' as const, disabled: false },
                { label: 'MS', op: 'MS' as const, disabled: false },
              ].map(item => (
                <button 
                  key={item.label}
                  onClick={() => handleMemory(item.op)}
                  disabled={item.disabled}
                  className="py-0.5 rounded text-center hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Scientific Functions Grid (When Sci is toggled) */}
            {calcMode === 'scientific' && (
              <div className="grid grid-cols-4 gap-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                {[
                  { label: 'sin', action: () => handleUnary('sin') },
                  { label: 'cos', action: () => handleUnary('cos') },
                  { label: 'tan', action: () => handleUnary('tan') },
                  { label: 'π', action: () => handleInsertSymbol('π') },
                  { label: 'ln', action: () => handleUnary('ln') },
                  { label: 'log', action: () => handleUnary('log') },
                  { label: 'xʸ', action: () => handleOperator('^') },
                  { label: 'e', action: () => handleInsertSymbol('e') },
                  { label: 'x²', action: () => handleUnary('x²') },
                  { label: 'x³', action: () => handleUnary('x³') },
                  { label: '√x', action: () => handleUnary('√') },
                  { label: '∛x', action: () => handleUnary('∛') },
                  { label: '10ˣ', action: () => handleUnary('10ˣ') },
                  { label: 'eˣ', action: () => handleUnary('eˣ') },
                  { label: 'n!', action: () => handleUnary('n!') },
                  { label: '|x|', action: () => handleUnary('|x|') },
                ].map(btn => (
                  <button
                    key={btn.label}
                    onClick={btn.action}
                    className="h-8 bg-slate-100/80 dark:bg-slate-800/60 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold transition-all border border-slate-200/60 dark:border-slate-700 active:scale-95 cursor-pointer"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            )}

            {/* Tactile Keypad Grid */}
            <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
              {/* Row 1: Clear, Parens, Backspace */}
              <button 
                onClick={clearAll} 
                className={cn(
                  "h-11 rounded-xl font-bold text-sm transition-all active:scale-95 flex items-center justify-center cursor-pointer",
                  isClearAllState 
                    ? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700" 
                    : "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/40 hover:bg-rose-100 dark:hover:bg-rose-900/60"
                )}
                title={isClearAllState ? "All Clear" : "Clear (C)"}
              >
                {isClearAllState ? 'AC' : 'C'}
              </button>
              <button 
                onClick={() => handleInsertSymbol('(')} 
                className="h-11 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-semibold text-sm transition-all active:scale-95 cursor-pointer"
              >
                (
              </button>
              <button 
                onClick={() => handleInsertSymbol(')')} 
                className="h-11 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-semibold text-sm transition-all active:scale-95 cursor-pointer"
              >
                )
              </button>
              <button 
                onClick={handleBackspace} 
                className="h-11 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-medium transition-all active:scale-95 flex items-center justify-center cursor-pointer"
                title="Backspace"
              >
                <Delete className="w-4 h-4" />
              </button>

              {/* Row 2: Standard Unary Quickies & Divide */}
              <button 
                onClick={() => handleUnary('√')} 
                className="h-11 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-semibold text-sm transition-all active:scale-95 cursor-pointer"
              >
                √
              </button>
              <button 
                onClick={() => handleUnary('%')} 
                className="h-11 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-semibold text-sm transition-all active:scale-95 cursor-pointer"
              >
                %
              </button>
              <button 
                onClick={() => handleUnary('1/x')} 
                className="h-11 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-semibold text-xs transition-all active:scale-95 cursor-pointer"
              >
                1/x
              </button>
              <button 
                onClick={() => handleOperator('÷')} 
                className="h-11 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100/80 dark:border-indigo-900/40 rounded-xl font-bold text-lg transition-all active:scale-95 flex items-center justify-center cursor-pointer"
              >
                ÷
              </button>

              {/* Row 3: 7 8 9 × */}
              <button 
                onClick={() => handleNum('7')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                7
              </button>
              <button 
                onClick={() => handleNum('8')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                8
              </button>
              <button 
                onClick={() => handleNum('9')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                9
              </button>
              <button 
                onClick={() => handleOperator('×')} 
                className="h-11 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100/80 dark:border-indigo-900/40 rounded-xl font-bold text-lg transition-all active:scale-95 flex items-center justify-center cursor-pointer"
              >
                ×
              </button>

              {/* Row 4: 4 5 6 − */}
              <button 
                onClick={() => handleNum('4')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                4
              </button>
              <button 
                onClick={() => handleNum('5')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                5
              </button>
              <button 
                onClick={() => handleNum('6')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                6
              </button>
              <button 
                onClick={() => handleOperator('−')} 
                className="h-11 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100/80 dark:border-indigo-900/40 rounded-xl font-bold text-lg transition-all active:scale-95 flex items-center justify-center cursor-pointer"
              >
                −
              </button>

              {/* Row 5: 1 2 3 + */}
              <button 
                onClick={() => handleNum('1')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                1
              </button>
              <button 
                onClick={() => handleNum('2')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                2
              </button>
              <button 
                onClick={() => handleNum('3')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                3
              </button>
              <button 
                onClick={() => handleOperator('+')} 
                className="h-11 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 border border-indigo-100/80 dark:border-indigo-900/40 rounded-xl font-bold text-lg transition-all active:scale-95 flex items-center justify-center cursor-pointer"
              >
                +
              </button>

              {/* Row 6: ± 0 . = */}
              <button 
                onClick={() => handleUnary('±')} 
                className="h-11 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-semibold text-sm transition-all active:scale-95 cursor-pointer"
                title="Toggle Sign (±)"
              >
                ±
              </button>
              <button 
                onClick={() => handleNum('0')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                0
              </button>
              <button 
                onClick={() => handleNum('.')} 
                className="h-11 bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl font-semibold text-base text-slate-900 dark:text-white shadow-2xs transition-all active:scale-95 cursor-pointer"
              >
                .
              </button>
              <button 
                onClick={calculate} 
                className="h-11 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white rounded-xl font-bold text-xl shadow-md shadow-indigo-600/30 transition-all active:scale-95 flex items-center justify-center cursor-pointer"
                title="Calculate (Enter or =)"
              >
                =
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: Detailed History View (Last 5 Calculations) */}
        {activeTab === 'history' && (
          <div className="space-y-2.5 pt-0.5">
            {/* Header & Clear */}
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Calculation History</span>
                  <span className="text-[10px] font-normal text-slate-400">({history.length}/{MAX_HISTORY})</span>
                </h4>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Tap to recall any result into your active calculation
                </p>
              </div>

              {history.length > 0 && (
                <button
                  onClick={() => setHistory([])}
                  className="text-[11px] text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer"
                  title="Clear history"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {/* List */}
            {history.length === 0 ? (
              <div className="py-8 text-center text-slate-400 space-y-2 bg-slate-50 dark:bg-slate-950/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4">
                <History className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-700" />
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">No calculations stored yet</p>
                <p className="text-[11px] text-slate-400 max-w-[200px] mx-auto">
                  Perform calculations to automatically keep your last 5 results here for reference.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-0.5">
                {history.map((item, index) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700/60 transition-all group"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mb-0.5">
                      <span className="font-mono text-slate-500 dark:text-slate-400 truncate pr-2">
                        {item.equation}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                        {index === 0 ? `Latest · ${formatRelativeTime(item.timestamp)}` : formatRelativeTime(item.timestamp)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-slate-200/60 dark:border-slate-700/50">
                      <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate max-w-[155px]">
                        {item.result}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => recallHistoryResult(item)}
                          className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                          title="Insert into display"
                        >
                          <CornerDownLeft className="w-3 h-3" />
                          <span>Use</span>
                        </button>
                        <button
                          onClick={(e) => copyHistoryResult(item, e)}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                          title="Copy result"
                        >
                          {copiedHistoryId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        {onInsertToNotes && (
                          <button
                            onClick={(e) => insertHistoryToNotes(item, e)}
                            className="p-1 rounded-lg text-slate-400 hover:text-amber-500 dark:hover:text-amber-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                            title="Insert into Scratchpad"
                          >
                            {insertedHistoryId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <FileText className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Back Button */}
            <button
              onClick={() => setActiveTab('keypad')}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Return to Keypad</span>
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}
