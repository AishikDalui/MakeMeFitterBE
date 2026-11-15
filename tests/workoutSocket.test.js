const http = require('http');
const ioClient = require('socket.io-client');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');
const { initWorkoutSocket } = require('../src/sockets/workoutSocket');

let server;
let serverPort;
let validToken;
const testUser = {
  email: 'socket.tester@makemefitter.com',
  password: 'Password123',
  firstName: 'Kai',
  lastName: 'Greene',
};

beforeAll(async () => {
  // Clean up
  await db.query('DELETE FROM users WHERE LOWER(email) = $1', [testUser.email]);
  const res = await request(app).post('/api/v1/auth/signup').send(testUser);
  validToken = res.body.data.accessToken;

  // Start test HTTP server with Socket.io attached
  server = http.createServer(app);
  initWorkoutSocket(server);

  await new Promise((resolve) => {
    server.listen(0, () => {
      serverPort = server.address().port;
      resolve();
    });
  });
});

afterAll(async () => {
  await db.query('DELETE FROM users WHERE LOWER(email) = $1', [testUser.email]);
  await db.pool.end();
  await new Promise((resolve) => server.close(resolve));
});

describe('Real-time Live Workout Sync via WebSockets (BE-602)', () => {
  let clientSocket;
  let clientSocket2;

  afterEach(() => {
    if (clientSocket?.connected) clientSocket.disconnect();
    if (clientSocket2?.connected) clientSocket2.disconnect();
  });

  it('should reject socket connection without JWT token', (done) => {
    const socket = ioClient(`http://localhost:${serverPort}`);
    socket.on('connect_error', (err) => {
      expect(err.message).toContain('Authentication error');
      socket.disconnect();
      done();
    });
  });

  it('should authenticate and connect successfully with valid JWT', (done) => {
    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    clientSocket.on('connect', () => {
      expect(clientSocket.connected).toBe(true);
      done();
    });
  });

  it('should join workout room and receive workout:joined confirmation', (done) => {
    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    const sessionId = 'session-uuid-123';

    clientSocket.on('connect', () => {
      clientSocket.emit('workout:join', { sessionId });
    });

    clientSocket.on('workout:joined', (data) => {
      expect(data.sessionId).toBe(sessionId);
      expect(data.timestamp).toBeDefined();
      done();
    });
  });

  it('should broadcast set:broadcast with deterministic 1RM and volume to room members', (done) => {
    const sessionId = 'session-broadcast-456';

    // Client 1
    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    // Client 2
    clientSocket2 = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    let connectedCount = 0;
    const onConnect = () => {
      connectedCount++;
      if (connectedCount === 2) {
        clientSocket.emit('workout:join', { sessionId });
        clientSocket2.emit('workout:join', { sessionId });

        // Wait a tick for joins to settle, then emit set
        setTimeout(() => {
          clientSocket.emit('set:logged', {
            sessionId,
            exerciseId: 10,
            exerciseName: 'Barbell Bench Press',
            weightKg: 100,
            reps: 8,
            rpe: 8.0,
            rir: 2,
            painReported: false,
          });
        }, 50);
      }
    };

    clientSocket.on('connect', onConnect);
    clientSocket2.on('connect', onConnect);

    // Client 2 should receive the broadcasted set
    clientSocket2.on('set:broadcast', (payload) => {
      expect(payload.sessionId).toBe(sessionId);
      expect(payload.exerciseName).toBe('Barbell Bench Press');
      expect(payload.weightKg).toBe(100);
      expect(payload.reps).toBe(8);
      // Epley 1RM: 100 * (1 + 8/30) = 126.67
      expect(payload.estimated1RM).toBe(126.67);
      // Volume: 100 * 8 = 800
      expect(payload.volumeLoad).toBe(800);
      done();
    });
  });

  it('should broadcast safety:alert when pain is reported mid-session', (done) => {
    const sessionId = 'session-safety-789';

    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });
    clientSocket2 = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    let connectedCount = 0;
    const onConnect = () => {
      connectedCount++;
      if (connectedCount === 2) {
        clientSocket.emit('workout:join', { sessionId });
        clientSocket2.emit('workout:join', { sessionId });

        setTimeout(() => {
          clientSocket.emit('set:logged', {
            sessionId,
            exerciseId: 15,
            exerciseName: 'Overhead Press',
            weightKg: 60,
            reps: 6,
            painReported: true, // PAIN FLAGGED!
          });
        }, 50);
      }
    };

    clientSocket.on('connect', onConnect);
    clientSocket2.on('connect', onConnect);

    clientSocket2.on('safety:alert', (alert) => {
      expect(alert.alertType).toBe('PAIN_REPORTED');
      expect(alert.exerciseName).toBe('Overhead Press');
      expect(alert.message).toContain('Progressive overload is automatically suppressed');
      done();
    });
  });

  it('should broadcast synchronized rest timer start and cancel events', (done) => {
    const sessionId = 'session-timer-999';

    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });
    clientSocket2 = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    let connectedCount = 0;
    const onConnect = () => {
      connectedCount++;
      if (connectedCount === 2) {
        clientSocket.emit('workout:join', { sessionId });
        clientSocket2.emit('workout:join', { sessionId });

        setTimeout(() => {
          clientSocket.emit('rest_timer:start', {
            sessionId,
            durationSeconds: 90,
            exerciseId: 12,
          });
        }, 50);
      }
    };

    clientSocket.on('connect', onConnect);
    clientSocket2.on('connect', onConnect);

    clientSocket2.on('rest_timer:started', (timer) => {
      expect(timer.sessionId).toBe(sessionId);
      expect(timer.durationSeconds).toBe(90);
      expect(timer.endsAt).toBeGreaterThan(timer.startedAt);

      // Now cancel timer
      clientSocket.emit('rest_timer:cancel', { sessionId });
    });

    clientSocket2.on('rest_timer:cancelled', (data) => {
      expect(data.sessionId).toBe(sessionId);
      done();
    });
  });
});
