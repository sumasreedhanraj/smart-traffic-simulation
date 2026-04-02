/**
 * script.js — SmartTraffic Frontend Application
 *
 * Responsibilities:
 *  1. Initialise Google Maps (or fallback tile view)
 *  2. Geolocation — track & display user position
 *  3. Fetch traffic data from backend API
 *  4. Render Traffic Insight panel + Route Suggestion panel
 *  5. Google Directions integration
 *  6. Voice alerts via Web Speech API
 *  7. Alert popup logic
 *  8. Map layer switching (map / traffic / satellite)
 */

'use strict';

/* ═══════════════════════════════════════════════════════════
   CONFIG
═══════════════════════════════════════════════════════════ */
const CONFIG = {
  backendUrl:   'http://localhost:3000/api',   // Change if backend runs elsewhere
  mapCenter:    { lat: 17.385, lng: 78.486 }, // Default: Hyderabad, India
  mapZoom:      15,
  darkMapStyles: [
    { elementType: 'geometry',          stylers: [{ color: '#1a2535' }] },
    { elementType: 'labels.text.fill',  stylers: [{ color: '#8ec3b9' }] },
    { elementType: 'labels.text.stroke',stylers: [{ color: '#1a2535' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f2030' }] },
    { featureType: 'road',  elementType: 'geometry', stylers: [{ color: '#243a4e' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#2d4a60' }] },
    { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#1a3a4c' }] },
    { featureType: 'poi',   elementType: 'geometry',      stylers: [{ color: '#1e3040' }] },
    { featureType: 'poi',   elementType: 'labels.text',   stylers: [{ visibility: 'off' }] },
    { featureType: 'transit',elementType: 'geometry',     stylers: [{ color: '#1e3040' }] },
    { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#3a5068' }] },
    { featureType: 'landscape', elementType: 'geometry',  stylers: [{ color: '#152030' }] },
  ],
};

/* ═══════════════════════════════════════════════════════════
   STATE
═══════════════════════════════════════════════════════════ */
const state = {
  map:                null,   // Google Map instance
  userMarker:         null,   // Marker for user's position
  destMarker:         null,   // Marker for destination
  trafficLayer:       null,   // Google Traffic Layer
  directionsRenderer: null,   // Google Directions Renderer
  directionsService:  null,   // Google Directions Service
  autocomplete:       null,   // Places Autocomplete
  userPosition:       null,   // { lat, lng }
  lastTrafficData:    null,   // Latest API response
  isLoading:          false,
  activeRouteIndex:   0,
  voiceEnabled:       true,
  mapType:            'roadmap',
};

/* ═══════════════════════════════════════════════════════════
   BOOTSTRAP — called after Google Maps script loads
═══════════════════════════════════════════════════════════ */
window.onMapsReady = function () {
  if (window.useFallbackMap) {
    initFallbackMap();
  } else {
    initGoogleMap();
  }

  // Hide loader & show app
  setTimeout(() => {
    document.getElementById('appLoader').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');

    // Inject vignette overlay
    const vignette = document.createElement('div');
    vignette.className = 'map-vignette';
    document.getElementById('appShell').appendChild(vignette);

    // Start geolocation
    requestUserLocation();

    // Wire up sheet drag-to-expand
    initSheetDrag();

    // Wire up destination input events
    document.getElementById('destinationInput').addEventListener('input', onDestinationInput);

  }, 1400); // Minimum loader display time
};

/* ═══════════════════════════════════════════════════════════
   MAP INITIALISATION
═══════════════════════════════════════════════════════════ */
function initGoogleMap() {
  state.map = new google.maps.Map(document.getElementById('map'), {
    center:            CONFIG.mapCenter,
    zoom:              CONFIG.mapZoom,
    styles:            CONFIG.darkMapStyles,
    disableDefaultUI:  true,
    zoomControl:       false,
    gestureHandling:   'greedy',
  });

  // Traffic layer (shows real road congestion via Google colours)
  state.trafficLayer = new google.maps.TrafficLayer();
  state.trafficLayer.setMap(state.map);

  // Directions
  state.directionsService  = new google.maps.DirectionsService();
  state.directionsRenderer = new google.maps.DirectionsRenderer({
    suppressMarkers:  true,
    polylineOptions: {
      strokeColor:   '#2dd4bf',
      strokeWeight:  5,
      strokeOpacity: 0.85,
    },
  });
  state.directionsRenderer.setMap(state.map);

  // Places Autocomplete for destination input
  if (google.maps.places) {
    state.autocomplete = new google.maps.places.Autocomplete(
      document.getElementById('destinationInput'),
      { types: ['geocode', 'establishment'] }
    );
    state.autocomplete.addListener('place_changed', () => {
      const place = state.autocomplete.getPlace();
      if (place && place.geometry) {
        document.getElementById('searchClear').classList.remove('hidden');
      }
    });
  }
}

/* ─── Fallback when no Google Maps API key ─────────────────── */
function initFallbackMap() {
  const mapEl = document.getElementById('map');
  mapEl.innerHTML = `
    <div class="fallback-map-msg">
      <div class="fm-icon">🗺</div>
      <p>Map requires a valid Google Maps API Key.<br/>
         Add it in <code>index.html</code> at <code>window.GOOGLE_MAPS_API_KEY</code>.</p>
      <p style="margin-top:8px">Traffic insights and route suggestions still work below! ↓</p>
    </div>`;
  // Show coordinate pill with demo coordinates
  showCoordPill(CONFIG.mapCenter.lat, CONFIG.mapCenter.lng);
}

/* ═══════════════════════════════════════════════════════════
   GEOLOCATION
═══════════════════════════════════════════════════════════ */
function requestUserLocation() {
  if (!navigator.geolocation) {
    showToast('Geolocation not supported — using default location.', 'warn');
    setUserPosition(CONFIG.mapCenter.lat, CONFIG.mapCenter.lng);
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude: lat, longitude: lng } = pos.coords;
      setUserPosition(lat, lng);
    },
    (err) => {
      console.warn('[Geolocation]', err.message);
      showToast('Could not get location — using default.', 'warn');
      setUserPosition(CONFIG.mapCenter.lat, CONFIG.mapCenter.lng);
    },
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
  );

  // Continuous tracking
  navigator.geolocation.watchPosition(
    (pos) => setUserPosition(pos.coords.latitude, pos.coords.longitude),
    null,
    { enableHighAccuracy: true, maximumAge: 15000 }
  );
}

function setUserPosition(lat, lng) {
  state.userPosition = { lat, lng };
  showCoordPill(lat, lng);

  if (!state.map) return;

  if (state.userMarker) {
    state.userMarker.setPosition({ lat, lng });
  } else {
    // Custom glowing marker for user
    state.userMarker = new google.maps.Marker({
      position:  { lat, lng },
      map:       state.map,
      title:     'Your Location',
      icon: {
        path:        google.maps.SymbolPath.CIRCLE,
        scale:       10,
        fillColor:   '#2dd4bf',
        fillOpacity: 1,
        strokeColor: 'rgba(45,212,191,0.4)',
        strokeWeight: 10,
      },
      zIndex: 999,
    });

    // Info window
    const iw = new google.maps.InfoWindow({
      content: `<div style="color:#0f1117;font-weight:700;font-family:sans-serif;padding:4px 6px">📍 You are here</div>`,
    });
    state.userMarker.addListener('click', () => iw.open(state.map, state.userMarker));
  }

  // Pan map to user
  state.map.panTo({ lat, lng });
}

/* ═══════════════════════════════════════════════════════════
   LOCATE ME
═══════════════════════════════════════════════════════════ */
window.locateMe = function () {
  if (state.map && state.userPosition) {
    state.map.panTo(state.userPosition);
    state.map.setZoom(16);
    animateLocateBtn();
    // Auto-fetch traffic if no destination set
    if (!document.getElementById('destinationInput').value.trim()) {
      fetchTrafficData();
    }
  } else {
    requestUserLocation();
  }
};

function animateLocateBtn() {
  const btn = document.getElementById('locateBtn');
  btn.style.transform = 'scale(1.15)';
  setTimeout(() => { btn.style.transform = ''; }, 300);
}

/* ═══════════════════════════════════════════════════════════
   FIND ROUTE
═══════════════════════════════════════════════════════════ */
window.findRoute = async function () {
  const dest = document.getElementById('destinationInput').value.trim();

  if (!dest) {
    // If no destination, just fetch traffic for current location
    if (!state.userPosition) {
      showToast('Getting your location…');
      requestUserLocation();
      return;
    }
    fetchTrafficData();
    return;
  }

  if (!state.userPosition) {
    showToast('Waiting for your location…', 'warn');
    requestUserLocation();
    return;
  }

  setRouteButtonLoading(true);
  await fetchTrafficData(dest);
  if (state.map && state.directionsService) {
    renderDirections(dest);
  }
  setRouteButtonLoading(false);
};

function setRouteButtonLoading(loading) {
  const btn = document.getElementById('findRouteBtn');
  if (loading) {
    btn.classList.add('loading');
    btn.querySelector('span').textContent = 'Calculating…';
  } else {
    btn.classList.remove('loading');
    btn.querySelector('span').textContent = 'Start Navigation';
  }
}

function renderDirections(destination) {
  state.directionsService.route({
    origin:      state.userPosition,
    destination: destination,
    travelMode:  google.maps.TravelMode.DRIVING,
    provideRouteAlternatives: true,
  }, (result, status) => {
    if (status === 'OK') {
      state.directionsRenderer.setDirections(result);
      // Place a custom destination marker
      placeDestMarker(result.routes[0].legs[0].end_location);
    } else {
      console.warn('[Directions]', status);
    }
  });
}

function placeDestMarker(position) {
  if (state.destMarker) state.destMarker.setMap(null);
  state.destMarker = new google.maps.Marker({
    position,
    map:   state.map,
    title: 'Destination',
    icon: {
      path:        google.maps.SymbolPath.BACKWARD_CLOSED_ARROW,
      scale:       6,
      fillColor:   '#f97316',
      fillOpacity: 1,
      strokeColor: '#fff',
      strokeWeight: 2,
    },
  });
}

/* ═══════════════════════════════════════════════════════════
   TRAFFIC DATA FETCH
═══════════════════════════════════════════════════════════ */
async function fetchTrafficData(destination = '') {
  if (!state.userPosition) return;

  const { lat, lng } = state.userPosition;

  // Show loading states
  showPanelLoading('insight', true);
  showPanelLoading('routes',  true);
  switchSheetTab('insight');

  try {
    const params = new URLSearchParams({
      lat: lat.toFixed(6),
      lng: lng.toFixed(6),
      ...(destination && { destination }),
    });

    const resp = await fetch(`${CONFIG.backendUrl}/traffic-info?${params}`);

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || `Server returned ${resp.status}`);
    }

    const data = await resp.json();
    state.lastTrafficData = data;

    renderInsightPanel(data);
    renderRoutesPanel(data);

    // Show alert popup for heavy/severe traffic
    if (data.severity >= 2) {
      showAlertPopup(data);
    }

    // Voice alert
    if (state.voiceEnabled && data.severity >= 1) {
      speakMessage(data.voiceMessage);
    }

  } catch (err) {
    console.error('[TrafficFetch]', err);
    showPanelError('insight', err.message);
    showPanelError('routes',  err.message);
    showToast(`API Error: ${err.message}`, 'error');
  } finally {
    showPanelLoading('insight', false);
    showPanelLoading('routes',  false);
  }
}

/* ═══════════════════════════════════════════════════════════
   RENDER — INSIGHT PANEL
═══════════════════════════════════════════════════════════ */
function renderInsightPanel(data) {
  // Status banner
  const banner = document.getElementById('statusBanner');
  banner.style.borderLeftColor = data.color;

  document.getElementById('statusIcon').textContent  = data.icon;
  document.getElementById('statusText').textContent  = `${data.status} Traffic${data.severity >= 2 ? ' Ahead' : ''}`;
  document.getElementById('trafficReason').textContent = data.reason;
  document.getElementById('clearTime').textContent   = data.clearTime;
  document.getElementById('adviceText').textContent  = data.advice;

  // Status badge
  const badge = document.getElementById('statusBadge');
  badge.textContent = data.status.toUpperCase();

  const badgeColors = {
    0: { bg: 'rgba(52,211,153,.18)',  color: '#34d399', border: 'rgba(52,211,153,.3)'  },
    1: { bg: 'rgba(251,191,36,.18)',  color: '#fbbf24', border: 'rgba(251,191,36,.3)'  },
    2: { bg: 'rgba(249,115,22,.18)',  color: '#f97316', border: 'rgba(249,115,22,.3)'  },
    3: { bg: 'rgba(239,68,68,.18)',   color: '#ef4444', border: 'rgba(239,68,68,.3)'   },
  };
  const bc = badgeColors[data.severity] || badgeColors[1];
  badge.style.background   = bc.bg;
  badge.style.color        = bc.color;
  badge.style.borderColor  = bc.border;

  // Status text gradient
  const textEl = document.getElementById('statusText');
  const gradients = {
    0: 'linear-gradient(90deg,#34d399,#a7f3d0)',
    1: 'linear-gradient(90deg,#fbbf24,#fde68a)',
    2: 'linear-gradient(90deg,#f97316,#fbbf24)',
    3: 'linear-gradient(90deg,#ef4444,#f97316)',
  };
  textEl.style.background            = gradients[data.severity] || gradients[1];
  textEl.style.webkitBackgroundClip  = 'text';
  textEl.style.webkitTextFillColor   = 'transparent';

  // Show content, hide empty
  document.getElementById('insightContent').classList.remove('hidden');
  document.getElementById('insightEmpty').classList.add('hidden');
}

/* ═══════════════════════════════════════════════════════════
   RENDER — ROUTES PANEL
═══════════════════════════════════════════════════════════ */
function renderRoutesPanel(data) {
  const list = document.getElementById('routesList');
  list.innerHTML = '';

  if (!data.alternativeRoutes || !data.alternativeRoutes.length) {
    document.getElementById('routesContent').classList.add('hidden');
    document.getElementById('routesEmpty').classList.remove('hidden');
    return;
  }

  data.alternativeRoutes.forEach((route, idx) => {
    const card = document.createElement('div');
    card.className = `route-card${idx === 0 ? ' selected' : ''}`;
    card.onclick = () => selectRoute(idx);
    card.id = `route-card-${idx}`;

    card.innerHTML = `
      <div class="route-top">
        <div>
          <div class="route-label">${route.label}</div>
          <span class="route-tag" style="background:${hexToRgba(route.tagColor,.18)};color:${route.tagColor};border:1px solid ${hexToRgba(route.tagColor,.3)}">${route.tag}</span>
        </div>
      </div>
      <div class="route-meta">
        <div class="route-time">${route.time}<span>min</span></div>
        <div class="route-dist">${route.dist} km</div>
      </div>
      <div class="route-traffic-badge"
           style="background:${hexToRgba(route.trafficColor,.15)};color:${route.trafficColor};border:1px solid ${hexToRgba(route.trafficColor,.3)}">
        <span style="width:7px;height:7px;border-radius:50%;background:${route.trafficColor};display:inline-block"></span>
        ${route.trafficLabel}
      </div>
    `;
    list.appendChild(card);
  });

  document.getElementById('routesContent').classList.remove('hidden');
  document.getElementById('routesEmpty').classList.add('hidden');
}

/* ─── Route selection ────────────────────────────────────── */
window.selectRoute = function (idx) {
  state.activeRouteIndex = idx;
  document.querySelectorAll('.route-card').forEach((el, i) => {
    el.classList.toggle('selected', i === idx);
  });
};

/* ═══════════════════════════════════════════════════════════
   LOADING STATES
═══════════════════════════════════════════════════════════ */
function showPanelLoading(panel, show) {
  const p = panel === 'insight' ? 'Insight' : 'Routes';

  const loadEl    = document.getElementById(`${panel}Loading`);
  const contentEl = document.getElementById(`${panel}Content`);
  const emptyEl   = document.getElementById(`${panel}Empty`);

  if (show) {
    loadEl.classList.remove('hidden');
    contentEl.classList.add('hidden');
    emptyEl.classList.add('hidden');
  } else {
    loadEl.classList.add('hidden');
  }
}

function showPanelError(panel, msg) {
  const contentEl = document.getElementById(`${panel}Content`);
  const emptyEl   = document.getElementById(`${panel}Empty`);
  contentEl.classList.add('hidden');
  emptyEl.classList.remove('hidden');
  emptyEl.innerHTML = `
    <div class="empty-icon">⚠️</div>
    <p style="color:#ef4444">Failed to load data</p>
    <p class="empty-sub">${msg}</p>
    <p class="empty-sub" style="margin-top:6px">Make sure the backend server is running on port 3000.</p>`;
}

/* ═══════════════════════════════════════════════════════════
   ALERT POPUP
═══════════════════════════════════════════════════════════ */
function showAlertPopup(data) {
  document.getElementById('alertTitle').textContent = `${data.status} Traffic Ahead`;
  document.getElementById('alertBody').textContent  =
    `Expect delays${data.clearTime !== 'No delay' ? ` of ${data.clearTime}` : ''} due to: ${data.reason}.`;
  document.getElementById('alertOverlay').classList.remove('hidden');
}

window.dismissAlert = function () {
  document.getElementById('alertOverlay').classList.add('hidden');
};

/* ═══════════════════════════════════════════════════════════
   VOICE ALERTS (Web Speech API)
═══════════════════════════════════════════════════════════ */
function speakMessage(text) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel(); // Cancel any pending speech
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate   = 0.92;
  utterance.pitch  = 1;
  utterance.volume = 0.9;
  window.speechSynthesis.speak(utterance);
}

window.speakTrafficStatus = function () {
  if (!state.lastTrafficData) {
    speakMessage('No traffic data yet. Please search for a route first.');
    return;
  }
  speakMessage(state.lastTrafficData.voiceMessage);
  showToast('🔊 Speaking traffic alert…');
};

/* ═══════════════════════════════════════════════════════════
   TABS
═══════════════════════════════════════════════════════════ */
window.switchSheetTab = function (tab) {
  const tabs = { insight: 'tabInsight', routes: 'tabRoutes' };
  const panels = { insight: 'panelInsight', routes: 'panelRoutes' };

  Object.keys(tabs).forEach(key => {
    document.getElementById(tabs[key]).classList.toggle('active', key === tab);
    document.getElementById(panels[key]).classList.toggle('hidden', key !== tab);
  });
};

/* ═══════════════════════════════════════════════════════════
   MAP LAYER SWITCHING
═══════════════════════════════════════════════════════════ */
window.selectLayer = function (layer, btn) {
  if (!state.map) return;

  document.querySelectorAll('.snav-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');

  switch (layer) {
    case 'map':
      state.map.setMapTypeId('roadmap');
      state.trafficLayer.setMap(state.map);
      break;
    case 'traffic':
      state.map.setMapTypeId('roadmap');
      state.trafficLayer.setMap(state.map);
      break;
    case 'satellite':
      state.map.setMapTypeId('hybrid');
      state.trafficLayer.setMap(null);
      break;
  }
  toggleSidebar(); // Close sidebar after selection
};

/* ═══════════════════════════════════════════════════════════
   SIDEBAR
═══════════════════════════════════════════════════════════ */
window.toggleSidebar = function () {
  document.getElementById('sidebar').classList.toggle('open');
};

/* ═══════════════════════════════════════════════════════════
   SHEET DRAG
═══════════════════════════════════════════════════════════ */
function initSheetDrag() {
  const handle = document.getElementById('sheetHandle');
  const sheet  = document.querySelector('.bottom-sheet');
  let startY, startH;

  function onStart(e) {
    startY = (e.touches ? e.touches[0] : e).clientY;
    startH = sheet.getBoundingClientRect().height;
    document.addEventListener('mousemove', onMove);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('mouseup',  onEnd);
    document.addEventListener('touchend', onEnd);
  }

  function onMove(e) {
    e.preventDefault();
    const y   = (e.touches ? e.touches[0] : e).clientY;
    const dy  = startY - y;
    const newH = Math.min(Math.max(startH + dy, 180), window.innerHeight * 0.82);
    sheet.style.height = newH + 'px';
  }

  function onEnd() {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('mouseup',  onEnd);
    document.removeEventListener('touchend', onEnd);
  }

  handle.addEventListener('mousedown', onStart);
  handle.addEventListener('touchstart', onStart, { passive: true });
  handle.addEventListener('dblclick', () => {
    sheet.classList.toggle('expanded');
  });
}

/* ═══════════════════════════════════════════════════════════
   DESTINATION INPUT
═══════════════════════════════════════════════════════════ */
function onDestinationInput(e) {
  const val = e.target.value.trim();
  document.getElementById('searchClear').classList.toggle('hidden', !val);
}

window.clearDestination = function () {
  document.getElementById('destinationInput').value = '';
  document.getElementById('searchClear').classList.add('hidden');
  if (state.directionsRenderer) state.directionsRenderer.setDirections({ routes: [] });
  if (state.destMarker) { state.destMarker.setMap(null); state.destMarker = null; }
};

/* ═══════════════════════════════════════════════════════════
   COORDINATE PILL
═══════════════════════════════════════════════════════════ */
function showCoordPill(lat, lng) {
  let pill = document.getElementById('coordPill');
  if (!pill) {
    pill = document.createElement('div');
    pill.id = 'coordPill';
    pill.className = 'coord-pill';
    document.getElementById('appShell').appendChild(pill);
  }
  pill.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/* ═══════════════════════════════════════════════════════════
   TOAST NOTIFICATIONS
═══════════════════════════════════════════════════════════ */
function showToast(msg, type = 'info') {
  const colors = { info: '#2dd4bf', warn: '#fbbf24', error: '#ef4444' };
  const toast  = document.createElement('div');
  toast.style.cssText = `
    position:fixed; bottom:calc(var(--sheet-h,360px) + 80px); left:50%;
    transform:translateX(-50%);
    background:rgba(15,17,23,.95); border:1px solid ${colors[type]};
    color:#f0f0f5; padding:9px 18px; border-radius:24px;
    font-size:.82rem; font-weight:600; z-index:9500; white-space:nowrap;
    box-shadow:0 4px 20px rgba(0,0,0,.5);
    animation:fadeIn .25s ease;
  `;
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0'; toast.style.transition = 'opacity .3s';
    setTimeout(() => toast.remove(), 320);
  }, 3000);
}

/* ═══════════════════════════════════════════════════════════
   UTILITY
═══════════════════════════════════════════════════════════ */
function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/* ═══════════════════════════════════════════════════════════
   KEYBOARD SHORTCUTS
═══════════════════════════════════════════════════════════ */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.activeElement.id === 'destinationInput') {
    findRoute();
  }
  if (e.key === 'Escape') {
    dismissAlert();
    document.getElementById('sidebar').classList.remove('open');
  }
});