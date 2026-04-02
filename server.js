/**
 * server.js — Smart Traffic Simulation Backend
 * Entry point for the Express.js REST API server.
 */
console.log("Starting server...");
const express = require('express');
const cors    = require('cors');
const path    = require('path');

const trafficRoutes = require('./routes/traffic');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Middleware ─────────────────────────────────────────────
app.use(cors());                         // Allow cross-origin requests from frontend
app.use(express.json());                 // Parse JSON bodies
app.use(express.urlencoded({ extended: true }));

// Serve the frontend folder as static files
app.use(express.static(path.join(__dirname, '../frontend')));

// ── API Routes ─────────────────────────────────────────────
app.use('/api', trafficRoutes);

// ── Root route — serves the frontend ──────────────────────
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// ── 404 Handler ────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});

// ── Global Error Handler ───────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[Server Error]', err.message);
  res.status(500).json({ error: 'Internal server error.' });
});

// ── Start Server ───────────────────────────────────────────
const Port = 5000;

app.listen(PORT, () => {
  console.log("✅ Server running on port " + PORT);
});