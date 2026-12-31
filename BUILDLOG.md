# Build log - Quote Desk

Written so the walkthrough video can be honest about how this was made and where it
went wrong. Nothing here is a script; it is the actual sequence.

## The brief I built to

Growth Factory's own words: "In 48 hours, ship a small but working full-stack tool.
Pick anything useful... It should run, not just compile." Built with an AI coding
agent driving most of the work, then a five minute walkthrough showing the thing
working, the prompts, where it went wrong, and how it was corrected.

## What I chose and why

Their example list: a dashboard that pulls from a public API, an internal tool that
summarizes a feed, a small agent that automates a task you actually do.

I picked the third one, on a public API I already trust: a claim checker over Europe
PMC. It is the smallest version of the thing my other builds are about - an answer
that carries its own receipt, or does not ship. The constraint that made it small:
no LLM in the verdict. If a model writes the answer, the tool can be wrong in a way
the user cannot see. Term coverage and a number check cannot be.

## The build, in order

1. **Server first, no framework.** `node:http` and the built-in `fetch`, so there is
   nothing to install and nothing to break on someone else's machine. One endpoint,
   `/api/check`, plus static files.
2. **Search.** Europe PMC `search` API, `resultType=core` to get abstracts, 12 results.
3. **Split and score.** Abstracts into sentences (minimum 40 characters), each scored
   by how many of the claim's key terms it contains. Stopwords dropped, plurals
   normalised, numbers kept as their own terms.
4. **Judge.** Three verdicts with the thresholds in the README. Numbers in the claim
   must appear in the quote before anything is called supported.
5. **Front end.** One HTML file, no framework: input, verdict chip, the quote, the
   source link, the terms carried and the terms missing, runners-up behind a
   disclosure, and a footer counting abstracts and sentences read.

## Where it went wrong, and what changed

- **The first search sort was wrong.** I sorted by citation count to favour
  established papers. For the vitamin D claim that returned the PRISMA statement and
  the Lancet dementia commission - highly cited, nothing to do with the claim - and
  the tool then held back a claim that the literature does support. Removing the sort
  and letting Europe PMC rank by relevance fixed it.
- **Numbers were poisoning the search.** A claim ending "by 90 percent" put "90" into
  the query, which pulled papers about 90 of something. Numbers now stay in the check
  and stay out of the query: a wrong figure should not decide which papers come back.
- **The counts disagreed with themselves.** The held-back message said "12 abstracts
  checked" while the footer said 3, because only 3 of the 12 records carried an
  abstract. Both now count abstracts actually read.
- **The first thresholds were too strict and then too loose.** At 0.75 a true claim
  came back partial because one long sentence rarely carries every term; at 0.5 it
  passed sentences that only shared the verbs. It sits at 0.7 with numbers required.
- **A withheld result still showed a quote.** That reads as support even when the
  label says otherwise. A held-back result now shows no quote at all, and puts the
  closest sentence inside a disclosure labelled "for reference only".

## What I would do with another week

- Read full texts where they are open access, not only abstracts.
- Sentence windows of two or three, so a claim split across sentences is not lost.
- Save the checks, so a person can keep a list of claims they rely on and re-run them.
- A number check that understands "90 percent" and "90%".
