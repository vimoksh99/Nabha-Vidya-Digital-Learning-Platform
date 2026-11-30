const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const env = require('./src/config/env');
const { initDatabase } = require('./src/db/database');
const { createRateLimiter, requestTelemetry } = require('./src/middleware/rateLimiter');
const { attachUserIfPresent } = require('./src/middleware/auth');
const { notFoundHandler, errorHandler } = require('./src/middleware/errorHandler');

const authRoutes = require('./src/routes/auth.routes');
const schoolsRoutes = require('./src/routes/schools.routes');
const coursesRoutes = require('./src/routes/courses.routes');
const activitiesRoutes = require('./src/routes/activities.routes');
const assessmentsRoutes = require('./src/routes/assessments.routes');
const progressRoutes = require('./src/routes/progress.routes');
const analyticsRoutes = require('./src/routes/analytics.routes');

function createApp({ dbPath = env.dbPath, forceSeed = false } = {}) {
  initDatabase({ dbPath, forceSeed });

  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          upgradeInsecureRequests: null
        }
      }
    })
  );
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(attachUserIfPresent);
  app.use(requestTelemetry);

  // Rate limit API endpoints
  app.use('/api', createRateLimiter({ windowMs: 60_000, maxRequests: 240 }));

  // Healthcheck
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'Nabha Vidya Digital Learning Platform API',
      version: '1.0.0',
      timestamp: new Date().toISOString()
    });
  });

  // Domain API Routes
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/schools', schoolsRoutes);
  app.use('/api/v1/courses', coursesRoutes);
  app.use('/api/v1/activities', activitiesRoutes);
  app.use('/api/v1/assessments', assessmentsRoutes);
  app.use('/api/v1/progress', progressRoutes);
  app.use('/api/v1/analytics', analyticsRoutes);

  // Static Frontend SPA
  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir));

  // API 404 handler (before SPA fallback)
  app.use('/api', notFoundHandler);

  // SPA fallback for client routes
  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`\n  Nabha Vidya Platform running at http://localhost:${env.port}`);
    console.log(`  Database: ${env.dbPath}\n`);
  });
}

let cachedApp;
function appHandler(req, res) {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp(req, res);
}
appHandler.createApp = createApp;

module.exports = appHandler;
