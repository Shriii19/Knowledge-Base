import { searchWords } from './guide-search.js';

const ignored = new Set(`a about after again all am an and any are arent as at be been before being but by can cannot cant case check
  client code computer connect could couldnt currently day desktop device devices did didnt do does doesnt doing dont during
  error experiencing failed failing fails failure fault faults fix for from get gets getting had has have having help how i
  in incident into is isnt issue issues it its laptop laptops machine machines me my need needs no not notebook now of
  office on only or our pc please problem problems recently report reported says see seeing showing shows since some
  someone something still stopped support system technician than that the their them then there they this ticket time to
  today trouble unable user using very was we were when whenever will windows with without wont work working works would
  yesterday use used keep keeps also even just same trying try tried always sometimes workstation suddenly anymore much
  times available repeatedly assistance request floor room building desk location department`.split(/\s+/));
const symptomWords = new Set('offline slow freeze crash stuck missing blank jam loud denied expired overheating bsod flicker full loop drain'.split(' '));
const specificSubjects = new Set('wifi print vpn dns dhcp spooler bluetooth outlook'.split(' '));

function codes(text) {
  const result = new Set();
  for (const match of text.matchAll(/\b0x([\da-f]{1,8})\b|\b((?:80|c0)[\da-f]{6})\b/gi)) {
    result.add('hex-' + Number.parseInt(match[1] || match[2], 16));
  }
  for (const match of text.matchAll(/\b(?:error(?:\s+code)?|code)\s*[:#-]?\s*(\d{1,5}|[a-z][a-z0-9]+(?:_[a-z0-9]+)+)\b/gi)) {
    result.add(match[1].toLowerCase());
  }
  return result;
}

function describe(clause) {
  const text = clause.toLowerCase().replace(/['’]/g, '')
    .replace(/\b(?:wi[\s-]?fi|wireless) (printer|mouse|keyboard|headphones?)\b/g, '$1')
    .replace(/\bblue screen(?: of death)?\b/g, 'bsod')
    .replace(/\b(?:cant|cannot|unable to|fails? to|couldnt|will not|wont|not) (?:connect(?:ing|ed)?|join)\b|\b(?:disconnect(?:s|ed|ing)?|drops?|dropping)\b/g, 'offline')
    .replace(/\bno (internet|network)(?: access)?\b/g, '$1 offline')
    .replace(/\b(?:sluggish|slowness|laggy|lagging|slowly)\b/g, 'slow')
    .replace(/\b(?:freez(?:es|ing)|frozen|hangs|hanging)\b/g, 'freeze')
    .replace(/\bcrash(?:ed|es|ing)\b/g, 'crash')
    .replace(/\b(?:jammed|jams|jamming)\b/g, 'jam')
    .replace(/\bflicker(?:s|ed|ing)\b/g, 'flicker');
  const tokens = searchWords(text);
  const symptoms = new Set(tokens.filter((token) => symptomWords.has(token)));
  const subjects = new Set(tokens.filter((token) => token.length > 1 && !ignored.has(token) && !symptomWords.has(token) && !/^\d+$/.test(token)));
  const faulty = symptoms.size > 0 || /\b(?:no|not|cant|cannot|doesnt|isnt|unable|wont|error|errors|fails?|failed|failing|broken|unavailable|stopped)\b/.test(text);
  const healthy = !faulty && /\b(?:fine|healthy|working|works|online|resolved)\b/.test(text);
  if (symptoms.has('slow') && tokens.some((word) => ['pc', 'laptop', 'desktop', 'notebook'].includes(word)) &&
      !tokens.some((word) => ['wifi', 'print', 'internet', 'network', 'vpn'].includes(word))) subjects.add('pc-performance');
  return { subjects, symptoms, faulty, healthy };
}

function passages(text) {
  return text.split(/[,;.!?\n]|\b(?:and|but|however)\b/i).filter((part) => part.trim()).map(describe);
}

function relevance(query, report) {
  if (query.healthy || report.healthy) return 0;
  const topics = [...query.subjects].filter((word) => report.subjects.has(word));
  const symptoms = [...query.symptoms].filter((word) => report.symptoms.has(word));
  if (query.symptoms.size && report.symptoms.size && !symptoms.length) return 0;
  const distinctiveSymptom = symptoms.some((word) => word === 'bsod' || word === 'overheating');
  const symptomMatch = topics.length && (symptoms.length || (query.faulty && report.faulty));
  const subjectOnly = query.subjects.size === 1 && specificSubjects.has(topics[0]) && !query.faulty && report.faulty;
  // An unfamiliar symptom can still match closely worded reports on both sides.
  const closeWording = topics.length >= 2 && topics.length >= 0.8 * Math.max(query.subjects.size, report.subjects.size);
  if (!distinctiveSymptom && !symptomMatch && !subjectOnly && !closeWording) return 0;
  const overlap = topics.length + symptoms.length * 2;
  return overlap + overlap / (query.subjects.size + report.subjects.size + query.symptoms.size + report.symptoms.size);
}

export function findSimilarCases(problem, candidates) {
  if (typeof problem !== 'string' || !problem.trim()) return [];
  const errorCodes = codes(problem);
  const query = passages(problem);
  const matches = [];
  for (const candidate of candidates || []) {
    if (!candidate?.problem?.trim()) continue;
    let score = 0;
    if (errorCodes.size) {
      const recordedCodes = codes(candidate.problem);
      const sharedCodes = [...errorCodes].filter((code) => recordedCodes.has(code)).length;
      if (!sharedCodes) continue;
      score = 100 * sharedCodes;
    }
    let wording = 0;
    const report = passages(candidate.problem);
    for (const part of query) {
      for (const passage of report) wording = Math.max(wording, relevance(part, passage));
    }
    score += wording;
    if (score) matches.push({ candidate, score, completed: Date.parse(candidate.completed_at) || 0 });
  }
  return matches.sort((a, b) => b.score - a.score || b.completed - a.completed || a.candidate.id.localeCompare(b.candidate.id))
    .slice(0, 3).map(({ candidate }) => candidate);
}
