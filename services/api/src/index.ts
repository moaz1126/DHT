import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import 'dotenv/config';
import type { Alert, AuthTokenPayload, CareMessage, CheckInEvent } from '@dht/types';

import { env, isCorsOriginAllowed } from './config/env';
import { verifyAuthToken } from './services/authService';
import { startBackgroundScheduler } from './services/checkinScheduler';
import {
  closePushNotificationQueue,
  enqueuePushNotification,
} from './services/pushNotificationQueue';
import { isHospitalStaffRole } from './services/permissions';
import { createAuthRouter } from './routes/auth';
import { createHealthDataRouter } from './routes/healthData';
import { createFeaturesRouter } from './routes/features';
import { createHospitalRouter } from './routes/hospital';
import { createSosRouter, type SosTriggerPayload } from './routes/sos';
import { createAiProxyRouter } from './routes/aiProxy';
import { createCareChatRouter } from './routes/careChat';
import { createNotificationsRouter } from './routes/notifications';
import {
  createPhotoTicketRouter,
  createPublicPhotoUploadRouter,
} from './routes/photoUpload';
import { seedDemoHospitalDataIfEmpty } from './store/seedData';
import { getStore } from './store/sqliteStore';

export type EmitPatientUpdatedFn = (userId: string, kind: string) => void;

export interface CreateApiAppOptions {
  enableScheduler?: boolean;
  schedulerIntervalMs?: number;
}

export function createApiApp(options: CreateApiAppOptions = {}) {
  // Ensure SQLite database & schema are initialized on app creation
  getStore();

  const app = express();
  const httpServer = createServer(app);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isCorsOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      methods: ['GET', 'POST'],
    },
  });

  const emitHospitalAlert = (hospitalId: string, alert: Alert): number => {
    const room = `hospital:${hospitalId}`;
    io.to(room).emit('alert:new', alert);
    return io.sockets.adapter.rooms.get(room)?.size ?? 0;
  };

  const emitHospitalSos = (hospitalId: string, payload: SosTriggerPayload): number => {
    const room = `hospital:${hospitalId}`;
    io.to(room).emit('sos:triggered', payload);
    io.to(room).emit('alert:new', payload.alert);
    return io.sockets.adapter.rooms.get(room)?.size ?? 0;
  };

  const emitPatientCheckIn = (userId: string, event: CheckInEvent): void => {
    io.to(`patient:${userId}`).emit('checkin:due', event);
    void enqueuePushNotification(
      { kind: 'checkin_due', userId, eventId: event.id },
      event.id
    ).catch((error) => {
      console.error(`[push] Unable to enqueue check-in notification ${event.id}`, error);
    });
  };

  const emitHospitalPatientUpdated: EmitPatientUpdatedFn = (userId, kind) => {
    const store = getStore();
    if (!store.getOrInitFeatures(userId).hospitalSharing) return;
    const links = store.listHospitalLinksForPatient(userId, true);
    const payload = { userId, kind, updatedAt: new Date().toISOString() };
    for (const link of links) {
      io.to(`hospital:${link.hospitalId}`).emit('patient:updated', payload);
    }
  };

  const emitCareMessage = (message: CareMessage): void => {
    io.to(`patient:${message.patientId}`).emit('care:message', message);
    io.to(`hospital:${message.hospitalId}`).emit('care:message', message);
    if (message.senderRole === 'clinician') {
      void enqueuePushNotification(
        {
          kind: 'care_message',
          userId: message.patientId,
          hospitalId: message.hospitalId,
          messageId: message.id,
        },
        message.id
      ).catch((error) => {
        console.error(`[push] Unable to enqueue care message notification ${message.id}`, error);
      });
    }
  };

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (isCorsOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
    })
  );
  app.use(express.json({ limit: '8mb' }));

  app.get('/', (_req, res) => {
    res.json({
      service: 'dht-api',
      status: 'ok',
      version: '0.2.0',
      docs: {
        health: '/health',
        hospitalDashboard: 'http://localhost:3001',
        lynxBundleServer: 'http://localhost:3002/main.lynx.bundle?fullscreen=true',
      },
    });
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'dht-api', version: '0.2.0' });
  });

  // Public phone-browser photo upload page + client (no auth; code-scoped).
  app.use(createPublicPhotoUploadRouter());

  app.use('/api/auth', createAuthRouter(emitHospitalPatientUpdated));
  app.use('/api/notifications', createNotificationsRouter(emitHospitalPatientUpdated));
  app.use('/api/health-data', createHealthDataRouter(emitHospitalAlert, emitHospitalPatientUpdated));
  app.use('/api/users', createFeaturesRouter(emitHospitalAlert, emitHospitalPatientUpdated));
  app.use(
    '/api/hospitals',
    createHospitalRouter(emitHospitalPatientUpdated, emitCareMessage)
  );
  app.use('/api/care-chat', createCareChatRouter(emitCareMessage));
  app.use('/api/sos', createSosRouter(emitHospitalSos, emitHospitalPatientUpdated));
  app.use('/api/ai', createPhotoTicketRouter());
  app.use('/api/ai', createAiProxyRouter(emitHospitalPatientUpdated, emitHospitalAlert));

  io.use((socket, next) => {
    const authToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : typeof socket.handshake.headers.authorization === 'string'
          ? socket.handshake.headers.authorization.replace(/^Bearer\s+/i, '')
          : '';

    const payload = verifyAuthToken(authToken);
    if (!payload) {
      next(new Error('Unauthorized'));
      return;
    }

    (socket.data as { auth?: AuthTokenPayload }).auth = payload;
    next();
  });

  io.on('connection', (socket) => {
    const auth = (socket.data as { auth?: AuthTokenPayload }).auth;

    socket.on('join:hospital', (hospitalId: string) => {
      if (
        !auth ||
        !isHospitalStaffRole(auth.role) ||
        auth.hospitalId !== hospitalId
      ) {
        socket.emit('auth:error', { error: 'Forbidden hospital room access' });
        return;
      }
      socket.join(`hospital:${hospitalId}`);
    });

    socket.on('join:patient', (userId: string) => {
      if (!auth || auth.sub !== userId) {
        socket.emit('auth:error', { error: 'Forbidden patient room access' });
        return;
      }
      socket.join(`patient:${userId}`);
    });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
        res.status(400).json({ error: 'Invalid JSON payload' });
        return;
      }
      const message =
        env.nodeEnv === 'production'
          ? 'Internal server error'
          : err instanceof Error
            ? err.message
            : 'Internal server error';
      res.status(500).json({ error: message });
    }
  );

  const shouldRunScheduler = options.enableScheduler ?? true;
  const scheduler = shouldRunScheduler
    ? startBackgroundScheduler(
        { emitHospitalAlert, emitPatientCheckIn },
        options.schedulerIntervalMs ?? 60_000
      )
    : null;

  httpServer.on('close', () => {
    scheduler?.stop();
    void closePushNotificationQueue().catch((error) => {
      console.error('[push] Unable to close notification queue cleanly', error);
    });
  });

  return {
    app,
    httpServer,
    io,
    emitHospitalAlert,
    emitHospitalSos,
    emitPatientCheckIn,
    emitHospitalPatientUpdated,
    scheduler,
  };
}

if (require.main === module) {
  seedDemoHospitalDataIfEmpty();
  const { httpServer } = createApiApp({ enableScheduler: true });
  httpServer.listen(env.port, () => {
    console.log(`🫀 DHT API running on http://localhost:${env.port}`);
  });
}
