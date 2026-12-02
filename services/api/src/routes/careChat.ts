import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { CareMessage, CareThreadSummary } from '@dht/types';
import { requireAuth, requirePatientOnly } from '../middleware/auth';
import { getStore } from '../store/sqliteStore';

export type EmitCareMessageFn = (message: CareMessage) => void;

const SendMessageSchema = z.object({
  content: z.string().trim().min(1).max(2000),
});

function patientCanAccess(hospitalId: string, patientId: string): boolean {
  const store = getStore();
  return (
    store.isHospitalLinkedToPatient(hospitalId, patientId) &&
    store.getOrInitFeatures(patientId).hospitalSharing
  );
}

export function createCareChatRouter(emitCareMessage?: EmitCareMessageFn): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/:patientId/threads', requirePatientOnly, (req, res) => {
    const { patientId } = req.params;
    const store = getStore();
    const links = store.listHospitalLinksForPatient(patientId, true);
    const threads: CareThreadSummary[] = [];

    for (const link of links) {
      if (!store.getOrInitFeatures(patientId).hospitalSharing) continue;
      const hospital = store.getHospital(link.hospitalId);
      if (!hospital) continue;
      threads.push({
        hospitalId: hospital.id,
        hospitalName: hospital.name,
        patientId,
        patientName: store.getProfile(patientId)?.name || 'Patient',
        lastMessage: store.listLatestCareMessageForPatient(patientId, hospital.id),
        unreadCount: store.countUnreadCareMessages(hospital.id, patientId, 'patient'),
      });
    }

    threads.sort((a, b) =>
      (b.lastMessage?.createdAt || '').localeCompare(a.lastMessage?.createdAt || '')
    );
    res.json({ threads });
  });

  router.get('/:patientId/threads/:hospitalId/messages', requirePatientOnly, (req, res) => {
    const { patientId, hospitalId } = req.params;
    const store = getStore();
    if (!patientCanAccess(hospitalId, patientId)) {
      res.status(403).json({ error: 'Care team is not linked to your account' });
      return;
    }

    store.markCareMessagesRead(hospitalId, patientId, 'patient');
    const messages = store.listCareMessagesForPatient(patientId, hospitalId);
    res.json({
      hospitalId,
      patientId,
      messages,
      unreadCount: store.countUnreadCareMessages(hospitalId, patientId, 'patient'),
    });
  });

  router.post('/:patientId/threads/:hospitalId/messages', requirePatientOnly, (req, res) => {
    const { patientId, hospitalId } = req.params;
    const parsed = SendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const store = getStore();
    if (!patientCanAccess(hospitalId, patientId)) {
      res.status(403).json({ error: 'Care team is not linked to your account' });
      return;
    }

    const profile = store.getProfile(patientId);
    if (!profile) {
      res.status(404).json({ error: 'Patient profile not found' });
      return;
    }

    const message: CareMessage = {
      id: randomUUID(),
      hospitalId,
      patientId,
      senderId: patientId,
      senderRole: 'patient',
      senderName: profile.name,
      content: parsed.data.content,
      createdAt: new Date().toISOString(),
    };
    store.addCareMessage(message);
    emitCareMessage?.(message);
    res.status(201).json({ message });
  });

  return router;
}
