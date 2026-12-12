# hari.is-a.dev

Personal portfolio and engineering lab of **Harisankar**, Senior Cloud Architect:
AI solution architecture and cloud platforms on Google Cloud.

**Live:** https://hari.is-a.dev

![Hosted on](https://img.shields.io/badge/Hosted-GitHub%20Pages-black)
![License](https://img.shields.io/badge/license-GPLv3-green)

> Learn. Build. Automate. Share.

---

## What's on the site

| Section | What it shows |
|---|---|
| Hero | Role, focus, what's currently being built |
| Mission & stats | 15+ years, 30 engineers led, Silver → Platinum support tier, CORE's 26 of 124 result |
| Certifications & awards | Google Cloud, AWS and HashiCorp certifications; five awards |
| Career Journey | Timeline from Real Image (2011) to Cognizant, rendered from `data/experience.json` |
| Featured Projects | Case studies with a TL;DR, approach, architecture, trade-offs and outcomes |
| AI Lab | Personal builds and experiments: ApplyPilot (ATS-aware resume tooling), JobScout (an OpenBot agent that shortlists matching LinkedIn jobs daily), Local AI Lab, open-model evaluations |
| Dory | A small chatbot fish that answers questions about Hari from the portfolio's own facts |

---

## How it's built

- **No framework, no bundler, no build step.** Plain HTML, CSS and ES modules.
- **Content is data.** `data/experience.json`, `data/projects.json` and
  `data/dory-knowledge.json` drive the page; editing a role or a case study is a
  JSON change.
- **DOM built with `createElement`/`textContent`**, never string-interpolated HTML.
- **Accessible by default:** keyboard navigation, focus styles, reduced-motion support.

```
index.html
css/        styles.css (base), timeline.css, projects.css, dory.css,
            personal/site.css (site-specific overrides and polish)
js/         main.js (entry), ui.js, dom.js, experience.js, projects.js,
            dory.js (chatbot), tracker.js (visit counter)
data/       experience.json, projects.json, dory-knowledge.json
assets/     resume.pdf, og-card.png, Images/, logos/, fonts/
tracker/    Cloudflare Worker: visit stats, guestbook notes, Dory's /chat proxy
```

---

## Dory

Dory answers from `data/dory-knowledge.json` only:

```
question ──► keyword retrieval (TF-IDF) in the browser
                 │  top passages (or a default summary set if nothing matches)
                 ▼
         Cloudflare Worker /chat ──► Groq (GPT-OSS 120B)
                 │  worker holds the API key, prompt, model and rate limit
                 ▼
answer ◄── or, if anything fails, the matching passages shown as-is
```

- The browser sends only the question and passage ids; the worker looks the ids
  up in the published knowledge file, so the endpoint can't be used as a
  general-purpose chatbot.
- No API key ever ships to the browser.
- To change what Dory knows, edit `data/dory-knowledge.json`.

Worker setup, secrets and local development: see [tracker/README.md](tracker/README.md).

---

## Privacy

The tracker counts visits at city level with a first-party cookie for repeat
visits. It stores no names, emails or raw IP addresses (only a truncated hash).
Guestbook notes left through Dory are visible only to the site owner.

---

## Deploy

Every push to `main` publishes the site to GitHub Pages
(`.github/workflows/deploy.yml`). The `tracker/` folder is excluded from the
published site and deployed separately with `npm run deploy`.

---

## Connect

- Portfolio: https://hari.is-a.dev
- LinkedIn: https://linkedin.com/in/pnhari
- GitHub: https://github.com/meeturglider
