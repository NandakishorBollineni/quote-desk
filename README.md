# Quote Desk

A claim checker that will not show support it cannot quote.

Live: https://quote-desk-j0v6.onrender.com

Write a claim. The server searches open-access literature (Europe PMC), pulls the
abstracts, splits them into sentences, and finds the sentence that carries the most
of the claim's terms. You get that sentence, its source, and a verdict:

- **Supported** - the quote carries at least 70% of the claim's terms and every
  number in the claim appears in the quote.
- **Partly matched** - the closest quote carries 45-70% of the terms, or it is
  missing a number from the claim.
- **Held back** - nothing carries the claim. The closest sentence is shown for
  reference, clearly labelled, and no support is claimed.

No model writes the verdict. It is term coverage plus a number check, so the tool
cannot invent a citation or a number that is not in the source.

## Run it

```bash
node server.js
# open http://localhost:3000
```

No dependencies, no API key, no build step. Node 18+ (it uses the built-in fetch).

## API

```
GET /api/check?claim=<url-encoded claim>
```

Returns the verdict, the quote, the source (journal, year, PMID, DOI, link), the
terms the quote carries and the ones it does not, the closest runners-up, and how
many abstracts and sentences were read.

## What it does not do

- It does not read full texts, only abstracts.
- It matches terms, so it can be fooled by a sentence that uses the same words to
  say something different. That is why anything below the threshold is held back
  and shown only as "closest sentence, for reference".
- Numbers are checked as strings. "90 percent" in a claim will not be satisfied by
  "90%" in a sentence.
- It is a reading aid, not a verdict on the science.

## Deploy

Any Node host works: a Render web service, Railway, Fly, or a small VPS.

- Start command: `node server.js`
- It reads `process.env.PORT`, so hosts that assign a port work unchanged.
