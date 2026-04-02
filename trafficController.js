/**
 * controllers/trafficController.js — Traffic Simulation Logic
 *
 * Simulates realistic traffic conditions using:
 *  - Time-of-day rules (rush hours = heavier traffic)
 *  - Coordinate-based area mapping
 *  - Randomized incident injection
 *  - Deterministic seed from lat/lng so same location returns consistent results per session
 */

// ── Traffic Scenario Definitions ──────────────────────────────────────────────
const SCENARIOS = [
  {
    id: 'clear',
    status: 'Clear',
    severity: 0,
    color: '#34d399',
    icon: '✅',
    reasons: ['Roads are clear', 'Light traffic flow', 'No incidents reported'],
    clearTimeRange: [0, 0],
    delayMins: 0,
  },
  {
    id: 'moderate',
    status: 'Moderate',
    severity: 1,
    color: '#fbbf24',
    icon: '🟡',
    reasons: [
      'School zone ahead',
      'Market day — increased activity',
      'Slow-moving vehicles on route',
      'Minor fender-bender cleared to shoulder',
    ],
    clearTimeRange: [5, 15],
    delayMins: 8,
  },
  {
    id: 'heavy',
    status: 'Heavy',
    severity: 2,
    color: '#f97316',
    icon: '🔶',
    reasons: [
      'Accident on Main Street',
      'Construction work blocking left lane',
      'Rush-hour congestion',
      'Large event nearby causing overflow traffic',
      'Water main break — road partially closed',
    ],
    clearTimeRange: [20, 40],
    delayMins: 25,
  },
  {
    id: 'severe',
    status: 'Severe',
    severity: 3,
    color: '#ef4444',
    icon: '🔴',
    reasons: [
      'Major accident — multiple vehicles',
      'Road fully blocked due to flooding',
      'Police checkpoint causing backup',
      'Bridge closure — all traffic diverted',
      'Gas leak — road sealed off',
    ],
    clearTimeRange: [40, 90],
    delayMins: 55,
  },
];

// ── Alternative Route Templates ────────────────────────────────────────────────
const ROUTE_TEMPLATES = {
  clear: [
    { label: 'Route 1 — Current Route', tag: 'Fastest Route', tagColor: '#34d399', time: 18, dist: 9.2,  trafficLabel: 'Clear Traffic',    trafficColor: '#34d399' },
    { label: 'Route 2 — Scenic Bypass',  tag: 'Eco Route',     tagColor: '#38bdf8', time: 22, dist: 11.4, trafficLabel: 'Clear Traffic',    trafficColor: '#34d399' },
  ],
  moderate: [
    { label: 'Route 1 — Express Way',    tag: 'Fastest Route', tagColor: '#34d399', time: 28, dist: 10.5, trafficLabel: 'Light Traffic',    trafficColor: '#fbbf24' },
    { label: 'Route 2 — Inner Ring Rd',  tag: 'Cool',          tagColor: '#38bdf8', time: 34, dist: 12.8, trafficLabel: 'Moderate Traffic', trafficColor: '#fbbf24' },
  ],
  heavy: [
    { label: 'Route 1 — NH Bypass',      tag: 'Fastest Route', tagColor: '#34d399', time: 35, dist: 12.5, trafficLabel: 'Clear Traffic',    trafficColor: '#34d399' },
    { label: 'Route 2 — Service Road',   tag: 'Cool',          tagColor: '#38bdf8', time: 42, dist: 14.1, trafficLabel: 'Moderate Traffic', trafficColor: '#fbbf24' },
    { label: 'Route 3 — City Outskirts', tag: 'Avoid Toll',    tagColor: '#a78bfa', time: 50, dist: 17.6, trafficLabel: 'Moderate Traffic', trafficColor: '#fbbf24' },
  ],
  severe: [
    { label: 'Route 1 — Major Bypass',   tag: 'Recommended',   tagColor: '#f97316', time: 55, dist: 18.2, trafficLabel: 'Light Traffic',    trafficColor: '#fbbf24' },
    { label: 'Route 2 — Outer Ringroad', tag: 'Longest',       tagColor: '#ef4444', time: 68, dist: 23.4, trafficLabel: 'Clear Traffic',    trafficColor: '#34d399' },
  ],
};

// ── Helper: Seeded pseudo-random number (deterministic per location) ───────────
function seededRandom(seed) {
  const x = Math.sin(seed + 1) * 10000;
  return x - Math.floor(x);
}

// ── Helper: Determine rush-hour weight ────────────────────────────────────────
function getRushHourWeight() {
  const hour = new Date().getHours();
  if ((hour >= 8 && hour <= 10) || (hour >= 17 && hour <= 20)) return 2; // rush hour
  if (hour >= 11 && hour <= 16) return 1;  // mid-day moderate
  if (hour >= 0  && hour <= 5)  return 0;  // night — clear
  return 1;
}

// ── Helper: Pick random item from array ───────────────────────────────────────
function pick(arr, seed) {
  const idx = Math.floor(seededRandom(seed) * arr.length);
  return arr[idx];
}

// ── Core: Determine traffic scenario ──────────────────────────────────────────
function determineScenario(lat, lng) {
  const seed       = parseFloat(lat) * 1000 + parseFloat(lng) * 100;
  const randVal    = seededRandom(seed + Date.now() % 1000); // changes over time
  const rushWeight = getRushHourWeight();

  // Probability thresholds based on rush-hour weight
  let thresholds;
  if (rushWeight === 2)      thresholds = [0.10, 0.30, 0.65, 1.00]; // rush hour: more heavy/severe
  else if (rushWeight === 1) thresholds = [0.25, 0.50, 0.80, 1.00]; // normal
  else                       thresholds = [0.60, 0.85, 0.96, 1.00]; // night: mostly clear

  let scenarioIdx = 0;
  for (let i = 0; i < thresholds.length; i++) {
    if (randVal <= thresholds[i]) { scenarioIdx = i; break; }
  }

  return SCENARIOS[scenarioIdx];
}

// ── Core: Build response payload ──────────────────────────────────────────────
function buildTrafficResponse(lat, lng, destination) {
  const scenario  = determineScenario(lat, lng);
  const seed      = parseFloat(lat) * 777 + parseFloat(lng) * 333;
  const reason    = pick(scenario.reasons, seed);
  const routes    = ROUTE_TEMPLATES[scenario.id] || ROUTE_TEMPLATES.moderate;

  // Compute estimated clearance time
  const [minClear, maxClear] = scenario.clearTimeRange;
  const clearMins = minClear === 0 ? 0
    : minClear + Math.floor(seededRandom(seed + 42) * (maxClear - minClear));

  const clearTime = clearMins === 0 ? 'No delay' : `${clearMins} mins`;

  // Contextual advice
  const advice = {
    clear:    'All routes are flowing smoothly. Enjoy your drive!',
    moderate: 'Expect minor delays. Consider leaving 5–10 minutes early.',
    heavy:    'Heavy congestion detected. Use alternate route to save time.',
    severe:   'Severe blockage! Strongly recommend using an alternate route.',
  }[scenario.id];

  // Voice alert message
  const voiceMessage = scenario.severity === 0
    ? 'Roads are clear. Have a safe journey.'
    : `Warning! ${scenario.status} traffic ahead. ${reason}. Estimated clearance in ${clearTime}. ${advice}`;

  return {
    status:            scenario.status,
    severity:          scenario.severity,           // 0=clear,1=moderate,2=heavy,3=severe
    color:             scenario.color,
    icon:              scenario.icon,
    reason,
    clearTime,
    advice,
    voiceMessage,
    destination:       destination || 'Your Destination',
    alternativeRoutes: routes,
    timestamp:         new Date().toISOString(),
    coordinates: { lat: parseFloat(lat), lng: parseFloat(lng) },
  };
}

// ── Controller: GET /api/traffic-info ─────────────────────────────────────────
exports.getTrafficInfo = (req, res) => {
  try {
    const { lat, lng, destination } = req.query;

    // Validate coordinates
    if (!lat || !lng) {
      return res.status(400).json({
        error: 'Missing required query parameters: lat and lng.',
        example: '/api/traffic-info?lat=17.385&lng=78.486',
      });
    }

    const latNum = parseFloat(lat);
    const lngNum = parseFloat(lng);

    if (isNaN(latNum) || isNaN(lngNum)) {
      return res.status(400).json({ error: 'lat and lng must be valid numbers.' });
    }

    if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) {
      return res.status(400).json({ error: 'Coordinates out of valid range.' });
    }

    const payload = buildTrafficResponse(latNum, lngNum, destination);
    console.log(`[Traffic API] ${new Date().toLocaleTimeString()} | ${latNum},${lngNum} → ${payload.status}`);

    return res.status(200).json(payload);

  } catch (err) {
    console.error('[TrafficController Error]', err);
    return res.status(500).json({ error: 'Failed to compute traffic information.' });
  }
};

// ── Controller: GET /api/scenarios ────────────────────────────────────────────
exports.getScenarios = (req, res) => {
  res.json(SCENARIOS.map(s => ({
    id:       s.id,
    status:   s.status,
    severity: s.severity,
    color:    s.color,
    icon:     s.icon,
  })));
};