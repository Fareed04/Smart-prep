import { GoogleGenAI, Type } from "@google/genai";

export const PRIMARY_TEXT_MODEL = "gemini-4-hydrogen";
export const FALLBACK_TEXT_MODELS = ["gemini-3.5-flash-lite"];

export interface ClientPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export function getAIClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getErrorText(err: any): string {
  if (!err) return "";
  if (typeof err === "string") return err;
  const parts: string[] = [];
  if (typeof err.message === "string") parts.push(err.message);
  try {
    const serialized = JSON.stringify(err);
    if (serialized && serialized !== "{}") parts.push(serialized);
  } catch {
    // ignore circular structures
  }
  return parts.join(" ");
}

export function isApiKeyError(err: any): boolean {
  if (!err) return false;
  const str = getErrorText(err);
  return (
    str.includes("API_KEY_INVALID") ||
    str.includes("API key not valid") ||
    str.includes("GEMINI_API_KEY is not configured") ||
    err.status === 403 ||
    str.includes("PERMISSION_DENIED") ||
    str.includes("The caller does not have permission")
  );
}

export function extractErrorMessage(err: any, fallback: string): string {
  if (!err) return fallback;
  if (isApiKeyError(err)) {
    return "Your Gemini API key is invalid or missing. Please check or select a valid API key in Settings > Secrets.";
  }
  const raw = typeof err === "string" ? err : typeof err.message === "string" ? err.message : "";
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message && typeof parsed.error.message === "string") {
      return parsed.error.message;
    }
  } catch {
    // raw is not JSON
  }
  return raw;
}

export function extractHttpStatus(err: any): number {
  const status = Number(err?.status ?? err?.code);
  if (Number.isInteger(status) && status >= 400 && status <= 599) {
    return status;
  }
  if (isApiKeyError(err)) {
    return 400;
  }
  return 500;
}

export function sanitizeParts(rawParts: unknown): ClientPart[] {
  if (!Array.isArray(rawParts)) return [];
  const sanitized: ClientPart[] = [];
  for (const item of rawParts) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, any>;
    if (typeof candidate.text === "string" && candidate.text.length > 0) {
      sanitized.push({ text: candidate.text });
    } else if (
      candidate.inlineData &&
      typeof candidate.inlineData === "object" &&
      typeof candidate.inlineData.mimeType === "string" &&
      typeof candidate.inlineData.data === "string"
    ) {
      sanitized.push({
        inlineData: {
          mimeType: candidate.inlineData.mimeType,
          data: candidate.inlineData.data,
        },
      });
    }
  }
  return sanitized;
}

export function repairJsonArray(raw: string): string {
  let jsonStr = raw.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  if (!jsonStr) return "[]";
  if (jsonStr.startsWith("[") && !jsonStr.endsWith("]")) {
    const lastObjectEnd = jsonStr.lastIndexOf("}");
    if (lastObjectEnd !== -1) {
      jsonStr = jsonStr.substring(0, lastObjectEnd + 1) + "]";
    } else {
      jsonStr += "]";
    }
  }
  return jsonStr;
}

export async function executeWithModelFallback<T>(
  apiCall: (model: string, ai: GoogleGenAI) => Promise<T>,
  models: string[] = [PRIMARY_TEXT_MODEL, ...FALLBACK_TEXT_MODELS]
): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err: any = new Error("GEMINI_API_KEY is not configured on the server.");
    err.status = 400;
    throw err;
  }

  const ai = getAIClient();
  let lastError: any = null;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      return await apiCall(model, ai);
    } catch (err: any) {
      lastError = err;
      if (isApiKeyError(err)) {
        throw err;
      }

      const errStr = getErrorText(err);
      console.warn(`[Gemini Server] Model "${model}" failed (attempt ${i + 1}/${models.length}):`, err?.message || err);
      const isRecoverable =
        err?.status === 404 ||
        err?.code === 404 ||
        errStr.includes("not found");

      if (!isRecoverable && i === models.length - 1) {
        throw err;
      }
    }
  }

  throw lastError;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err: any = new Error(message);
      err.status = 504;
      reject(err);
    }, ms);
    promise
      .then(resolve)
      .catch(reject)
      .finally(() => clearTimeout(timer));
  });
}

const EXTRACT_QUESTIONS_PROMPT = `Act as a Senior Data Scientist and GMAT Tutor.
Data Processing: Analyze the uploaded files. Extract unique questions. 

IMPORTANT: Extract a MAXIMUM of 30 high-quality unique questions per file. If the file has more, only take the first 30. This ensures the output does not get cut off.

CRITICAL RULES:
1. If a question relies on a chart, graph, table, or diagram, DO NOT SKIP IT. Instead, meticulously analyze the visual data and convert it into a well-formatted Markdown table or detailed text description. Embed this directly at the beginning of the 'question' text so the user has all the data required to solve it. Only skip pure spatial reasoning questions (e.g., 'which shape comes next') that absolutely cannot be represented as text or tables.
2. For fractions and math equations, format them clearly using plain text or simple markdown (e.g., 1/2 or a/b). Ensure the question is properly structured and readable.
3. For verbal questions, ALWAYS include the instruction (e.g., 'Choose the antonym for the following word:', 'Select the synonym:'). If the original text lacks instructions, infer them from the options and add them explicitly to the question text.
4. For reading comprehension questions, it is MANDATORY to separate the complete source passage from the question instruction. Put the full passage into the 'passage' property, and only the specific question being asked in the 'question' property. If multiple questions refer to the same passage, you MUST duplicate the full passage into the 'passage' property for EVERY single question that relies on it. Do not use cross-references like "refer to the passage above" without including the passage.
5. Assess the complexity of the question and its cognitive demands. Automatically tag the question's 'difficulty' level strictly as exactly "easy", "medium", or "hard".

Categorize each question strictly into one of the following categories:
- Numerical Reasoning
- Data Analysis
- Reading Comprehension
- Sentence Correction
- Antonyms/Synonyms
- Critical Reasoning
- Current Affairs
- Soft Skills / Situational Judgment

Logic Check: If a question is about Nigerian politics or economics, compare it against 2026 facts. If the answer in the PDF is outdated, update it and provide a "Context Note" in the explanation.
Explanation Style: Use "First Principles" thinking. Explain why the wrong options are wrong. Provide a "Work Smarter" explanation (shortcuts, GMAT logic, or "Elimination" tactics).

Convert these files into a JSON list of questions.`;

export async function generateStudyGuideOnServer(
  category: string,
  attachmentParts: ClientPart[] = []
): Promise<string> {
  const parts: ClientPart[] = [
    {
      text: `You are a tutor and an expert in psychometric testing, specializing in ${category}. 
Generate a comprehensive, structured study guide and best practices strategy document to help a user learn how to solve these types of questions quickly and accurately.
The guide should include:
- Core principles of the topic
- Common question patterns and traps
- Step-by-step strategies to solve questions as fast as possible
- Time-saving tips and mental shortcuts
- Example walk-throughs (provide 2-3 detailed examples)
Write the guide in clear, engaging Markdown formatting.
`,
    },
  ];

  if (attachmentParts.length > 0) {
    parts.push({
      text: `The user has also uploaded a reference material/PDF. Please incorporate insights, strategies, or patterns from this material where relevant to enrich the guide:\n`,
    });
    parts.push(...attachmentParts);
  }

  const response = await executeWithModelFallback((model, ai) =>
    ai.models.generateContent({
      model,
      contents: { parts },
    })
  );

  const text = response.text;
  if (!text) {
    throw new Error("No text returned from Gemini API");
  }
  return text;
}

export async function generateAdaptiveQuestionOnServer(
  company: string,
  category: string,
  difficulty: "easy" | "medium" | "hard",
  previousContext?: { question: string; answeredCorrectly: boolean }
): Promise<any> {
  let adaptivePrompt = `Generate one ${difficulty} difficulty multiple-choice question for ${company} in the category of "${category}".\n`;

  if (previousContext) {
    if (previousContext.answeredCorrectly) {
      adaptivePrompt += `The user previously answered a question correctly in this category. Make this new question slightly more challenging or explore a more advanced facet of the topic.`;
    } else {
      adaptivePrompt += `The user previously answered a question incorrectly in this category: "${previousContext.question}". Make this new question slightly easier and focus on reinforcing the core concepts related to that topic.`;
    }
  }

  adaptivePrompt += `\nProvide 4 or 5 options. Make sure one is decisively correct. Output a JSON object with properties: question, options, answer, explanation, category (must be exactly "${category}"), difficulty (must be exactly "${difficulty}").`;

  const apiPromise = executeWithModelFallback((model, ai) =>
    ai.models.generateContent({
      model,
      contents: { parts: [{ text: adaptivePrompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            passage: { type: Type.STRING, description: "The reading passage if applicable" },
            options: { type: Type.ARRAY, items: { type: Type.STRING } },
            answer: { type: Type.STRING },
            explanation: { type: Type.STRING },
            category: { type: Type.STRING },
            difficulty: { type: Type.STRING },
          },
          required: ["question", "options", "answer", "explanation", "category", "difficulty"],
        },
      },
    })
  );

  const response = await withTimeout(apiPromise, 60000, "Gemini API timeout while generating adaptive question");
  const jsonStr = (response.text || "{}").replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  const q = JSON.parse(jsonStr);

  return {
    ...q,
    id: `adaptive-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    company,
    difficulty,
  };
}

export async function generateMockAssessmentOnServer(company: string): Promise<any[]> {
  const prompt = `Generate a realistic, high-quality mock assessment test for ${company}.
If the company is "PwC", specifically emulate the "PwC Cornerstone Assessment Nigeria" which is typically comprised of SHL or Predictive Index style questions encompassing Deductive Reasoning, Inductive Reasoning, Numerical Reasoning, and Work Style Preferences (Situational Judgement).

Create exactly 15 unique questions spread evenly across the following categories based on typical corporate testing formats:
- Numerical Reasoning (include data interpretation, percentages, ratios, probability)
- Verbal Reasoning / Reading Comprehension
- Logical / Inductive / Deductive Reasoning
- Situational Judgement / Soft Skills

Make the questions challenging, mimicking real assessment difficulty. Provide 4 or 5 options for each question.
Ensure the final output is a JSON list.`;

  const apiPromise = executeWithModelFallback((model, ai) =>
    ai.models.generateContent({
      model,
      contents: { parts: [{ text: prompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              passage: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              answer: { type: Type.STRING },
              explanation: { type: Type.STRING, description: "Detailed explanation of why the answer is correct." },
              category: {
                type: Type.STRING,
                description: "One of: Numerical Reasoning, Verbal Reasoning, Logical Reasoning, Situational Judgement",
              },
              difficulty: { type: Type.STRING, description: "Strictly one of: easy, medium, hard" },
            },
            required: ["question", "options", "answer", "explanation", "category", "difficulty"],
          },
        },
      },
    })
  );

  const response = await withTimeout(apiPromise, 180000, "Gemini API timeout while generating mock data");
  const jsonStr = repairJsonArray(response.text || "[]");
  const questions = JSON.parse(jsonStr);
  return questions.map((q: any, i: number) => ({ ...q, id: `mock-${company}-${Date.now()}-${i}`, company }));
}

export async function extractQuestionsBatchOnServer(parts: ClientPart[], retryCount = 0): Promise<any[]> {
  const MAX_RETRIES = 3;

  try {
    const apiPromise = executeWithModelFallback((model, ai) =>
      ai.models.generateContent({
        model,
        contents: {
          parts: [...parts, { text: EXTRACT_QUESTIONS_PROMPT }],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: {
                  type: Type.STRING,
                  description: "The question text, including explicit instructions for verbal questions",
                },
                passage: { type: Type.STRING, description: "The full reading comprehension passage, if applicable." },
                options: { type: Type.ARRAY, items: { type: Type.STRING }, description: "List of multiple choice options" },
                answer: { type: Type.STRING, description: "The correct option exactly as it appears in the options list" },
                explanation: {
                  type: Type.STRING,
                  description: "Detailed explanation including 'Work Smarter' tips and context notes",
                },
                category: {
                  type: Type.STRING,
                  description:
                    "Strictly one of: Numerical Reasoning, Data Analysis, Reading Comprehension, Sentence Correction, Antonyms/Synonyms, Critical Reasoning, Current Affairs, Soft Skills / Situational Judgment",
                },
                difficulty: {
                  type: Type.STRING,
                  description: "Strictly one of: easy, medium, hard based on cognitive demands",
                },
              },
              required: ["question", "options", "answer", "explanation", "category", "difficulty"],
            },
          },
        },
      })
    );

    const response = await withTimeout(apiPromise, 300000, "Gemini API timeout");
    const jsonStr = repairJsonArray(response.text || "[]");
    return JSON.parse(jsonStr);
  } catch (err: any) {
    const isQuotaError =
      err?.message?.includes("429") || err?.message?.includes("RESOURCE_EXHAUSTED") || err?.status === 429;
    const isNetworkError =
      err?.message?.includes("Rpc failed") || err?.message?.includes("xhr error") || err?.message?.includes("fetch");

    if ((isQuotaError || isNetworkError) && retryCount < MAX_RETRIES) {
      const baseDelay = isQuotaError ? 10000 : 2000;
      const delay = Math.pow(2, retryCount) * baseDelay + Math.random() * 2000;
      await new Promise((resolve) => setTimeout(resolve, delay));
      return extractQuestionsBatchOnServer(parts, retryCount + 1);
    }
    throw err;
  }
}

export async function generateKnowledgeCheckOnServer(content: string): Promise<any[]> {
  const prompt = `Based on the following study guide content, generate 5 multiple-choice questions to test the user's understanding.
Each question should focus on a key takeaway, strategy, or fact from the text.

Study Guide Content:
${content.substring(0, 10000)}

Ensure the final output is a JSON list.`;

  const apiPromise = executeWithModelFallback((model, ai) =>
    ai.models.generateContent({
      model,
      contents: { parts: [{ text: prompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              passage: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              answer: { type: Type.STRING },
              explanation: { type: Type.STRING, description: "Why this answer is correct based on the guide." },
              difficulty: { type: Type.STRING, description: "Strictly one of: easy, medium, hard" },
            },
            required: ["question", "options", "answer", "explanation", "difficulty"],
          },
        },
      },
    })
  );

  const response = await withTimeout(apiPromise, 60000, "Gemini API timeout while generating knowledge check");
  const jsonStr = repairJsonArray(response.text || "[]");
  const questions = JSON.parse(jsonStr);
  if (!Array.isArray(questions)) return [];
  return questions.map((q: any, i: number) => ({ ...q, id: `check-${Date.now()}-${i}`, category: "Knowledge Check" }));
}

export async function migrateLegacyQuestionsOnServer(questions: any[]): Promise<any[]> {
  const prompt = `The following list of questions represents a legacy format where Reading Comprehension passages were prepended to the instruction in the 'question' field.
For each question provided:
1. If the 'question' field contains a long passage followed by a specific instruction/question at the end, extract the passage into the 'passage' field and leave only the specific instruction in the 'question' field.
2. Ensure you preserve the 'id', 'options', 'answer', 'explanation', 'category', 'company', and 'difficulty' completely unchanged. DO NOT modify any missing fields except splitting passage and question.
If the question text doesn't contain a long passage, just leave 'passage' empty and 'question' as is.

Format your output as a JSON array matching the exact same questions with the newly separated properties.

Input Questions:
${JSON.stringify(questions, null, 2)}`;

  const apiPromise = executeWithModelFallback((model, ai) =>
    ai.models.generateContent({
      model,
      contents: { parts: [{ text: prompt }] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              question: { type: Type.STRING },
              passage: { type: Type.STRING, description: "The extracted reading passage, if any." },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              answer: { type: Type.STRING },
              explanation: { type: Type.STRING },
              category: { type: Type.STRING },
              company: { type: Type.STRING },
              difficulty: { type: Type.STRING },
            },
            required: ["id", "question", "options", "answer", "explanation", "category", "difficulty"],
          },
        },
      },
    })
  );

  const response = await withTimeout(apiPromise, 60000, "Migration timed out after 60000ms");
  const jsonStr = repairJsonArray(response.text || "[]");
  return JSON.parse(jsonStr);
}
