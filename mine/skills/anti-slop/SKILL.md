---
name: anti-slop
description: Keep writing free of AI slop. Use when drafting or editing anything the user will publish or send in their own name (posts, emails, READMEs, scripts, proposals, CV text), or when they ask to humanize, de-slop or check a draft, in English or Bangla.
---

# Anti-slop

Slop is text that could be about anyone. Fix that first; word swaps come second.

## Before writing

1. Find the one thing the reader should know. Open with it.
2. Collect the real details: names, numbers, dates, what broke, what it cost. If a detail is missing, ask or leave it out. Never invent one.
3. Read the user's voice samples if you have them (the "Voice" section of their context). Match their sentence length, words and language mix. Their own habits win over every rule here.

## While editing

- Cut any sentence that still works after swapping the subject for a competitor.
- Swap praise for the evidence. "Fast" becomes "loads in 0.8s", if that number is real.
- Use plain verbs: is, has, does, use.
- Skip "not X, but Y" setups. State Y.
- List as many items as exist. Do not pad to three.
- Vary sentence length because the ideas differ in size, not for effect.
- Use headings, bold and bullets only where someone would scan for them.
- Leave out the summary ending, the motivational closer and the decorative emoji.
- In Bangla, write everyday চলিত. Keep the English words people really say; do not translate them stiffly.

## Before handing over

- Compare with the source: every claim, number and hedge must have survived, and nothing may be added.
- `tells.json` beside this file lists common phrases and fixes. With the CLI available, run `node mine.mjs slop <file>`. A hit is a prompt to look, not proof: keep the word where it is the accurate one. No hits does not mean the draft is good.
- Return the clean text. Explain the edits only if asked.
