// ═══════════════════════════════════════════════════════════════════════
// LocalMart AI Shopping Assistant — reasoning engine
//
// This is a rule-based NLU + retrieval engine, not a call to an external
// LLM. It reuses MOCK_VENDORS / MOCK_PRODUCTS / PRICE_MATRIX from
// mockData.js so the chatbot's answers always match what CustomerHome
// renders on screen. See the "AI Model" note at the bottom of this file
// for how to swap in a real LLM later without changing the UI layer.
// ═══════════════════════════════════════════════════════════════════════

import { MOCK_VENDORS, MOCK_PRODUCTS } from '../mockData';
import { compareProductPrices, calculateTrustScore } from './algorithms';

// ── Synonyms so casual phrasing still matches the product catalog ──────
const PRODUCT_ALIASES = {
  tomato: 1, tomatoes: 1,
  onion: 2, onions: 2,
  potato: 3, potatoes: 3, aloo: 3,
  milk: 4, 'toned milk': 4, paal: 4,
  curd: 5, yogurt: 5, yoghurt: 5,
  rice: 6, ponni: 6,
  dal: 7, 'toor dal': 7, lentils: 7,
  oil: 8, 'sunflower oil': 8, 'cooking oil': 8,
  banana: 9, bananas: 9,
  apple: 10, apples: 10,
};

function findProduct(text) {
  const t = text.toLowerCase();
  // longest alias first so "toor dal" wins over "dal"
  const aliases = Object.keys(PRODUCT_ALIASES).sort((a, b) => b.length - a.length);
  for (const alias of aliases) {
    if (t.includes(alias)) return MOCK_PRODUCTS.find(p => p.id === PRODUCT_ALIASES[alias]);
  }
  return null;
}

function extractPriceCeiling(text) {
  const m = text.match(/(?:under|below|less than|within)\s*(?:₹|rs\.?|inr)?\s*(\d+)/i);
  return m ? parseInt(m[1], 10) : null;
}

function wantsNearby(text) {
  return /\bnear(by| me)?\b|\bclose to me\b|\baround me\b/i.test(text);
}

function wantsCheapest(text) {
  return /\bcheap(est)?\b|\blowest price\b|\bbudget\b/i.test(text);
}

function wantsTrusted(text) {
  return /\btrust(ed|worthy|able)?\b|\breliable\b|\bbest rated\b|\btop rated\b/i.test(text);
}

function asksTrustScoreMeaning(text) {
  return /\bwhat.*trust score\b|\bhow.*trust score.*(work|calculat)/i.test(text);
}

function asksShopStatus(text) {
  return /\bis\b.*\bopen\b|\bopen now\b|\bstill open\b|\bclosed\b/i.test(text);
}

function findVendorByName(text) {
  const t = text.toLowerCase();
  return MOCK_VENDORS.find(v => t.includes(v.name.toLowerCase().split(' ')[0].toLowerCase()));
}

// Composite "best value" score — lower is better.
// Price dominates, distance and trust break ties. Weights are intentionally
// simple/explainable for a viva-voce walkthrough, not ML-tuned.
function valueScore(row) {
  const trustPenalty = (100 - calculateTrustScore(row.vendor)) * 0.4;
  const distancePenalty = row.vendor.distanceKm * 6;
  const closedPenalty = row.vendor.status !== 'open' ? 500 : 0;
  return row.price + distancePenalty + trustPenalty + closedPenalty;
}

function rankByValue(rows) {
  return [...rows].sort((a, b) => valueScore(a) - valueScore(b));
}

function formatRow(row) {
  return {
    vendorId: row.vendor.id,
    name: row.vendor.name,
    price: row.price,
    distanceKm: row.vendor.distanceKm,
    trustScore: calculateTrustScore(row.vendor),
    status: row.vendor.status,
  };
}

// ── Suggest an alternative when a product isn't recognized ─────────────
function suggestAlternatives(text) {
  const t = text.toLowerCase();
  const catKeywords = {
    Vegetables: ['vegetable', 'veggie', 'sabzi'],
    Dairy: ['dairy', 'milk', 'paneer'],
    Provision: ['grocery', 'provision', 'kirana'],
    Fruits: ['fruit'],
  };
  for (const [cat, kws] of Object.entries(catKeywords)) {
    if (kws.some(k => t.includes(k))) {
      return MOCK_PRODUCTS.filter(p => p.category === cat).slice(0, 4);
    }
  }
  return MOCK_PRODUCTS.slice(0, 4);
}

// ── FAQ fallback ─────────────────────────────────────────────────────
const FAQS = [
  { q: /radius/i, a: 'The radius slider on the home page limits results to vendors within that many km of you. Drag it, then hit Search.' },
  { q: /trust score/i, a: 'Trust Score (0–100) reflects vendor rating, product availability, shop status, and data consistency. Higher is more reliable.' },
  { q: /favou?rite|wishlist/i, a: 'Tap the ♡ icon on any vendor card to save it — it shows up under your favourites.' },
  { q: /deliver/i, a: "Delivery availability is set per vendor — check the shop's tags on its detail page." },
  { q: /iot|device|sensor/i, a: 'Vendors with the IoT badge have a connected device reporting live status (e.g. open/closed, last-seen). It\'s currently simulated in this build; ESP32 hardware integration is planned.' },
];

function faqAnswer(text) {
  const hit = FAQS.find(f => f.q.test(text));
  return hit ? hit.a : null;
}

// ═══════════════════════════════════════════════════════════════════════
// Main entry point — takes user text, returns a structured reply the
// ChatbotWidget can render (text + optional vendor comparison cards).
// ═══════════════════════════════════════════════════════════════════════
export function answerQuery(rawText) {
  const text = rawText.trim();
  if (!text) return { text: "I didn't catch that — try asking about a product, a vendor, or your trust score question!" };

  if (/^(hi|hello|hey|namaste)\b/i.test(text)) {
    return { text: "Hi! I'm your LocalMart shopping assistant 🛍️ Ask me things like \"onions under ₹35 near me\" or \"which shop do you trust for milk?\"" };
  }

  if (asksTrustScoreMeaning(text)) {
    return { text: 'Trust Score is a weighted score (0–100) combining vendor rating, product availability, shop open/closed status, and how consistent their data has been over time. Vendors above 90 are flagged "Highly Trusted".' };
  }

  if (asksShopStatus(text)) {
    const vendor = findVendorByName(text);
    if (vendor) {
      return { text: `${vendor.name} is currently **${vendor.status.toUpperCase()}**${vendor.status === 'open' ? ` (hours: ${vendor.openHours})` : ''}.` };
    }
  }

  const product = findProduct(text);

  if (!product) {
    const faq = faqAnswer(text);
    if (faq) return { text: faq };

    const alts = suggestAlternatives(text);
    return {
      text: "I couldn't find that exact item in the catalog yet, but here are things I can help you compare:",
      products: alts,
    };
  }

  let rows = compareProductPrices(product.id);
  if (rows.length === 0) {
    return { text: `No vendor currently lists a price for ${product.name}. Try another item?` };
  }

  const ceiling = extractPriceCeiling(text);
  if (ceiling != null) rows = rows.filter(r => r.price <= ceiling);

  if (wantsNearby(text)) rows = rows.filter(r => r.vendor.distanceKm <= 3);
  if (rows.length === 0) {
    return { text: `No open vendors match that price${ceiling ? ` (under ₹${ceiling})` : ''} for ${product.name} right now. Try widening your radius or budget.` };
  }

  let ranked;
  if (wantsTrusted(text)) {
    ranked = [...rows].sort((a, b) => calculateTrustScore(b.vendor) - calculateTrustScore(a.vendor));
  } else if (wantsCheapest(text)) {
    ranked = [...rows].sort((a, b) => a.price - b.price);
  } else {
    ranked = rankByValue(rows); // default: balanced price/distance/trust
  }

  const top = ranked.slice(0, 3).map(formatRow);
  const best = ranked[0];

  const reasonBits = [];
  if (wantsCheapest(text)) reasonBits.push('the lowest price');
  else if (wantsTrusted(text)) reasonBits.push(`a ${calculateTrustScore(best.vendor)} trust score`);
  else reasonBits.push(`the best balance of price (₹${best.price}), distance (${best.vendor.distanceKm}km) and trust (${calculateTrustScore(best.vendor)})`);

  return {
    text: `Found ${ranked.length} vendor${ranked.length > 1 ? 's' : ''} for ${product.name}${ceiling ? ` under ₹${ceiling}` : ''}. Recommended: **${best.vendor.name}** — ${reasonBits[0]}.`,
    productName: product.name,
    vendors: top,
    recommendedId: best.vendor.id,
  };
}

// ═══════════════════════════════════════════════════════════════════════
// AI MODEL NOTE (see chat write-up for full explanation):
// This engine is deliberately rule-based (regex intent parsing + a
// deterministic value-score ranker) so it works instantly with zero API
// cost/key and zero backend changes, on top of the current mock-data
// stage of the project. When the backend is wired up (Part: "Fix the
// foundation"), the natural upgrade is to keep this file's *retrieval*
// logic (compareProductPrices, rankByValue) but replace the *NLU* parsing
// with a call to an LLM (e.g. Anthropic API from the Spring Boot backend,
// never exposing an API key in the frontend) that extracts
// { product, priceCeiling, wantsNearby, wantsCheapest, wantsTrusted }
// as structured JSON, then hands that back into this same ranking code.
// That keeps the trustworthy, auditable ranking logic in your own code
// (important for a viva/demo) while letting the LLM handle free-form
// phrasing the regexes above would miss.
// ═══════════════════════════════════════════════════════════════════════
