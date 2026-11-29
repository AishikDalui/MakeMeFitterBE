const http = require('http');
const ioClient = require('socket.io-client');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/database');
const { initWorkoutSocket } = require('../src/sockets/workoutSocket');

let server;
let serverPort;
let validToken;
let otherUserToken;
let userId;
let testSessionId;

const testUser = {
  email: 'socket.tester@makemefitter.com',
  password: 'Password123',
  firstName: 'Kai',
  lastName: 'Greene',
};

const otherUser = {
  email: 'socket.attacker@makemefitter.com',
  password: 'Password123',
  firstName: 'Attacker',
  lastName: 'User',
};

beforeAll(async () => {
  // Clean up
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [testUser.email, otherUser.email]);

  const res = await request(app).post('/api/v1/auth/signup').send(testUser);
  validToken = res.body.data.accessToken;
  userId = res.body.data.user.id;

  const otherRes = await request(app).post('/api/v1/auth/signup').send(otherUser);
  otherUserToken = otherRes.body.data.accessToken;

  // Create a real workout session owned by testUser in DB (required by H4 room ownership check)
  const sessionRes = await db.query(
    `INSERT INTO workout_sessions (user_id, name, started_at)
     VALUES ($1, $2, NOW())
     RETURNING id`,
    [userId, 'WebSocket Test Session']
  );
  testSessionId = sessionRes.rows[0].id;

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
  await db.query('DELETE FROM users WHERE LOWER(email) IN ($1, $2)', [testUser.email, otherUser.email]);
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

  it('should reject joining another user\'s workout room (H4 security fix)', (done) => {
    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: otherUserToken },
    });

    clientSocket.on('connect', () => {
      clientSocket.emit('workout:join', { sessionId: testSessionId });
    });

    clientSocket.on('error', (err) => {
      expect(err.code).toBe('UNAUTHORIZED_SESSION');
      done();
    });
  });

  it('should join own workout room and receive workout:joined confirmation', (done) => {
    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    clientSocket.on('connect', () => {
      clientSocket.emit('workout:join', { sessionId: testSessionId });
    });

    clientSocket.on('workout:joined', (data) => {
      expect(data.sessionId).toBe(testSessionId);
      expect(data.timestamp).toBeDefined();
      done();
    });
  });

  it('should broadcast set:broadcast with deterministic 1RM and volume to room members', (done) => {
    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });
    clientSocket2 = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    let joinedCount = 0;
    const onJoined = () => {
      joinedCount++;
      if (joinedCount === 2) {
        clientSocket.emit('set:logged', {
          sessionId: testSessionId,
          exerciseId: 10,
          exerciseName: 'Barbell Bench Press',
          weightKg: 100,
          reps: 8,
          rpe: 8.0,
          rir: 2,
          painReported: false,
        });
      }
    };

    clientSocket.on('connect', () => clientSocket.emit('workout:join', { sessionId: testSessionId }));
    clientSocket2.on('connect', () => clientSocket2.emit('workout:join', { sessionId: testSessionId }));
    clientSocket.on('workout:joined', onJoined);
    clientSocket2.on('workout:joined', onJoined);

    clientSocket2.on('set:broadcast', (payload) => {
      expect(payload.sessionId).toBe(testSessionId);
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
    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });
    clientSocket2 = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    let joinedCount = 0;
    const onJoined = () => {
      joinedCount++;
      if (joinedCount === 2) {
        clientSocket.emit('set:logged', {
          sessionId: testSessionId,
          exerciseId: 15,
          exerciseName: 'Overhead Press',
          weightKg: 60,
          reps: 6,
          painReported: true, // PAIN FLAGGED!
        });
      }
    };

    clientSocket.on('connect', () => clientSocket.emit('workout:join', { sessionId: testSessionId }));
    clientSocket2.on('connect', () => clientSocket2.emit('workout:join', { sessionId: testSessionId }));
    clientSocket.on('workout:joined', onJoined);
    clientSocket2.on('workout:joined', onJoined);

    clientSocket2.on('safety:alert', (alert) => {
      expect(alert.alertType).toBe('PAIN_REPORTED');
      expect(alert.exerciseName).toBe('Overhead Press');
      expect(alert.message).toContain('Progressive overload is automatically suppressed');
      done();
    });
  });

  it('should broadcast synchronized rest timer start and cancel events', (done) => {
    clientSocket = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });
    clientSocket2 = ioClient(`http://localhost:${serverPort}`, {
      auth: { token: validToken },
    });

    let joinedCount = 0;
    const onJoined = () => {
      joinedCount++;
      if (joinedCount === 2) {
        clientSocket.emit('rest_timer:start', {
          sessionId: testSessionId,
          durationSeconds: 90,
          exerciseId: 12,
        });
      }
    };

    clientSocket.on('connect', () => clientSocket.emit('workout:join', { sessionId: testSessionId }));
    clientSocket2.on('connect', () => clientSocket2.emit('workout:join', { sessionId: testSessionId }));
    clientSocket.on('workout:joined', onJoined);
    clientSocket2.on('workout:joined', onJoined);

    clientSocket2.on('rest_timer:started', (timer) => {
      expect(timer.sessionId).toBe(testSessionId);
      expect(timer.durationSeconds).toBe(90);
      expect(timer.endsAt).toBeGreaterThan(timer.startedAt);

      // Now cancel timer
      clientSocket.emit('rest_timer:cancel', { sessionId: testSessionId });
    });

    clientSocket2.on('rest_timer:cancelled', (data) => {
      expect(data.sessionId).toBe(testSessionId);
      done();
    });
  });
});
