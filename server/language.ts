import type { DetectedLanguage } from './types.ts';

const SWAHILI_MARKERS = new Set([
  'habari', 'mambo', 'sasa', 'vipi', 'jambo', 'shikamoo', 'marahaba',
  'asante', 'ahsante', 'karibu', 'pole', 'samahani', 'tafadhali',
  'ndio', 'ndiyo', 'hapana', 'sawa', 'haya', 'poa', 'nzuri', 'salama',
  'kwa', 'nini', 'lini', 'wapi', 'nani', 'vipi', 'gani', 'je',
  'naomba', 'nataka', 'nahitaji', 'naweza', 'unaweza', 'unajua',
  'msaada', 'tafadhali', 'bei', 'shilingi', 'pesa', 'lipa', 'mpesa',
  'nyumbani', 'kazi', 'safari', 'hoteli', 'ndege', 'gari', 'tiketi',
  'leo', 'kesho', 'jana', 'saa', 'asubuhi', 'mchana', 'jioni', 'usiku',
  'bwana', 'dada', 'kaka', 'rafiki', 'ndugu', 'mteja', 'wateja',
  'naitwa', 'yangu', 'yako', 'yetu', 'yake', 'hii', 'hiyo', 'ile',
  'kuhusu', 'kwenye', 'katika', 'lakini', 'sababu', 'baada', 'kabla',
  'vizuri', 'haraka', 'zaidi', 'kidogo', 'sana', 'kabisa', 'bado',
  'uko', 'niko', 'tuko', 'wako', 'mko', 'nimepata', 'sijui', 'sijaelewa',
  'elezea', 'nieleze', 'niambie', 'nisaidie', 'tuambie', 'tunapatikana',
  'muda', 'tarehe', 'mwezi', 'mwaka', 'mimi', 'wewe', 'yeye', 'sisi',
  'nyinyi', 'wao', 'hapa', 'pale', 'huku', 'kule', 'kutoka', 'kwenda',
  'huduma', 'maelezo', 'taarifa', 'swali', 'maswali', 'jibu', 'majibu',
  'fanya', 'tuma', 'piga', 'andika', 'soma', 'ona', 'sikiliza',
]);

const ENGLISH_MARKERS = new Set([
  'hello', 'hi', 'hey', 'good', 'morning', 'afternoon', 'evening', 'thanks',
  'thank', 'please', 'sorry', 'excuse', 'yes', 'no', 'okay', 'ok', 'sure',
  'what', 'when', 'where', 'who', 'why', 'how', 'which', 'can', 'could',
  'would', 'should', 'will', 'need', 'want', 'help', 'info', 'information',
  'price', 'cost', 'book', 'booking', 'order', 'payment', 'pay', 'invoice',
  'today', 'tomorrow', 'yesterday', 'time', 'date', 'week', 'month', 'year',
  'about', 'with', 'from', 'have', 'this', 'that', 'your', 'our', 'their',
  'are', 'you', 'the', 'and', 'for', 'not', 'but', 'just', 'like', 'know',
  'tell', 'explain', 'send', 'call', 'write', 'read', 'check', 'available',
  'service', 'services', 'support', 'question', 'answer', 'message', 'file',
  'image', 'document', 'pdf', 'please', 'account', 'details', 'hours',
]);

export function detectLanguage(text: string): DetectedLanguage {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\s'-]/gu, ' ')
    .trim();

  if (!cleaned) return 'unknown';

  const words = cleaned.split(/\s+/).filter((w) => w.length >= 2);
  if (words.length === 0) return 'unknown';

  let swScore = 0;
  let enScore = 0;

  for (const word of words) {
    if (SWAHILI_MARKERS.has(word)) swScore += 1;
    if (ENGLISH_MARKERS.has(word)) enScore += 1;
  }

  // Swahili-specific bigrams and prefixes boost accuracy on short phrases
  if (/\b(habari|shikamoo|mambo vipi|sijambo|hakuna matata|naomba msaada|bei gani|kwa ajili)\b/i.test(cleaned)) {
    swScore += 2;
  }
  if (/\b(good morning|how are you|can you|thank you|how much|i need|i want)\b/i.test(cleaned)) {
    enScore += 2;
  }

  if (swScore === 0 && enScore === 0) {
    return 'unknown';
  }
  if (swScore > 0 && enScore > 0 && Math.abs(swScore - enScore) <= 1) {
    return 'mixed';
  }
  return swScore > enScore ? 'sw' : 'en';
}

export function formatLanguageLabel(lang: DetectedLanguage): string {
  switch (lang) {
    case 'sw':
      return 'Kiswahili';
    case 'en':
      return 'English';
    case 'mixed':
      return 'Swahili / English';
    default:
      return 'Auto';
  }
}
