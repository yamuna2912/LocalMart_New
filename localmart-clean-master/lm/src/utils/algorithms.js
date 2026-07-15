// ═══════════════════════════════════════════════════════════════════════
// LocalMart core algorithms
//
// These were previously described in the project brief but not actually
// implemented — vendor "distanceKm" and "trustScore" were hardcoded mock
// fields. This file makes them real, computed values, on the data we
// currently have (frontend mock data). Each function below is written to
// drop in unchanged when the backend is wired up later — same signatures,
// just fed real DB rows instead of mock arrays.
// ═══════════════════════════════════════════════════════════════════════

import { PRICE_MATRIX, MOCK_VENDORS } from '../mockData';

// ── 1. Haversine Distance Algorithm ─────────────────────────────────────
// Purpose: great-circle distance between customer and vendor from lat/lng.
// Time: O(1)  Space: O(1)
const toRad = (deg) => (deg * Math.PI) / 180;

export function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Attaches a live, computed distanceKm (from userLoc) to every vendor.
// Time: O(V) — one Haversine call per vendor.  Space: O(V) new array.
export function withLiveDistance(vendors, userLoc) {
  return vendors.map(v => ({
    ...v,
    distanceKm: Math.round(haversineDistanceKm(userLoc.lat, userLoc.lng, v.lat, v.lng) * 10) / 10,
  }));
}

// ── 2. Radius-Based Vendor Filtering Algorithm ──────────────────────────
// Purpose: keep only vendors within the selected search radius.
// Time: O(V)  Space: O(V)
// Precondition: vendors already carry a computed distanceKm (see above) —
// filtering itself doesn't recompute distance, it's a separate pass by design
// so the same distance values used for filtering are what gets displayed.
export function filterByRadius(vendors, radiusKm) {
  return vendors.filter(v => v.distanceKm <= radiusKm);
}

// ── 3. Price Comparison Algorithm (Linear Scan) ─────────────────────────
// Purpose: for a given product, gather every vendor's listed price.
// Time: O(V) — scans the vendor→price map once, no nested loop.
// Space: O(k) where k = vendors that stock the product.
export function compareProductPrices(productId) {
  const rows = [];
  for (const [vendorId, prices] of Object.entries(PRICE_MATRIX)) {
    if (prices[productId] == null) continue;
    const vendor = MOCK_VENDORS.find(v => v.id === Number(vendorId));
    if (!vendor) continue;
    rows.push({ vendor, price: prices[productId] });
  }
  return rows;
}

// ── 4. Vendor Ranking / Sorting Algorithm ───────────────────────────────
// Purpose: order vendors by distance, price, or trust.
// Implementation: native Array.prototype.sort — V8/Node run TimSort
// (hybrid merge-sort + insertion-sort) for arrays above ~10 elements,
// insertion sort below that. Stable, so equal-key vendors keep their
// relative order run to run.
// Time: O(n log n) average/worst case.  Space: O(n) (TimSort is not in-place).
export function rankVendors(vendors, by = 'distance') {
  const cmp = {
    distance: (a, b) => a.distanceKm - b.distanceKm,
    price: (a, b) => (a.price ?? 0) - (b.price ?? 0),
    trust: (a, b) => calculateTrustScore(b) - calculateTrustScore(a),
    rating: (a, b) => b.rating - a.rating,
  }[by];
  return [...vendors].sort(cmp);
}

// ── 5. Trust Score Calculation Algorithm (Weighted Score) ──────────────
// Purpose: a single 0–100 reliability signal for a vendor.
// Factors and weights (must sum to 1.0):
//   • Rating          35% — customer star rating, normalized to 0–100
//   • Availability     25% — % of the product catalog this vendor stocks
//                             (proxy for "product availability" until
//                             real per-item stock flags exist)
//   • Shop status      20% — open now vs. closed
//   • Data consistency 20% — review volume, as a proxy for how much
//                             verified activity backs this vendor's data
// Time: O(P) where P = total catalog size (bounded by ~10s of products
// even at scale, since it's per-vendor not per-comparison). Space: O(1).
const TRUST_WEIGHTS = { rating: 0.35, availability: 0.25, status: 0.20, consistency: 0.20 };

export function calculateTrustScore(vendor) {
  const ratingScore = (vendor.rating / 5) * 100;

  const stocked = Object.values(PRICE_MATRIX[vendor.id] || {}).length;
  const totalCatalog = new Set(Object.values(PRICE_MATRIX).flatMap(p => Object.keys(p))).size || 1;
  const availabilityScore = Math.min((stocked / totalCatalog) * 100, 100);

  const statusScore = vendor.status === 'open' ? 100 : 40;

  const consistencyScore = Math.min((vendor.reviewCount / 150) * 100, 100);

  const raw =
    ratingScore * TRUST_WEIGHTS.rating +
    availabilityScore * TRUST_WEIGHTS.availability +
    statusScore * TRUST_WEIGHTS.status +
    consistencyScore * TRUST_WEIGHTS.consistency;

  return Math.round(raw);
}

// ── 6. Autocomplete / Search Suggestion Algorithm (new — Part 3) ───────
// Purpose: suggest matching products/vendors as the user types, so search
// doesn't require an exact substring match.
// Implementation: prefix match ranked above substring match ranked above
// no match, then alphabetical — cheap enough to run on every keystroke.
// Time: O(n · m) where n = number of items, m = average name length
// (effectively O(n) for short queries). Space: O(k) for k results.
export function autocomplete(query, items, { key = 'name', limit = 6 } = {}) {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const scored = items
    .map(item => {
      const name = String(item[key]).toLowerCase();
      let score = -1;
      if (name.startsWith(q)) score = 2;
      else if (name.includes(q)) score = 1;
      return { item, score };
    })
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score || String(a.item[key]).localeCompare(b.item[key]));

  return scored.slice(0, limit).map(s => s.item);
}
