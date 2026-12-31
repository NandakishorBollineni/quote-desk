'use strict';

// Quote Desk - check a claim against open-access literature, and only ever
// show support you can quote. No LLM, no API key: the verdict is deterministic.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = __dirname;
const EPMC = 'https://www.ebi.ac.uk/europepmc/webservices/rest/search';

const STOP = new Set((
  'a an the and or of in on for to with by from at as is are was were be been being that this these those it its ' +
  'their our your we they he she i not no do does did than then so such which who whom what when where how why ' +
  'can could may might will would should have has had also more most less least about into over under between ' +
  'within without there here these those among during after before both each other some any all'
).split(/\s+/));

function keyTerms(text) {
  const words = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9%.\-\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const terms = new Set();
  for (const w of words) {
    const t = w.replace(/^[.\-]+|[.\-]+$/g, '');
    if (!t || STOP.has(t)) continue;
    if (/^\d+(\.\d+)?%?$/.test(t)) { terms.add(t); continue; }
    if (t.length >= 4) terms.add(t.replace(/s$/, ''));
  }
  return [...terms];
}

function sentencesOf(text) {
  return String(text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9(“"])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40);
}

function numbersIn(text) {
  return (String(text).match(/\d+(?:\.\d+)?%?/g) || []).map((n) => n.replace(/[.,]$/, ''));
}

function scoreSentence(sentence, terms) {
  const hay = sentence.toLowerCase();
  const matched = terms.filter((t) => hay.includes(t));
  return { matched, coverage: terms.length ? matched.length / terms.length : 0 };
}

function judge(claim, abstracts) {
  const terms = keyTerms(claim);
  const claimNumbers = numbersIn(claim);
  const readable = abstracts.filter((a) => a.abstractText);
  const checked = [];

  for (const a of abstracts) {
    const text = a.abstractText || '';
    if (!text) continue;
    for (const s of sentencesOf(text)) {
      const { matched, coverage } = scoreSentence(s, terms);
      if (!matched.length) continue;
      const missingNumbers = claimNumbers.filter((n) => !s.includes(n));
      checked.push({
        sentence: s,
        coverage,
        matched,
        missing: terms.filter((t) => !matched.includes(t)),
        missingNumbers,
        source: {
          title: a.title,
          journal: (a.journalInfo && a.journalInfo.journal && a.journalInfo.journal.title) || a.bookOrReportDetails?.publisher || '',
          year: a.pubYear || '',
          authors: a.authorString || '',
          pmid: a.pmid || '',
          doi: a.doi || '',
          url: a.pmid ? `https://europepmc.org/article/MED/${a.pmid}` : (a.doi ? `https://doi.org/${a.doi}` : 'https://europepmc.org/')
        }
      });
    }
  }

  checked.sort((x, y) => (y.coverage - x.coverage) || (x.missingNumbers.length - y.missingNumbers.length));
  const best = checked[0] || null;

  let verdict = 'withheld';
  let reason = '';
  if (!terms.length) {
    reason = 'The claim has no checkable terms in it. Write it as a statement with nouns, not a question.';
  } else if (!best) {
    reason = `None of the ${readable.length} abstracts checked contained any of the claim's terms. Nothing to quote, so nothing is shown as support.`;
  } else if (best.coverage >= 0.7 && best.missingNumbers.length === 0) {
    verdict = 'supported';
    reason = `The quote carries ${Math.round(best.coverage * 100)}% of the claim's terms and every number in the claim.`;
  } else if (best.coverage >= 0.45) {
    verdict = 'partial';
    reason = best.missingNumbers.length
      ? `The closest quote is missing ${best.missingNumbers.length} number(s) from the claim, so it cannot be shown as support for them.`
      : `The closest quote carries ${Math.round(best.coverage * 100)}% of the claim's terms. Read it before you rely on it.`;
  } else {
    reason = `The closest quote carries only ${Math.round(best.coverage * 100)}% of the claim's terms. Held back.`;
  }

  return {
    claim,
    terms,
    verdict,
    reason,
    best,
    checkedCount: checked.length,
    abstractsChecked: readable.length,
    runnersUp: checked.slice(1, 4)
  };
}

async function searchEuropePmc(claim, limit = 12) {
  const terms = keyTerms(claim);
  if (!terms.length) return [];
  // Numbers and percentages stay in the check but stay out of the search:
  // a wrong figure should not decide which papers come back.
  const words = terms.filter((t) => !/^\d+(\.\d+)?%?$/.test(t));
  const queryTerms = (words.length ? words : terms).slice(0, 10);
  const query = queryTerms.map((t) => `"${t}"`).join(' AND ');
  const url = `${EPMC}?query=${encodeURIComponent(query)}&format=json&pageSize=${limit}&resultType=core`;
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Europe PMC returned ${res.status}`);
  const data = await res.json();
  return (data.resultList && data.resultList.result) || [];
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/api/check') {
    const claim = (url.searchParams.get('claim') || '').trim();
    if (!claim) {
      res.writeHead(400, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Give it a claim to check.' }));
    }
    try {
      const started = Date.now();
      const abstracts = await searchEuropePmc(claim);
      const result = judge(claim, abstracts);
      result.tookMs = Date.now() - started;
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(502, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: String(err.message || err) }));
    }
  }

  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  const full = path.join(PUBLIC_DIR, path.normalize(file).replace(/^([/\\])+/, ''));
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('no'); }
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream' });
    res.end(buf);
  });
});

server.listen(PORT, () => console.log(`Quote Desk on http://localhost:${PORT}`));
