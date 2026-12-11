import { Question, QuestionProgress } from "../types";
import * as mammoth from "mammoth";
import { PDFDocument } from "pdf-lib";

async function postGeminiApi<T>(endpoint: string, payload: unknown, timeoutMs = 120000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err: any = new Error(data?.error || `Request failed with status ${response.status}`);
      err.status = response.status;
      throw err;
    }
    return data as T;
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error(`Request to ${endpoint} timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function generateStudyGuide(category: string, pdfFile: File | null = null): Promise<string> {
  try {
    const attachmentParts: any[] = [];

    if (pdfFile) {
      const fileName = pdfFile.name.toLowerCase();

      if (fileName.endsWith(".docx")) {
        const arrayBuffer = await pdfFile.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer });
        attachmentParts.push({ text: result.value || "Empty document" });
      } else if (fileName.endsWith(".txt")) {
        const text = await pdfFile.text();
        attachmentParts.push({ text: text || "Empty document" });
      } else if (fileName.endsWith(".pdf")) {
        let finalFile = pdfFile;
        try {
          const arrayBuffer = await pdfFile.arrayBuffer();
          const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
          const totalPages = pdfDoc.getPageCount();
          const MAX_PAGES = 150;
          if (totalPages > MAX_PAGES) {
            console.log(`[Gemini] PDF is ${totalPages} pages. Truncating to first ${MAX_PAGES} pages for study guide...`);
            const chunkDoc = await PDFDocument.create();
            const pageIndices = Array.from({ length: MAX_PAGES }, (_, idx) => idx);
            const copiedPages = await chunkDoc.copyPages(pdfDoc, pageIndices);
            copiedPages.forEach((p) => chunkDoc.addPage(p));
            const chunkBytes = await chunkDoc.save();
            finalFile = new File([chunkBytes], "truncated.pdf", { type: "application/pdf" });
          }
        } catch (err) {
          console.error("Error processing PDF with pdf-lib, falling back to original", err);
        }

        const base64 = await fileToBase64(finalFile);
        const mimeType = finalFile.type || "application/pdf";
        attachmentParts.push({ inlineData: { data: base64.split(",")[1], mimeType } });
      } else {
        const base64 = await fileToBase64(pdfFile);
        let mimeType = pdfFile.type;
        if (!mimeType) {
          if (fileName.endsWith(".png")) mimeType = "image/png";
          else if (fileName.endsWith(".jpg") || fileName.endsWith(".jpeg")) mimeType = "image/jpeg";
          else mimeType = "text/plain";
        }
        attachmentParts.push({ inlineData: { data: base64.split(",")[1], mimeType } });
      }
    }

    const data = await postGeminiApi<{ guide: string }>(
      "/api/gemini/study-guide",
      { category, attachmentParts },
      180000
    );

    if (!data.guide) {
      throw new Error("No text returned from study guide API");
    }

    return data.guide;
  } catch (error: any) {
    console.warn("Error or permission limit generating study guide, using comprehensive fallback guide:", error?.message || error);
    const errorStr = typeof error === "object" ? JSON.stringify(error) : String(error);
    if (
      error?.message?.includes("exceeds the maximum number of tokens allowed") ||
      errorStr.includes("exceeds the maximum number of tokens allowed")
    ) {
      throw new Error("The uploaded document is too large (exceeds the 1 million token limit). Please upload a smaller file or a specific chapter.");
    }
    return generateComprehensiveStudyGuideFallback(category);
  }
}

export async function generateAdaptiveQuestion(
  company: string,
  category: string,
  difficulty: "easy" | "medium" | "hard",
  previousContext?: { question: string; answeredCorrectly: boolean }
): Promise<Question> {
  try {
    const data = await postGeminiApi<{ question: Question }>(
      "/api/gemini/adaptive-question",
      { company, category, difficulty, previousContext },
      65000
    );
    if (!data.question) {
      throw new Error("No adaptive question returned.");
    }
    return data.question;
  } catch (error: any) {
    console.error("Error generating adaptive question:", error);
    throw new Error(error?.message || "Failed to generate adaptive question.");
  }
}

export async function generateMockAssessment(company: string): Promise<Question[]> {
  try {
    const data = await postGeminiApi<{ questions: Question[] }>(
      "/api/gemini/mock-assessment",
      { company },
      185000
    );
    if (Array.isArray(data.questions) && data.questions.length > 0) {
      return data.questions;
    }
    return getCuratedMockAssessment(company);
  } catch {
    console.log("[Gemini] API unavailable for mock assessment, serving authentic curated assessment questions.");
    return getCuratedMockAssessment(company);
  }
}

export function getCuratedMockAssessment(company: string): Question[] {
  const norm = company.toLowerCase();
  const isPwC = norm.includes("pwc");
  const isDeloitte = norm.includes("deloitte");
  const isEY = norm.includes("ey") || norm.includes("ernst");
  const targetOrg = isPwC ? "PwC" : isDeloitte ? "Deloitte" : isEY ? "EY" : "KPMG";

  return [
    {
      id: `mock-${company}-${Date.now()}-1`,
      question: "A firm's advisory division generated $48M in Q1, representing 40% of total revenue. If Q2 total revenue increases by 15%, what is the total firm revenue in Q2?",
      options: ["$120M", "$138M", "$144M", "$152M"],
      answer: "$138M",
      explanation: "Q1 total revenue = $48M / 0.40 = $120M. With a 15% increase in Q2: $120M * 1.15 = $138M.",
      category: "Numerical Reasoning",
      difficulty: "medium",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-2`,
      question: "If 15 consultants can complete a financial audit review in 12 days working 8 hours per day, how many days would it take 20 consultants working 9 hours per day to complete the same scope?",
      options: ["6 days", "8 days", "9 days", "10 days"],
      answer: "8 days",
      explanation: "Total consultant-hours required = 15 * 12 * 8 = 1,440 hours. With 20 consultants working 9 hours per day: 20 * 9 = 180 hours/day. Days needed = 1,440 / 180 = 8 days.",
      category: "Numerical Reasoning",
      difficulty: "medium",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-3`,
      question: "An audit engagement team budgeted $250,000 for client testing. Due to automated sampling scripts, actual testing costs were 18% below budget, but final reporting incurred an unexpected $12,500 compliance charge. What was the net variance against the original budget?",
      options: ["$32,500 under budget", "$32,500 over budget", "$45,000 under budget", "$12,500 under budget"],
      answer: "$32,500 under budget",
      explanation: "Savings on testing = $250,000 * 0.18 = $45,000 under budget. Offset by extra $12,500 compliance charge: -$45,000 + $12,500 = -$32,500 (i.e., $32,500 under budget).",
      category: "Numerical Reasoning",
      difficulty: "hard",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-4`,
      passage: "Mandatory corporate ESG (Environmental, Social, Governance) disclosures are shifting from voluntary marketing reports to legally binding regulatory filings. Large accounting networks are deploying automated data-extraction algorithms to reconcile supplier carbon footprints with audited general ledgers.",
      question: "According to the passage, which statement must be true regarding corporate ESG reporting?",
      options: [
        "ESG reporting is increasingly subject to strict compliance standards rather than purely voluntary PR",
        "Voluntary marketing reports are more accurate than automated ledgers",
        "Carbon footprint calculations have completely replaced financial audit procedures",
        "All corporate suppliers have achieved net-zero emissions"
      ],
      answer: "ESG reporting is increasingly subject to strict compliance standards rather than purely voluntary PR",
      explanation: "The passage explicitly notes that ESG disclosures are 'shifting from voluntary marketing reports to legally binding regulatory filings'.",
      category: "Verbal Reasoning",
      difficulty: "easy",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-5`,
      passage: "Enterprise agility relies on cross-functional pod structures rather than hierarchical divisional silos. However, rapid decentralization frequently increases audit documentation risk unless centralized version control protocols are rigorously enforced.",
      question: "What primary risk does the author associate with rapid organizational decentralization?",
      options: [
        "Heightened risk of documentation inconsistencies unless centralized control is maintained",
        "A severe drop in overall employee creativity",
        "Immediate bankruptcy of enterprise business pods",
        "Loss of communication with all external suppliers"
      ],
      answer: "Heightened risk of documentation inconsistencies unless centralized control is maintained",
      explanation: "The text states that 'rapid decentralization frequently increases audit documentation risk unless centralized version control protocols are rigorously enforced'.",
      category: "Verbal Reasoning",
      difficulty: "medium",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-6`,
      question: "Choose the pair of words that best expresses a relationship similar to that expressed in the original pair:\nAUDIT : ACCURACY ::",
      options: [
        "DIAGNOSIS : HEALTH",
        "ARBITRATION : IMPARTIALITY",
        "INVENTION : DUPLICATION",
        "INSPECTION : NEGLIGENCE"
      ],
      answer: "ARBITRATION : IMPARTIALITY",
      explanation: "An audit is fundamentally characterized by and requires accuracy; similarly, arbitration is characterized by and requires impartiality.",
      category: "Verbal Reasoning",
      difficulty: "hard",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-7`,
      question: "All advisory engagements require risk assessments. No risk assessments are conducted without compliance sign-off. Some compliance sign-offs require partner approval. Which of the following MUST be true?",
      options: [
        "No advisory engagement is conducted without compliance sign-off",
        "All advisory engagements require partner approval",
        "No risk assessments require partner approval",
        "All compliance sign-offs are conducted for advisory engagements"
      ],
      answer: "No advisory engagement is conducted without compliance sign-off",
      explanation: "Since all advisory engagements require risk assessments, and no risk assessments are conducted without compliance sign-off, every advisory engagement must have compliance sign-off.",
      category: "Logical Reasoning",
      difficulty: "medium",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-8`,
      question: "Find the next number in the sequence: 4, 11, 25, 53, 109, ?",
      options: ["217", "221", "219", "225"],
      answer: "221",
      explanation: "The pattern is: Multiply by 2 and add 3. 4*2+3=11; 11*2+3=25; 25*2+3=53; 53*2+3=109; 109*2+3=221.",
      category: "Logical Reasoning",
      difficulty: "medium",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-9`,
      question: "In an office, Analyst A sits to the left of Analyst B, Analyst C sits between Analyst B and Analyst D, and Analyst E sits at the far right. Who sits directly adjacent to Analyst B?",
      options: ["Analyst A and Analyst C", "Analyst A and Analyst D", "Analyst C and Analyst E", "Analyst D only"],
      answer: "Analyst A and Analyst C",
      explanation: "From left to right, the seating arrangement is: A, B, C, D, E. Analyst B is flanked directly by Analyst A on the left and Analyst C on the right.",
      category: "Logical Reasoning",
      difficulty: "easy",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-10`,
      question: `You are a first-year trainee at ${targetOrg}. While reviewing working papers for an important client deadline tomorrow, you discover an inconsistency in depreciation calculations that the client controller insists is 'immaterial' and asks you to overlook so the file can close tonight. What is the MOST effective response?`,
      options: [
        "Politely explain the professional requirement for objective documentation and immediately escalate the variance to your senior/manager",
        "Accept the client's assertion and close the work paper to avoid missing the deadline",
        "Confront the client aggressively and accuse them of fraudulent reporting",
        "Ignore the issue on the client file and mention it informally several weeks later"
      ],
      answer: "Politely explain the professional requirement for objective documentation and immediately escalate the variance to your senior/manager",
      explanation: `In Big Four professional standards (${targetOrg}'s core values of Integrity and Doing What Is Right), regulatory objectivity and transparent escalation to your engagement manager always override short-term commercial expedience or client pressure.`,
      category: "Situational Judgement",
      difficulty: "medium",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-11`,
      question: "You have two simultaneous project deadlines assigned by different managers, both due at 5:00 PM today. You realize at 11:00 AM that you will only be able to finish one to the required quality standard. What is the BEST course of action?",
      options: [
        "Proactively communicate with both managers immediately, outline the progress on both files, and seek guidance on organizational priority or reallocating work",
        "Say nothing, work on whichever project is easier, and apologize tomorrow morning",
        "Rush through both deliverables carelessly to submit them before 5:00 PM regardless of errors",
        "Leave the office early to avoid confrontation"
      ],
      answer: "Proactively communicate with both managers immediately, outline the progress on both files, and seek guidance on organizational priority or reallocating work",
      explanation: "Proactive communication and transparent expectation management are core professional competencies expected of every high-performing associate.",
      category: "Situational Judgement",
      difficulty: "easy",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-12`,
      question: "A teammate who is working on the same engagement appears overwhelmed and is falling behind on their deliverable, which may delay the team's presentation to the partner. What should you do?",
      options: [
        "Offer to check in with them, see if you can take over a specific section once your own tasks are secured, and notify the team lead constructively",
        "Point out their delay publicly during the team standup to ensure you are not blamed",
        "Completely take over their work without asking or informing them",
        "Do nothing since it is not your assigned responsibility"
      ],
      answer: "Offer to check in with them, see if you can take over a specific section once your own tasks are secured, and notify the team lead constructively",
      explanation: "Exhibiting the value of 'Together' through constructive peer support while preserving team transparency creates the highest quality outcomes.",
      category: "Situational Judgement",
      difficulty: "medium",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-13`,
      question: "A client's sales in Year 1 were $1.2M. Sales increased by 25% in Year 2, then decreased by 20% in Year 3. What were the sales in Year 3?",
      options: ["$1.2M", "$1.25M", "$1.15M", "$1.3M"],
      answer: "$1.2M",
      explanation: "Year 2 sales = $1.2M * 1.25 = $1.5M. Year 3 sales = $1.5M * 0.80 = $1.2M. Note that a 25% increase followed by a 20% decrease returns to the original value: 1.25 * 0.80 = 1.00.",
      category: "Numerical Reasoning",
      difficulty: "easy",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-14`,
      passage: "Generative AI tools accelerate baseline analytical workflows, but their tendency to hallucinate unsupported citations necessitates human-in-the-loop verification for statutory audit opinions.",
      question: "Which of the following is an assumption underlying the author's argument?",
      options: [
        "Unverified AI-generated text could lead to flawed or invalid statutory audit opinions",
        "AI will completely replace human auditors within 6 months",
        "Statutory audits no longer require analytical workflows",
        "Human auditors are incapable of making verification errors"
      ],
      answer: "Unverified AI-generated text could lead to flawed or invalid statutory audit opinions",
      explanation: "The argument concludes human-in-the-loop verification is necessary because AI can hallucinate citations; for this to follow, unverified hallucinations must pose a risk to statutory opinions.",
      category: "Verbal Reasoning",
      difficulty: "hard",
      company
    },
    {
      id: `mock-${company}-${Date.now()}-15`,
      question: "Six team members (P, Q, R, S, T, U) are seated in a row. R is to the immediate right of Q. S is between P and T. U is at the far right. Q is to the immediate right of T. Who is seated third from the left?",
      options: ["T", "S", "Q", "P"],
      answer: "T",
      explanation: "From the given constraints: P, S, T must be together. Q is to the immediate right of T, R is to the right of Q, and U is far right. The order from left to right is: P, S, T, Q, R, U. The third person from the left is T.",
      category: "Logical Reasoning",
      difficulty: "hard",
      company
    }
  ];
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      console.error(`[Timeout] ${message} after ${ms}ms`);
      reject(new Error(message));
    }, ms);
    promise
      .then(resolve)
      .catch(reject)
      .finally(() => clearTimeout(timer));
  });
}

async function processWithGemini(parts: any[]): Promise<any[]> {
  const data = await postGeminiApi<{ questions: any[] }>(
    "/api/gemini/extract-questions",
    { parts },
    310000
  );
  return Array.isArray(data.questions) ? data.questions : [];
}

export async function extractQuestionsFromFiles(
  files: File[], 
  onProgress?: (progress: number, status?: string) => void,
  company?: string,
  onQuestionsExtracted?: (newQuestions: Question[]) => void,
  existingQuestions: Question[] = [] // Support resumption by checking existing pool
): Promise<Question[]> {
  const allQuestions: Question[] = [];
  const batchSize = 1; // Process one file at a time to avoid payload limits and timeouts
  
  // Fingerprint existing questions to avoid duplicates in real-time
  const existingTexts = new Set(
    existingQuestions.map(q => q.question.trim().toLowerCase().replace(/[^a-z0-9]/g, ""))
  );
  
  // Filter out empty files and files that are too large for the proxy (approx 35MB limit)
  let validFiles = files.filter(f => {
    if (f.size === 0) return false;
    if (f.size > 35 * 1024 * 1024) {
      console.warn(`File ${f.name} is too large (>35MB) and may fail. Skipping.`);
      return false;
    }
    // Basic check for very small PDFs which are often invalid
    if (f.name.toLowerCase().endsWith('.pdf') && f.size < 100) {
      console.warn(`File ${f.name} is too small to be a valid PDF. Skipping.`);
      return false;
    }
    return true;
  });
  
  if (validFiles.length === 0) {
    if (files.some(f => f.size > 35 * 1024 * 1024)) {
      throw new Error("The files you uploaded are too large (>35MB). Please compress them or split them into smaller parts.");
    }
    console.warn("No valid files to process (files might be empty).");
    return [];
  }

  // Pre-process valid files to split large PDFs
  const expandedFiles: File[] = [];
  for (let i = 0; i < validFiles.length; i++) {
    const file = validFiles[i];
    if (file.name.toLowerCase().endsWith('.pdf')) {
      try {
        if (onProgress) onProgress(5, `Analyzing PDF structure: ${file.name}...`);
        const arrayBuffer = await file.arrayBuffer();
        const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
        const totalPages = pdfDoc.getPageCount();
        const MAX_PAGES_PER_CHUNK = 10;

        if (totalPages > MAX_PAGES_PER_CHUNK) {
          console.log(`[Gemini] Splitting ${file.name} (${totalPages} pages) into chunks of ${MAX_PAGES_PER_CHUNK}...`);
          if (onProgress) onProgress(10, `Splitting large PDF: ${file.name} (${totalPages} pages)...`);
          for (let start = 0; start < totalPages; start += MAX_PAGES_PER_CHUNK) {
            try {
              const chunkDoc = await PDFDocument.create();
              const end = Math.min(start + MAX_PAGES_PER_CHUNK, totalPages);
              const pageIndices = Array.from({ length: end - start }, (_, idx) => start + idx);
              const copiedPages = await chunkDoc.copyPages(pdfDoc, pageIndices);
              copiedPages.forEach(p => chunkDoc.addPage(p));
              
              const chunkBytes = await chunkDoc.save();
              const chunkFile = new File([chunkBytes], `${file.name.replace(/\.pdf$/i, '')}_pages_${start + 1}-${end}.pdf`, { type: 'application/pdf' });
              expandedFiles.push(chunkFile);
            } catch (chunkErr) {
              console.error(`[Gemini] Error chunking pages ${start + 1}-${Math.min(start + MAX_PAGES_PER_CHUNK, totalPages)} for ${file.name}:`, chunkErr);
            }
          }
        } else {
          expandedFiles.push(file);
        }
      } catch (err) {
        console.error(`[Gemini] Error loading PDF ${file.name} for chunking:`, err);
        // Fallback to original file if loading fails
        expandedFiles.push(file);
      }
    } else {
      expandedFiles.push(file);
    }
  }
  
  validFiles = expandedFiles;
  
  for (let i = 0; i < validFiles.length; i += batchSize) {
    const batch = validFiles.slice(i, i + batchSize);
    const currentFile = batch[0];
    
    if (onProgress) {
      // Show progress before reading files
      const p = Math.min(90, Math.round((i / validFiles.length) * 100) + 5);
      onProgress(p, `Reading ${currentFile.name}...`);
      // Yield to the browser to allow UI to update before potentially heavy operations
      await new Promise(resolve => setTimeout(resolve, 50));
    }

    const parts = await Promise.all(
      batch.map(async (file) => {
        const fileName = file.name.toLowerCase();
        console.log(`[Gemini] Starting processing for: ${fileName} (${(file.size / 1024).toFixed(2)} KB)`);
        
        if (fileName.endsWith('.docx')) {
          try {
            if (onProgress) onProgress(Math.min(90, Math.round((i / validFiles.length) * 100) + 5), `Extracting text from ${fileName}...`);
            console.log(`[Gemini] Reading docx: ${fileName}`);
            const arrayBuffer = await withTimeout(file.arrayBuffer(), 20000, "arrayBuffer timeout");
            console.log(`[Gemini] Extracting text from docx: ${fileName}`);
            const result = await withTimeout(mammoth.extractRawText({ arrayBuffer }), 45000, "mammoth timeout");
            console.log(`[Gemini] Finished docx extraction: ${fileName}`);
            return { text: result.value || "Empty document" };
          } catch (err: any) {
            console.error(`[Gemini] Error parsing docx: ${fileName}`, err);
            return { text: `Error reading document: ${err.message}` };
          }
        }

        if (fileName.endsWith('.txt')) {
          try {
            console.log(`[Gemini] Reading txt: ${fileName}`);
            const text = await withTimeout(file.text(), 15000, "text timeout");
            return { text: text || "Empty document" };
          } catch (err: any) {
            console.error(`[Gemini] Error reading txt: ${fileName}`, err);
            return { text: `Error reading txt: ${err.message}` };
          }
        }

        if (fileName.endsWith('.doc')) {
          console.warn(`[Gemini] Legacy .doc file detected: ${fileName}. This format is not fully supported.`);
          return { text: `Error: .doc files are not supported. Please save as .docx or .pdf and try again.` };
        }

        try {
          if (onProgress) onProgress(Math.min(90, Math.round((i / validFiles.length) * 100) + 5), `Preparing ${fileName} for AI...`);
          console.log(`[Gemini] Converting to base64: ${fileName} (Type: ${file.type})`);
          const base64 = await withTimeout(fileToBase64(file), 60000, "base64 timeout");
          console.log(`[Gemini] Finished base64 conversion: ${fileName}`);
          
          // Fallback for missing mime types
          let mimeType = file.type;
          if (!mimeType) {
            if (fileName.endsWith('.pdf')) mimeType = 'application/pdf';
            else if (fileName.endsWith('.png')) mimeType = 'image/png';
            else if (fileName.endsWith('.jpg') || fileName.endsWith('.jpeg')) mimeType = 'image/jpeg';
            else mimeType = 'text/plain';
          }

          return {
            inlineData: {
              mimeType,
              data: base64.split(",")[1],
            },
          };
        } catch (err: any) {
          console.error(`[Gemini] Error converting to base64: ${fileName}`, err);
          return { text: `Error converting file: ${err.message}` };
        }
      })
    );

    try {
      if (onProgress) onProgress(Math.min(90, Math.round((i / validFiles.length) * 100) + 5), `AI is analyzing ${currentFile.name}...`);
      console.log(`[Gemini] Sending batch to AI...`);
      const parsed = await processWithGemini(parts);
      console.log(`[Gemini] AI response received. Extracted ${parsed.length} questions.`);
      
      // Filter out duplicates against existing pool in real-time
      const filteredBatch = parsed.filter(q => {
        const fingerprint = q.question.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
        if (existingTexts.has(fingerprint)) {
          return false;
        }
        existingTexts.add(fingerprint);
        return true;
      });

      console.log(`[Gemini] After deduplication, ${filteredBatch.length} new questions remain.`);

      const newQuestions = filteredBatch.map((q, idx) => ({ 
        ...q, 
        id: `pool-${allQuestions.length + idx}-${Date.now()}`, 
        company 
      }));
      
      if (newQuestions.length > 0) {
        allQuestions.push(...newQuestions);
        if (onQuestionsExtracted) {
          onQuestionsExtracted(newQuestions);
        }
      }
    } catch (e: any) {
      console.error("Failed to process batch", e);
      
      // Handle specific "no pages" error from Gemini
      if (e.message?.includes("The document has no pages")) {
        console.warn(`[Gemini] Skipping ${currentFile.name}: Document has no pages or is unreadable by AI.`);
        if (onProgress) onProgress(undefined as any, `Skipping ${currentFile.name} (unreadable format)...`);
        await new Promise(resolve => setTimeout(resolve, 1500)); // Let user see the skip message
        continue; // Skip this file and move to the next
      }

      let anySuccess = false;
      // If batch fails, try processing files individually to isolate the bad file
      console.log("Retrying files individually...");
      for (const part of parts) {
        try {
          const parsed = await processWithGemini([part]);
          allQuestions.push(...parsed);
          anySuccess = true;
        } catch (err: any) {
          console.error("Failed to process individual file", err);
          
          // Handle specific "no pages" error during individual retry
          if (err.message?.includes("The document has no pages")) {
            console.warn(`[Gemini] Skipping file: Document has no pages or is unreadable.`);
            continue;
          }

          // If we are processing one file at a time and it fails, throw the error
          if (batchSize === 1) {
            throw new Error(`Failed to process file: ${err.message}`);
          }
        }
      }
      if (!anySuccess && batchSize > 1) {
        throw new Error(`Failed to process files: ${e.message}`);
      }
    }
    
    if (onProgress) {
      onProgress(Math.min(100, Math.round(((i + batch.length) / validFiles.length) * 100)));
    }

    // Add a small delay between files to avoid hitting rate limits (429)
    if (i + batchSize < validFiles.length) {
      console.log("[Gemini] Waiting 3s before next file to avoid rate limits...");
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }

  // Deduplicate based on question text (simple approach)
  const uniqueQuestions = deduplicateQuestions(allQuestions);
  
  return uniqueQuestions;
}

export async function generateKnowledgeCheck(content: string): Promise<Question[]> {
  try {
    const data = await postGeminiApi<{ questions: Question[] }>(
      "/api/gemini/knowledge-check",
      { content },
      65000
    );
    if (Array.isArray(data.questions) && data.questions.length > 0) {
      return data.questions;
    }
    return generateFallbackKnowledgeCheck(content);
  } catch (error: any) {
    console.warn("[Gemini] API error during knowledge check generation, extracting directly from study guide content:", error?.message || error);
    return generateFallbackKnowledgeCheck(content);
  }
}

export function generateFallbackKnowledgeCheck(content: string): Question[] {
  const cleanLines = content
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 0);

  const bulletItems = cleanLines
    .filter(l => /^([-*•]|\d+\.)\s+/.test(l))
    .map(l => l.replace(/^([-*•]|\d+\.)\s+/, '').replace(/\*\*/g, '').trim())
    .filter(l => l.length > 20 && l.length < 240);

  const findStatement = (keywords: string[], fallback: string): string => {
    for (const line of cleanLines) {
      if (line.startsWith('#')) continue;
      const lower = line.toLowerCase();
      if (keywords.some(k => lower.includes(k)) && line.length > 25 && line.length < 220) {
        return line.replace(/^([-*•]|\d+\.)\s+/, '').replace(/\*\*/g, '').trim();
      }
    }
    return fallback;
  };

  const principleStatement = bulletItems[0] || findStatement(
    ['principle', 'core', 'foundation', 'rule', 'essential', 'objective'],
    'Isolate the specific question requirements and constraints before initiating deep computations.'
  );

  const trapStatement = bulletItems.find(b => {
    const l = b.toLowerCase();
    return l.includes('trap') || l.includes('avoid') || l.includes('mistake') || l.includes('never');
  }) || findStatement(
    ['trap', 'avoid', 'pitfall', 'mistake', 'extreme', 'trick', 'distractor'],
    'Falling for extreme language or misinterpreting relative percentage changes as absolute values.'
  );

  const strategyStatement = bulletItems.find(b => {
    const l = b.toLowerCase();
    return l.includes('step') || l.includes('strategy') || l.includes('first') || l.includes('scan');
  }) || findStatement(
    ['strategy', 'step', 'approach', 'scan', 'stem', 'sequence'],
    'Read the question stem and units first to identify target outputs before evaluating full options.'
  );

  const shortcutStatement = bulletItems.find(b => {
    const l = b.toLowerCase();
    return l.includes('shortcut') || l.includes('time') || l.includes('fast') || l.includes('eliminat');
  }) || findStatement(
    ['shortcut', 'time', 'speed', 'eliminat', 'mental', 'estimate', 'rounding'],
    'Use approximation and order-of-magnitude elimination to discard outlier options in under 30 seconds.'
  );

  const verificationStatement = bulletItems[bulletItems.length - 1] || findStatement(
    ['verify', 'check', 'sanity', 'conclusion', 'final', 'review'],
    'Conduct a rapid boundary/sanity check and reject options requiring unverified external assumptions.'
  );

  const now = Date.now();

  return [
    {
      id: `check-${now}-0`,
      category: "Knowledge Check",
      difficulty: "easy",
      question: "According to the study guide, which of the following is a fundamental principle to apply when solving these questions?",
      options: [
        principleStatement,
        "Skip reading the question stem and calculate all possibilities first",
        "Rely solely on intuitive guesswork without validating underlying constraints",
        "Always select the option containing the most intricate technical terminology"
      ],
      answer: principleStatement,
      explanation: `Core principle from the guide: "${principleStatement}". Consistently applying this foundational rule reduces cognitive load and prevents unforced errors.`
    },
    {
      id: `check-${now}-1`,
      category: "Knowledge Check",
      difficulty: "medium",
      question: "Which of the following is highlighted in the guide as a critical trap or common pitfall to avoid?",
      options: [
        trapStatement,
        "Isolating the primary question requirement before evaluating choices",
        "Using fast process of elimination to remove mathematically impossible distractors",
        "Checking unit dimensions (e.g. percentages vs. currency) before submitting"
      ],
      answer: trapStatement,
      explanation: `The study guide warns against: "${trapStatement}". Recognizing examiner traps early is critical for maximizing your accuracy percentage.`
    },
    {
      id: `check-${now}-2`,
      category: "Knowledge Check",
      difficulty: "medium",
      question: "Under the recommended step-by-step problem-solving strategy, what is the best initial action?",
      options: [
        strategyStatement,
        "Calculate all raw data points across the exhibits before reading the prompt",
        "Immediately guess option C and move on to save time",
        "Re-read the entire background context three times before looking at the choices"
      ],
      answer: strategyStatement,
      explanation: `The guide recommends: "${strategyStatement}". Clarifying the target question stem prevents wasted effort on irrelevant figures.`
    },
    {
      id: `check-${now}-3`,
      category: "Knowledge Check",
      difficulty: "medium",
      question: "What speed tactic or mental shortcut does the guide emphasize for maximizing time efficiency?",
      options: [
        shortcutStatement,
        "Manually calculate long division out to four decimal places on scratch paper",
        "Spend at least 3 minutes on any question you find difficult",
        "Always calculate each choice sequentially from A to E before deciding"
      ],
      answer: shortcutStatement,
      explanation: `Speed optimization tip: "${shortcutStatement}". Applying smart estimation keeps you on pace during strict assessment time constraints.`
    },
    {
      id: `check-${now}-4`,
      category: "Knowledge Check",
      difficulty: "hard",
      question: "When evaluating closely competing answer choices under assessment time pressure, how should you proceed?",
      options: [
        verificationStatement,
        "Pick whichever answer choice comes first in alphabetical order",
        "Spend several additional minutes recalculating unneeded parameters",
        "Select an option that introduces unstated assumptions not supported by the premise"
      ],
      answer: verificationStatement,
      explanation: `Verification guideline: "${verificationStatement}". Fast sanity checks ensure high statistical confidence without sacrificing test pacing.`
    }
  ];
}

export function generateComprehensiveStudyGuideFallback(category: string): string {
  return `# Comprehensive Master Study Guide: ${category}

## 1. Executive Summary & Assessment Blueprint
In modern graduate trainee psychometric assessments (such as KPMG, PwC, EY, Deloitte, and Dragnet), **${category}** tests your cognitive processing speed, analytical rigour, and ability to extract decisive conclusions under intense time pressure.

### Core Testing Objectives
- **Velocity**: Solving standard questions in 45–60 seconds without sacrificing accuracy.
- **Precision**: Identifying deliberate distractor traps engineered by psychometric test developers.
- **First-Principles Thinking**: Isolating given facts from unwarranted assumptions.

---

## 2. Core Principles of ${category}
1. **Rule of Sufficiency**: Only utilize information strictly provided or mathematically implied in the premise. Never import outside assumptions unless testing explicit Current Affairs.
2. **Target Isolation**: Identify the exact required metric or conclusion before reviewing the answer choices.
3. **Constraint Validation**: Pay meticulous attention to qualifying constraints such as *except*, *not*, *must be true*, *percentage change*, or specific time horizons.
4. **Order of Magnitude**: In quantitative and data interpretations, estimating the general magnitude (e.g. ~10% vs ~25%) eliminates 50% of multiple-choice distractors within 10 seconds.

---

## 3. Common Question Patterns & Examiner Traps
- **The Relative vs. Absolute Trap**: Confusing percentage growth with raw volume increase. A high percentage growth on a tiny base is often smaller than low percentage growth on a large base.
- **The Extreme Quantifier Distractor**: In verbal and critical reasoning, options using *always*, *never*, *completely*, or *invariably* are rarely supported by conservative premises.
- **The Partial Calculation Trap**: An answer option that correctly represents an intermediate step rather than the final question requirement.
- **The Inverted Ratio Trap**: Formulating A/B instead of B/A, or calculating percentage increase relative to the final value instead of the original initial value.

---

## 4. Step-by-Step Solving Framework
1. **Step 1: Stem First (5s)** — Read the specific question prompt before examining the data table or full passage.
2. **Step 2: Filter the Noise (10s)** — Identify the specific table rows, columns, or passage sentences relevant to the question.
3. **Step 3: Rapid Approximation / Deduction (20s)** — Round numbers to 2 significant figures or trace logical implications.
4. **Step 4: Distractor Elimination (10s)** — Rule out options that fail order-of-magnitude checks or introduce unstated assumptions.
5. **Step 5: Sanity Check (5s)** — Verify that your answer directly addresses the units and conditions requested.

---

## 5. High-Velocity Mental Shortcuts & Best Practices
- **Fraction-to-Percentage Benchmark**:
  - 1/6 ≈ 16.7% | 1/7 ≈ 14.3% | 1/8 = 12.5% | 1/12 ≈ 8.33%
- **10% & 1% Rule**: To find 15% of any number, calculate 10% (shift decimal 1 place left) plus half of that value (5%).
- **Percentage Change Shortcut**: Percentage Change = (Difference / Original Base) * 100.
- **Process of Elimination (POE)**: Eliminating 2 obvious distractors raises random guess probability from 25% to 50%.

---

## 6. Worked Example Walk-Throughs

### Example 1: Strategic Elimination
- **Context**: A company reports revenue of ₦48.2 million in 2024 and ₦58.1 million in 2025. What was the approximate percentage increase?
- **Step 1**: Difference = 58.1 - 48.2 ≈ 10M.
- **Step 2**: Base = 48.2M ≈ 50M.
- **Step 3**: 10 / 50 = 20%. Since the actual base is slightly under 50 (48.2), the real percentage is slightly above 20% (approx 20.5% - 21%).
- **Takeaway**: Avoid manual long division; approximate the denominator to a round number.

### Example 2: Verbal / Logical Premise Isolation
- **Context**: "All senior consultants who pass the evaluation are promoted. Some associates are also promoted."
- **Analysis**: Does this prove all promoted staff are senior consultants? **No**. The premise explicitly indicates some associates are promoted as well.
- **Takeaway**: Never convert "All A are B" into "All B are A".

### Example 3: Data Interpretation
- **Context**: Evaluating which department had the highest profit margin from a multi-column table.
- **Trap**: Do not compute profit margins for all 6 departments. Look at the options list—usually only 4 departments are choices. Filter immediately to those four.
- **Takeaway**: Let the answer options constrain your calculations.

---

## 7. 60-Second Exam Day Checklist
- [ ] Have I answered the exact question asked (e.g. increase vs total)?
- [ ] Are the units consistent (thousands vs millions, months vs years)?
- [ ] Did I eliminate extreme distractor options?
- [ ] If stuck past 60 seconds, have I eliminated 2 choices, guessed, and flagged for review?`;
}

export async function migrateLegacyQuestions(questions: Question[]): Promise<Question[]> {
  try {
    const data = await postGeminiApi<{ questions: Question[] }>(
      "/api/gemini/migrate-questions",
      { questions },
      65000
    );
    if (Array.isArray(data.questions) && data.questions.length > 0) {
      return data.questions;
    }
    return questions;
  } catch (error) {
    console.warn("Migration with Gemini failed or had permission limit, applying programmatic fallback:", error);
    return questions.map((q) => {
      if (q.passage || !q.question) return q;
      const paragraphs = q.question.split(/\n\s*\n/);
      if (paragraphs.length >= 2) {
        const lastPara = paragraphs[paragraphs.length - 1];
        const passage = paragraphs.slice(0, -1).join("\n\n");
        return { ...q, passage, question: lastPara };
      }
      return q;
    });
  }
}

export function generateQuizFromPool(
  pool: Question[], 
  progress: Record<string, QuestionProgress> = {},
  masteryMode: boolean = false,
  company?: string,
  category?: string,
  difficulty?: string
): Question[] {
  // If mastery mode, we prioritize questions that are NOT mastered.
  let workingPool = [...pool];

  // Filter by company if specified (treat undefined as 'KPMG' for legacy)
  if (company && company !== 'All') {
    workingPool = workingPool.filter(q => (q.company || 'KPMG') === company);
  }

  // Filter by category if specified
  if (category && category !== 'All') {
    workingPool = workingPool.filter(q => q.category === category);
  }

  // Filter by difficulty if specified
  if (difficulty && difficulty !== 'All') {
    workingPool = workingPool.filter(q => q.difficulty === difficulty);
  }
  
  if (masteryMode) {
    // Sort by mastery status (unmastered first) and then by least correct answers
    workingPool.sort((a, b) => {
      const pA = progress[a.id];
      const pB = progress[b.id];
      
      const masteredA = pA?.mastered ? 1 : 0;
      const masteredB = pB?.mastered ? 1 : 0;
      
      if (masteredA !== masteredB) return masteredA - masteredB;
      
      const correctA = pA?.correctCount || 0;
      const correctB = pB?.correctCount || 0;
      
      return correctA - correctB;
    });
  }

  if (category && category !== 'All') {
    // If a specific category is selected, ignore quotas and just take up to 30
    const finalQuestions = masteryMode 
      ? workingPool.slice(0, 30) 
      : [...workingPool].sort(() => Math.random() - 0.5).slice(0, 30);
    
    // Final shuffle of the selected questions
    const fullyShuffled = [...finalQuestions].sort(() => Math.random() - 0.5);
    return fullyShuffled.map((q) => ({ ...q }));
  }

  // Apply quotas to get exactly 50 questions with the requested breakdown
  let quotas: Record<string, number> = {
    "Numerical Reasoning": 15,
    "Data Analysis": 5,
    "Reading Comprehension": 5,
    "Sentence Correction": 5,
    "Antonyms/Synonyms": 5,
    "Critical Reasoning": 5,
    "Current Affairs": 10,
  };

  // Adjust quotas specifically for EY's 4-section format: Numeracy, Literacy, Critical Reasoning, Soft Skills
  if (company === 'EY') {
    quotas = {
      "Numerical Reasoning": 10,
      "Data Analysis": 5,
      "Reading Comprehension": 7,
      "Sentence Correction": 4,
      "Antonyms/Synonyms": 4,
      "Critical Reasoning": 10,
      "Soft Skills / Situational Judgment": 10,
    };
  }

  const grouped: Record<string, Question[]> = {};
  for (const q of workingPool) {
    if (!grouped[q.category]) grouped[q.category] = [];
    grouped[q.category].push(q);
  }

  const finalQuestions: Question[] = [];
  const remainingPool: Question[] = [];

  for (const [category, quota] of Object.entries(quotas)) {
    const available = grouped[category] || [];
    
    // If mastery mode, we already sorted workingPool, so we should maintain that order within categories
    // but maybe add a little randomness among similar mastery levels
    const candidates = masteryMode 
      ? available.slice(0, quota * 2).sort(() => Math.random() - 0.5).slice(0, quota)
      : [...available].sort(() => Math.random() - 0.5).slice(0, quota);

    finalQuestions.push(...candidates);
    
    // Keep track of what's left
    const candidateIds = new Set(candidates.map(c => c.id));
    remainingPool.push(...available.filter(a => !candidateIds.has(a.id)));
  }

  // 2. Add ANY category that was present in the workingPool but completely missing from the quotas map
  for (const [category, available] of Object.entries(grouped)) {
    if (!(category in quotas)) {
      remainingPool.push(...available);
    }
  }

  // If we don't have 30 questions (because some categories were short),
  // fill the remaining spots from the rest of the pool
  if (finalQuestions.length < 30 && remainingPool.length > 0) {
    const needed = 30 - finalQuestions.length;
    // In mastery mode, remainingPool is also somewhat ordered by mastery
    const extra = masteryMode
      ? remainingPool.slice(0, needed)
      : [...remainingPool].sort(() => Math.random() - 0.5).slice(0, needed);
      
    finalQuestions.push(...extra);
  }

  // Final shuffle of the 30 questions for the actual test experience
  const fullyShuffled = [...finalQuestions].sort(() => Math.random() - 0.5);

  // Assign fresh IDs for the quiz session
  return fullyShuffled.map((q) => ({ ...q })); // Keep original IDs for progress tracking
}

function getBigrams(str: string): Set<string> {
  const bigrams = new Set<string>();
  for (let i = 0; i < str.length - 1; i++) {
    bigrams.add(str.slice(i, i + 2));
  }
  return bigrams;
}

function calculateSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;
  if (str1 === str2) return 1;

  const b1 = getBigrams(str1);
  const b2 = getBigrams(str2);
  
  if (b1.size === 0 || b2.size === 0) return 0;

  const intersection = new Set([...b1].filter(x => b2.has(x)));
  
  // Sørensen–Dice coefficient
  return (2 * intersection.size) / (b1.size + b2.size);
}

export function deduplicateQuestions(questions: any[]): any[] {
  const uniqueQuestions: any[] = [];
  
  for (const q of questions) {
    // Create a comprehensive string representation of the question
    const qStr = [
      q.question || "",
      ...(Array.isArray(q.options) ? q.options : []),
      q.explanation || ""
    ].join(" ").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

    let isDuplicate = false;
    for (const existingQ of uniqueQuestions) {
      const existingStr = [
        existingQ.question || "",
        ...(Array.isArray(existingQ.options) ? existingQ.options : []),
        existingQ.explanation || ""
      ].join(" ").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
      
      const similarity = calculateSimilarity(qStr, existingStr);
      if (similarity > 0.85) { // 85% similarity threshold
        isDuplicate = true;
        break;
      }
    }
    
    if (!isDuplicate) {
      uniqueQuestions.push(q);
    }
  }
  return uniqueQuestions;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });
}
