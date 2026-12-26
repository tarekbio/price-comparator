# Changelog

## Unreleased

- An unread page changes nothing. When a list page or a product page was blocked, failed or came back empty, a run used to delete the offers it had from that page and for product pages it still said `ok`. Now offers are removed only for shops that were read completely, every unread page leaves a flag and the rest keep their price and date.
- One shop that is down no longer stops the run and a crash leaves the run marked as an error instead of unfinished.
- Prices have a currency. A `$499` offer was read as ৳499. Adapters state theirs with `"currency": "BDT"`.
- `robots.txt` that answers with a server error or a refusal means the shop is skipped. It used to count as "everything allowed".
- Structured data that is `null`, or a product with a `null` offer, no longer crashes the reader.
- The eval gate fails closed: nothing to measure, an unknown threshold or a listing without a label is a failure. False writes are gated at zero.
- Matcher: a phone released more than 30 days ago is not listed as upcoming because of an old shop label.

## 0.1.0 (2026-12-13)

- Matcher, decision table, run verdict and robots.txt reader extracted from the private mobile.bd catalogue engine, with their git history (shop names replaced by Shop A to Shop K).
- Shop adapters as JSON (CSS selectors, or schema.org JSON-LD product pages).
- Four local demo shops with the cases real shops produce: Bangla digits, instalment lines next to the price, crossed-out old prices, stock-out badges, "call for price", a 4G tile next to the 5G phone, a fake "copy" phone on a marketplace, a captcha page, a path robots.txt forbids, and hidden text aimed at AI agents.
- Crawler, SQLite store (node:sqlite), JSON API and a React front-end in English and Bangla.
- Evals on the saved pages with hand-written labels and a CI gate.
