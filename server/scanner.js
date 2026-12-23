import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { getGeminiApiKey, getSetting, listUsers } from './db.js';

const require = createRequire(import.meta.url);
let pdfParse = null;
try {
  pdfParse = require('pdf-parse/lib/pdf-parse.js');
} catch {
  try {
    pdfParse = require('pdf-parse');
  } catch {
    pdfParse = null;
  }
}

const MONTH_MAP = {
  jan: '01', january: '01', feb: '02', february: '02', mar: '03', march: '03',
  apr: '04', april: '04', may: '05', jun: '06', june: '06', jul: '07', july: '07',
  aug: '08', august: '08', sep: '09', sept: '09', september: '09',
  oct: '10', october: '10', nov: '11', november: '11', dec: '12', december: '12',
};

function pad2(v) {
  return String(v).padStart(2, '0');
}

function normYear(y) {
  const s = String(y);
  return s.length === 2 ? `20${s}` : s;
}

function slotFromTime(timeStr) {
  if (!timeStr) return '';
  const m = timeStr.match(/^(\d{1,2}):\d{2}\s*(AM|PM)$/i);
  if (!m) return '';
  let h = Number(m[1]);
  const ap = m[2].toUpperCase();
  if (ap === 'PM' && h !== 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  if (h >= 5 && h < 12) return 'Morning';
  if (h >= 12 && h < 17) return 'Afternoon';
  if (h >= 17 && h < 20) return 'Evening';
  return 'Night';
}

export function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function parseTextDirect(rawText, filename, users = []) {
  const text = String(rawText || '').replace(/\r/g, '\n');
  const lower = text.toLowerCase();

  let vendor = '';
  let category = 'Travel';
  let reference_no = '';
  let expense_date = '';
  let expense_time = '';
  let amount = null;
  let payment_mode = 'Cash';
  let employee_name = '';
  let route_or_details = '';

  // Vendor & Category
  if (lower.includes('rapido')) {
    vendor = lower.includes('auto') ? 'Rapido Auto' : 'Rapido Car';
    category = 'Travel';
  } else if (lower.includes('uber') || lower.includes('thanks for riding')) {
    vendor = lower.includes('uber go') ? 'Uber Go AC' : (lower.includes('auto') ? 'Uber Auto' : 'Uber Cab');
    category = 'Travel';
  } else if (lower.includes('ola')) {
    vendor = 'Ola';
    category = 'Travel';
  } else if (/chinese bite|aagri tadka|restaurant|dine in|bill no|swiggy|zomato|hotel|cafe/i.test(text)) {
    category = 'Food';
    const firstLine = text.split('\n').map((l) => l.trim()).find((l) => l.length > 3 && l.length < 40);
    vendor = firstLine || 'Restaurant';
  }

  // Ride ID / Bill No / Vehicle Plate
  const rideMatch = text.match(/\b(RD\d{12,22})\b/i);
  if (rideMatch) {
    reference_no = rideMatch[1].toUpperCase();
  } else {
    const billMatch = text.match(/bill\s*no\.?\s*[:#-]?\s*([A-Z0-9-]+)/i);
    if (billMatch) {
      reference_no = `Bill #${billMatch[1]}`;
    } else {
      const plateMatch = text.match(/\b(MH\s?\d{2}\s?[A-Z]{1,2}\s?\d{4})\b/i);
      if (plateMatch) reference_no = plateMatch[1].replace(/\s+/g, '').toUpperCase();
    }
  }

  // Date: "Dec 21st 2026" or "Dec 17, 2026"
  const d1 = text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i);
  if (d1 && MONTH_MAP[d1[1].toLowerCase()]) {
    expense_date = `${d1[3]}-${MONTH_MAP[d1[1].toLowerCase()]}-${pad2(d1[2])}`;
  }
  if (!expense_date) {
    const d2 = text.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/);
    if (d2) {
      const dd = Number(d2[1]);
      const mm = Number(d2[2]);
      if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
        expense_date = `${normYear(d2[3])}-${pad2(mm)}-${pad2(dd)}`;
      }
    }
  }
  if (!expense_date && filename) {
    const d3 = filename.match(/(\d{1,2})(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(\d{4})/i);
    if (d3 && MONTH_MAP[d3[2].toLowerCase()]) {
      expense_date = `${d3[3]}-${MONTH_MAP[d3[2].toLowerCase()]}-${pad2(d3[1])}`;
    }
  }

  // Time
  const tm = text.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM))\b/i);
  if (tm) expense_time = tm[1].toUpperCase().replace(/\s+/, ' ');

  // Amount
  const amtPatterns = [
    /Grand\s+Total\s*[:₹Rs.\s]*([\d,]+(?:\.\d{1,2})?)/i,
    /Selected\s+Price\s*[:₹Rs.\s]*([\d,]+(?:\.\d{1,2})?)/i,
    /\bTotal\s*[:₹Rs.\s]*([\d,]+(?:\.\d{1,2})?)/i,
    /Sub\s*Total\s*[:₹Rs.\s]*([\d,]+(?:\.\d{1,2})?)/i,
    /₹\s*([\d,]+(?:\.\d{1,2})?)/,
  ];
  for (const re of amtPatterns) {
    const m = text.match(re);
    if (m) {
      const val = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(val) && val > 0) {
        amount = val;
        break;
      }
    }
  }

  // Payment mode
  if (lower.includes('upi')) payment_mode = 'UPI';
  else if (lower.includes('card')) payment_mode = 'Card';
  else payment_mode = 'Cash';

  // Extract EXACT customer/passenger name first (NEVER match driver names like "Akshay Kolambekar"!)
  let rawPassenger = '';
  // Uber: "Thanks for riding, Jayesh" / "Thanks for riding, Sahil" / "Thanks for riding, akshay" / "Thanks for riding, Om"
  const uberName = text.match(/Thanks\s+for\s+riding,?\s*([A-Za-z][A-Za-z .'-]{1,40})/i);
  if (uberName) {
    rawPassenger = uberName[1].split('\n')[0].trim();
  }
  // Rapido: first non-empty line before Ride ID "RD..."
  if (!rawPassenger) {
    const rapidoLines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const rdIdx = rapidoLines.findIndex((l) => /^RD\d{12,22}$/i.test(l));
    if (rdIdx > 0) {
      const candidate = rapidoLines[rdIdx - 1];
      if (/^[A-Za-z][A-Za-z .'-]{1,40}$/.test(candidate) && !/customer\s*name|booking|history/i.test(candidate)) {
        rawPassenger = candidate;
      }
    }
  }
  // Generic receipt: "Name: Jayesh (M: ...)"
  if (!rawPassenger) {
    const nameLabel = text.match(/(?:Customer\s+Name|Passenger\s+Name|\bName)\s*[:\-]\s*([A-Za-z][A-Za-z .'-]{1,40})/i);
    if (nameLabel) {
      rawPassenger = nameLabel[1].split(/[(\n]/)[0].trim();
    }
  }

  // Match extracted passenger name against DB users FIRST (exact/first-name/short-name match)
  if (rawPassenger) {
    const rpLower = rawPassenger.toLowerCase();
    const rpFirst = rpLower.split(/\s+/)[0];
    const matchedUser = users.find((u) => {
      const uLower = u.name.toLowerCase();
      const uFirst = uLower.split(/\s+/)[0];
      const uShort = u.short_name.toLowerCase();
      return (
        uLower === rpLower ||
        uShort === rpLower ||
        uFirst === rpFirst ||
        uLower.includes(rpLower)
      );
    });
    if (matchedUser) {
      employee_name = matchedUser.name;
    } else {
      // Keep the actual PDF passenger name (Title Case) even if that member isn't created in Settings yet!
      employee_name = rawPassenger
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
    }
  } else {
    // Only fall back to scanning full text if no dedicated customer line exists
    for (const u of users) {
      const first = u.name.split(/\s+/)[0];
      if (
        lower.includes(u.name.toLowerCase()) ||
        new RegExp(`\\b${first}\\b`, 'i').test(text) ||
        new RegExp(`\\b${u.short_name}\\b`, 'i').test(text)
      ) {
        employee_name = u.name;
        break;
      }
    }
  }

  // Distance / quick route snippet
  const kmMatch = text.match(/(\d+(?:\.\d+)?\s*kilometres?)/i);
  if (kmMatch) route_or_details = kmMatch[1];

  // Clean description
  const slot = slotFromTime(expense_time);
  let description = '';
  if (vendor.includes('Rapido')) {
    const mode = vendor.includes('Auto') ? 'Auto' : 'Cab';
    description = `${slot ? slot + ' ' : ''}${mode} (Rapido)`;
  } else if (vendor.includes('Uber')) {
    const mode = vendor.includes('Auto') ? 'Rickshaw (Uber Auto)' : 'Cab (Uber)';
    description = `${slot ? slot + ' ' : ''}${mode}`;
  } else if (category === 'Food') {
    description = vendor ? `Meal (${vendor})` : 'Team Meal / Food';
  } else {
    description = filename.replace(/\.[^.]+$/, '');
  }

  return {
    employee_name,
    expense_date,
    expense_time,
    description,
    category,
    vendor,
    reference_no,
    route_or_details,
    amount,
    payment_mode,
    confidence: expense_date && amount ? 'high' : 'low',
  };
}

async function callGeminiExtract(buffer, mimeType, filename, users) {
  const apiKey = await getGeminiApiKey();
  if (!apiKey) return { used: false, reason: 'No Gemini API key configured (add in Settings -> AI Scanner).' };

  const memberNames = users.map((u) => u.name).join(', ');
  const prompt = `Extract expense receipt data and return ONLY valid JSON with these exact keys:
{
  "employee_name": "match closest from [${memberNames}] or empty string",
  "expense_date": "YYYY-MM-DD",
  "expense_time": "e.g. 08:37 AM or empty string",
  "description": "short label e.g. Morning Cab (Uber) or Lunch (Restaurant Name)",
  "category": "Travel | Food | Accommodation | Supplies | Other",
  "vendor": "Uber Go AC | Uber Auto | Rapido Car | Rapido Auto | Restaurant name",
  "reference_no": "Ride ID, Bill No, or Vehicle Plate",
  "route_or_details": "pickup -> drop or key items",
  "amount": number (exact final total paid in INR, no symbol),
  "payment_mode": "Cash | UPI | Card"
}
File name: ${filename}`;

  const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];
  let res = null;
  let lastErr = '';

  for (const model of modelsToTry) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: mimeType,
                  data: buffer.toString('base64'),
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    });

    if (res.ok) break;
    const errText = await res.text();
    lastErr = `Gemini API error (${res.status} on ${model}): ${errText.slice(0, 180)}`;
    if (res.status !== 404) {
      throw new Error(lastErr);
    }
  }

  if (!res || !res.ok) {
    throw new Error(lastErr || 'No available Gemini model responded.');
  }

  const json = await res.json();
  const rawContent = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = rawContent.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned);
  return {
    used: true,
    data: {
      employee_name: String(parsed.employee_name || ''),
      expense_date: String(parsed.expense_date || ''),
      expense_time: String(parsed.expense_time || ''),
      description: String(parsed.description || filename),
      category: String(parsed.category || 'Travel'),
      vendor: String(parsed.vendor || ''),
      reference_no: String(parsed.reference_no || ''),
      route_or_details: String(parsed.route_or_details || ''),
      amount: parsed.amount != null ? Number(parsed.amount) : null,
      payment_mode: String(parsed.payment_mode || 'Cash'),
    },
  };
}

export async function scanReceiptBuffer({ buffer, mimeType, filename, currentUser }) {
  const users = await listUsers();
  const aiMode = await getSetting('ai_mode', 'auto');
  const isPdf = mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf');

  let rawText = '';
  let parsed = null;
  let source = 'pdf_parser';
  let aiNotice = '';

  // Step 1: Free direct PDF text parser (instant, ₹0 cost for Uber & Rapido!)
  if (isPdf && pdfParse) {
    try {
      const data = await pdfParse(buffer);
      rawText = data?.text || '';
      parsed = parseTextDirect(rawText, filename, users);
    } catch (err) {
      aiNotice = `PDF parser note: ${err.message}`;
    }
  }

  // Step 2: Gemini AI fallback if direct parser missed date/amount OR file is an image
  const needsAi = !parsed || !parsed.expense_date || !parsed.amount || !isPdf;
  if (needsAi && aiMode !== 'direct_only') {
    try {
      const aiRes = await callGeminiExtract(buffer, mimeType, filename, users);
      if (aiRes.used && aiRes.data) {
        parsed = {
          ...(parsed || {}),
          ...aiRes.data,
          employee_name: aiRes.data.employee_name || parsed?.employee_name || currentUser?.name || '',
        };
        source = 'gemini_ai';
      } else {
        aiNotice = aiRes.reason;
      }
    } catch (err) {
      aiNotice = `AI fallback failed: ${err.message}. Please verify fields manually.`;
    }
  }

  if (!parsed) {
    parsed = {
      employee_name: currentUser?.name || users[0]?.name || '',
      expense_date: new Date().toISOString().slice(0, 10),
      expense_time: '',
      description: filename.replace(/\.[^.]+$/, ''),
      category: 'Travel',
      vendor: '',
      reference_no: '',
      route_or_details: '',
      amount: null,
      payment_mode: 'Cash',
    };
    source = 'manual';
  } else if (!parsed.employee_name) {
    parsed.employee_name = currentUser?.name || users[0]?.name || '';
  }

  return { parsed, rawText, source, aiNotice };
}
