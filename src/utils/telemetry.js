/**
 * In-memory ring buffer for live backend API & SQL query telemetry.
 * Surfaces real request timings, SQL queries, and auth events in the Backend Inspector UI.
 */
const MAX_EVENTS = 80;
const requestLog = [];
const sqlLog = [];

function recordRequest(entry) {
  requestLog.unshift({
    id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry
  });
  if (requestLog.length > MAX_EVENTS) requestLog.length = MAX_EVENTS;
}

function recordSql(entry) {
  sqlLog.unshift({
    id: `sql_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry
  });
  if (sqlLog.length > MAX_EVENTS) sqlLog.length = MAX_EVENTS;
}

function getTelemetrySnapshot() {
  return {
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
    nodeVersion: process.version,
    recentRequests: requestLog.slice(0, 30),
    recentSql: sqlLog.slice(0, 30)
  };
}

module.exports = {
  recordRequest,
  recordSql,
  getTelemetrySnapshot
};
