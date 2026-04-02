/**
 * routes/traffic.js — Traffic API Route Definitions
 * Maps HTTP endpoints to controller functions.
 */

const express = require('express');
const router  = express.Router();
const trafficController = require('../controllers/trafficController');

/**
 * GET /api/traffic-info
 * Query params: lat (float), lng (float), destination (string, optional)
 * Returns: traffic status, reason, clear time, alternative routes
 */
router.get('/traffic-info', trafficController.getTrafficInfo);

/**
 * GET /api/scenarios
 * Returns all available traffic simulation scenarios (for frontend reference).
 */
router.get('/scenarios', trafficController.getScenarios);

/**
 * GET /api/health
 * Health check endpoint.
 */
router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

module.exports = router;