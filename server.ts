import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import multer from 'multer';
import mammoth from 'mammoth';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  classifyDocument,
  extractSearchablePdfText,
  parseDelimitedText,
  validateFileSecurity,
} from './src/engines/documentPipeline';
import * as XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 - 1, // strictly < 10 MiB
    files: 1,
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'CalcuRank Professional Audit Suite',
      owner: 'Muhammad Usman',
      ownerEmail: 'muhusman074@gmail.com',
      aiConfigured: Boolean(getGeminiClient()),
      timestamp: new Date().toISOString(),
    });
  });

  // Server-side deterministic document parser + optional Gemini multimodal OCR for scanned PDFs/images
  app.post('/api/documents/parse', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No document file received.' });
        return;
      }

      const bytes = new Uint8Array(file.buffer);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const security = validateFileSecurity(file.originalname, file.mimetype, bytes);

      if (!security.ok) {
        res.status(422).json({
          error: security.message,
          sha256,
          securityCheck: 'Blocked',
        });
        return;
      }

      const ext = file.originalname.split('.').pop()?.toLowerCase() ?? '';
      const currency = typeof req.body?.currency === 'string' ? req.body.currency : 'USD';
      const invokeOcr = req.body?.invokeOcr === 'true';

      let rawPreviewText = '';
      let parsedTableHeaders: string[] = [];
      let parsedTableRows: string[][] = [];
      let extractionMethod = 'deterministic_csv';
      let ocrRequired = false;
      let ocrExtractedFields: Array<{
        label: string;
        originalText: string;
        normalizedValue: string;
        pageNumber?: number;
        confidence: number;
      }> = [];

      if (ext === 'docx') {
        extractionMethod = 'deterministic_docx';
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        rawPreviewText = result.value.slice(0, 10000);
      } else if (ext === 'xlsx' || ext === 'xls') {
        extractionMethod = 'deterministic_xlsx';
        const wb = XLSX.read(file.buffer, { type: 'buffer' });
        const sheetName = wb.SheetNames[0];
        const ws = wb.Sheets[sheetName];
        const matrix = (XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false }) as string[][])
          .map((r) => (Array.isArray(r) ? r.map((c) => (c == null ? '' : String(c).trim())) : []))
          .filter((r) => r.some((c) => c !== ''));
        if (matrix.length >= 1) {
          parsedTableHeaders = matrix[0];
          parsedTableRows = matrix.slice(1, 200);
        }
        rawPreviewText = `Sheets: ${wb.SheetNames.join(', ')}\n${matrix
          .slice(0, 30)
          .map((r) => r.join(' | '))
          .join('\n')}`;
      } else if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
        extractionMethod = 'deterministic_csv';
        const text = file.buffer.toString('utf8');
        rawPreviewText = text.slice(0, 10000);
        const matrix = parseDelimitedText(text, ext === 'tsv' ? '\t' : undefined);
        if (matrix.length >= 2) {
          parsedTableHeaders = matrix[0];
          parsedTableRows = matrix.slice(1, 200);
        }
      } else if (ext === 'pdf') {
        extractionMethod = 'deterministic_pdf';
        const pdfRes = extractSearchablePdfText(bytes);
        rawPreviewText = pdfRes.text;
        ocrRequired = pdfRes.isLikelyScanned;
      } else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
        extractionMethod = 'gemini_ocr';
        ocrRequired = true;
      }

      if ((ocrRequired || invokeOcr) && ['pdf', 'png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
        const ai = getGeminiClient();
        if (ai) {
          try {
            const base64Data = file.buffer.toString('base64');
            const mimeType =
              ext === 'pdf'
                ? 'application/pdf'
                : ext === 'png'
                  ? 'image/png'
                  : ext === 'webp'
                    ? 'image/webp'
                    : 'image/jpeg';

            const aiResp = await ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: {
                parts: [
                  { inlineData: { mimeType, data: base64Data } },
                  {
                    text: `Extract verifiable financial audit fields from this document in currency ${currency}. Never invent values that are not visibly printed. Return clean JSON.`,
                  },
                ],
              },
              config: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    summaryText: { type: Type.STRING },
                    fields: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          label: { type: Type.STRING },
                          originalText: { type: Type.STRING },
                          normalizedValue: { type: Type.STRING },
                          pageNumber: { type: Type.INTEGER },
                          confidence: { type: Type.NUMBER },
                        },
                      },
                    },
                  },
                },
              },
            });
            const parsed = JSON.parse((aiResp.text ?? '{}').trim());
            if (typeof parsed.summaryText === 'string' && parsed.summaryText.trim()) {
              rawPreviewText = parsed.summaryText;
            }
            if (Array.isArray(parsed.fields)) {
              ocrExtractedFields = parsed.fields;
              extractionMethod = 'gemini_ocr';
            }
          } catch (ocrErr) {
            console.error('OCR extraction failed:', ocrErr);
          }
        }
      }

      const category = classifyDocument(file.originalname, parsedTableHeaders, rawPreviewText);

      res.json({
        fileName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        sha256,
        category,
        extractionMethod,
        ocrRequired,
        rawPreviewText,
        parsedTableHeaders,
        parsedTableRows,
        ocrExtractedFields,
        securityCheck: 'Passed',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document processing failed';
      res.status(500).json({ error: msg });
    }
  });

  // Part 12: AI-Assisted Audit Intelligence (Gemini 4 Hydrogen — strictly cited, non-authoritative)
  app.post('/api/ai/audit-assist', async (req, res) => {
    try {
      const { taskType, engagementContext, userQuestion } = req.body ?? {};
      if (!taskType || typeof taskType !== 'string') {
        res.status(400).json({ error: 'taskType is required.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Gemini API key is not configured in server environment secrets. Add GEMINI_API_KEY in Settings > Secrets to enable AI Audit Intelligence.',
        });
        return;
      }

      const safeContext = JSON.stringify(engagementContext ?? {}).slice(0, 24000);
      const safeQuestion = typeof userQuestion === 'string' ? userQuestion.slice(0, 1200) : '';

      const systemInstruction = [
        'You are the CalcuRank AI Audit Assistant supporting qualified chartered accountants and auditors under ISA and IFRS.',
        'CRITICAL GOVERNANCE RULES:',
        '1. Reference ONLY actual source data provided in the engagementContext JSON. Never fabricate balances, invoices, documents, or audit evidence.',
        '2. Clearly explain your reasoning and cite exact account codes, workpaper codes, finding codes, journal numbers, or document filenames from the provided data.',
        '3. Never issue an audit opinion and never state that a working paper or balance is "verified" or "approved"—every output is an AI-generated draft subject to independent auditor verification.',
        '4. Format all monetary amounts in the exact engagement currency provided.',
      ].join('\n');

      const prompt = [
        `Requested Audit Intelligence Task: ${taskType}`,
        safeQuestion ? `Auditor Prompt / Focus: ${safeQuestion}` : '',
        `Actual Engagement Data Snapshot (JSON):\n${safeContext}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING, description: 'Concise professional audit narrative grounded in actual data.' },
              reasoning: { type: Type.STRING, description: 'Transparent step-by-step analytical reasoning referencing exact numbers.' },
              sourceReferences: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Exact account codes, journal IDs, document names, or workpaper refs cited.',
              },
              recommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Actionable audit procedures or management inquiries subject to auditor review.',
              },
            },
            required: ['summary', 'reasoning', 'sourceReferences', 'recommendations'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText || '{}');

      res.json({
        model: 'gemini-4-hydrogen',
        taskType,
        aiLabel: 'AI-Generated — Subject to Auditor Verification',
        summary: parsed.summary || 'No narrative returned.',
        reasoning: parsed.reasoning || '',
        sourceReferences: Array.isArray(parsed.sourceReferences) ? parsed.sourceReferences : [],
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI Audit Intelligence request failed';
      console.error('Gemini Audit Assist Error:', message);
      res.status(502).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CalcuRank Professional Audit Suite running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CalcuRank server:', err);
  process.exit(1);
});
