# Changelog

Notable changes to hari.is-a.dev, newest first.

## 2026-12-12 — Resume alignment, security and polish

- **Dory's API key moved off the page.** Groq calls now go through the tracker
  worker's `/chat` proxy, which holds the key, prompt, model and a per-IP rate
  limit. The deploy no longer writes a key into `js/dory.js`.
- **Dory answers paraphrased questions** ("biggest achievement") by falling back
  to a default summary context when keyword retrieval finds nothing.
- **Content aligned with the current resume:** single Cognizant role (AI
  solution architecture since April 2025), Google Operations Center results
  (30 engineers, Silver → Platinum), CORE's production results, PoC statuses,
  five awards, certification status.
- **Visual polish of the dark theme:** impact stats, worked-with strip,
  issuer-marked certifications, TL;DR on each case study, fixed blank timeline
  logos and the squeezed Dory intro bubble.
- **Discoverability:** page title with name, 1200×630 social preview card,
  resume downloads as `Harisankar-Senior-Cloud-Architect.pdf`, lowercase
  `hari.is-a.dev` linked throughout.
- **Privacy:** footer note on visit stats; phone number and PIN code removed
  from the page and from Dory.
- AI Lab: JobScout (OpenBot agent) and Open Model Evaluations added.

## 2026-11-10 — New case studies

- AI Technical Interviewer (Gemini Live, on-device proctoring).
- Cloud Assist as a Service (CaaS), agentic Google Cloud support; moved from
  PoC to Building after development approval.

## 2026-09-15 — Dory manners

- Thank-you and goodbye intents with canned replies; chat fades out after a
  goodbye or a sent note.

## 2026-08-28 / 29 — Tracker, guestbook and mobile

- Visit tracker and guestbook notes on a Cloudflare Worker, with a private
  admin dashboard.
- Dory's intro speech bubble, bigger fishbowl launcher.
- Pixel-font logo; mobile polish (small-phone type, 44px touch targets,
  iOS safe areas, landscape fixes).

## 2026-08-25 — Custom domain

- hari.is-a.dev becomes the primary domain.

## 2026-08-23 — Dory arrives

- Retrieval chatbot over the portfolio's own facts, with Groq-hosted LLM
  answers and a fallback that shows the matching passages.
- Elevate 360 case study; hero profile tile layout.

## 2026-08-22 — Portfolio v2 layout

- Projects section, responsive images, reworked layout.

## 2026-07 — Experience timeline

- JSON-driven career timeline, premium dark landing page.

## 2026-05-17 — Initial commit
