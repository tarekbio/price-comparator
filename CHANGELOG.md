# Changelog

## 0.1.0 (2026-12-13)

- Matcher, decision table, run verdict and robots.txt reader extracted from the private mobile.bd catalogue engine, with their git history (shop names replaced by Shop A to Shop K).
- Shop adapters as JSON (CSS selectors, or schema.org JSON-LD product pages).
- Four local demo shops with the cases real shops produce: Bangla digits, instalment lines next to the price, crossed-out old prices, stock-out badges, "call for price", a 4G tile next to the 5G phone, a fake "copy" phone on a marketplace, a captcha page, a path robots.txt forbids, and hidden text aimed at AI agents.
- Crawler, SQLite store (node:sqlite), JSON API and a React front-end in English and Bangla.
- Evals on the saved pages with hand-written labels and a CI gate.
