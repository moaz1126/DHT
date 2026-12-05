import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { Alert, NotificationChannel, SosDispatchResponse } from '@dht/types';
import type { EmitPatientUpdatedFn } from '../index';
import { requireAuth, requirePatientOnly } from '../middleware/auth';
import {
  notifyFamilyContacts,
  sendWhatsAppMessage,
  toNotificationDeliveryResult,
  type ChannelDispatchResult,
} from '../services/notifications';
import { getStore } from '../store/sqliteStore';

export interface SosTriggerPayload {
  sosId: string;
  userId: string;
  alert: Alert;
  location?: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
  };
  createdAt: string;
}

export type EmitHospitalSosFn = (hospitalId: string, payload: SosTriggerPayload) => number;

const SosRequestSchema = z.object({
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().nonnegative().optional(),
  note: z.string().max(1000).optional(),
  symptoms: z.array(z.string()).optional(),
});

export function createSosRouter(
  emitHospitalSos?: EmitHospitalSosFn,
  emitPatientUpdated?: EmitPatientUpdatedFn
): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/:userId', requirePatientOnly, async (req, res) => {
    const { userId } = req.params;
    const parsed = SosRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    const store = getStore();
    const profile = store.getProfile(userId);
    if (!profile) {
      res.status(404).json({ error: 'Patient profile not found' });
      return;
    }

    const features = store.getOrInitFeatures(userId);
    const readings = store.listReadings(userId);
    const sleeps = store.listSleepSessions(userId);
    const latestReading = readings[readings.length - 1];
    const latestSleep = sleeps[sleeps.length - 1];
    const links = store.listHospitalLinksForPatient(userId, true);

    const { latitude, longitude, accuracyMeters, note, symptoms } = parsed.data;
    const hasCoords = latitude !== undefined && longitude !== undefined;
    const vitalsBits: string[] = [];
    const vitalsBitsAr: string[] = [];
    if (latestReading?.bpSystolic && latestReading?.bpDiastolic) {
      vitalsBits.push(`BP ${latestReading.bpSystolic}/${latestReading.bpDiastolic}`);
      vitalsBitsAr.push(`ضغط الدم ${latestReading.bpSystolic}/${latestReading.bpDiastolic}`);
    }
    if (latestReading?.bpm || latestReading?.restingBpm) {
      const bpm = latestReading.bpm ?? latestReading.restingBpm;
      vitalsBits.push(`HR ${bpm} bpm`);
      vitalsBitsAr.push(`النبض ${bpm} نبضة/دقيقة`);
    }
    if (latestReading?.glucoseMgDl !== undefined) {
      vitalsBits.push(`Glucose ${latestReading.glucoseMgDl} mg/dL`);
      vitalsBitsAr.push(`سكر الدم ${latestReading.glucoseMgDl} ملغم/ديسيلتر`);
    }
    if (latestReading?.spo2 !== undefined) {
      vitalsBits.push(`SpO2 ${latestReading.spo2}%`);
      vitalsBitsAr.push(`تشبع الأكسجين ${latestReading.spo2}%`);
    }
    if (latestSleep) {
      const sleepHours = (latestSleep.durationMinutes / 60).toFixed(1);
      vitalsBits.push(`Last sleep ${sleepHours}h`);
      vitalsBitsAr.push(`مدة النوم الأخيرة ${sleepHours} ساعة`);
    }

    const details: string[] = [];
    const detailsAr: string[] = [];
    if (vitalsBits.length > 0) details.push(`Vitals: ${vitalsBits.join(', ')}`);
    if (vitalsBitsAr.length > 0) detailsAr.push(`المؤشرات الحيوية: ${vitalsBitsAr.join('، ')}`);
    if (symptoms?.length) {
      details.push(`Symptoms: ${symptoms.join(', ')}`);
      detailsAr.push(`الأعراض: ${symptoms.join('، ')}`);
    }
    if (note) {
      details.push(`Note: ${note}`);
      detailsAr.push(`ملاحظة: ${note}`);
    }
    if (hasCoords) {
      details.push(`Location: https://maps.google.com/?q=${latitude},${longitude}`);
      detailsAr.push(`الموقع: https://maps.google.com/?q=${latitude},${longitude}`);
    }

    const sosId = randomUUID();
    const alertId = randomUUID();
    const createdAt = new Date().toISOString();
    const message = `SOS EMERGENCY triggered by ${profile.name}${profile.mrn ? ` (${profile.mrn})` : ''}.${details.length ? ` ${details.join(' | ')}` : ''}`;
    const messageAr = `تم تفعيل نداء الطوارئ SOS بواسطة ${profile.name}${profile.mrn ? ` (رقم الملف ${profile.mrn})` : ''}.${detailsAr.length ? ` ${detailsAr.join(' | ')}` : ''}`;

    const alert: Alert = {
      id: alertId,
      userId,
      level: 'emergency',
      type: 'emergency',
      triggerSource: 'manual_sos_button',
      message,
      messageAr,
      channels: ['push'],
      hospitalNotified: false,
      familyNotified: false,
      createdAt,
    };

    const allDeliveries: ChannelDispatchResult[] = [];
    let wsRecipientsCount = 0;
    let hospitalWhatsappSent = false;

    if (features.hospitalSharing) {
      for (const link of links) {
        const roomRecipients =
          emitHospitalSos?.(link.hospitalId, {
            sosId,
            userId,
            alert,
            location: hasCoords
              ? { latitude, longitude, accuracyMeters }
              : undefined,
            createdAt,
          }) ?? 0;
        wsRecipientsCount += roomRecipients;

        const hospital = store.getHospital(link.hospitalId);
        if (features.hospitalAlertsWhatsapp && hospital?.contactWhatsapp) {
          const hospDelivery = await sendWhatsAppMessage(
            hospital.contactWhatsapp,
            `🚨 DHT HOSPITAL SOS: ${message}`,
            { recipientName: hospital.name, userId, alertId, familyContact: false }
          );
          allDeliveries.push(hospDelivery);
          if (hospDelivery.delivered) {
            hospitalWhatsappSent = true;
          }
        }
      }
    }

    const familyDeliveries = await notifyFamilyContacts(profile.emergencyContacts, alert, {
      whatsappEnabled: features.familyAlertsWhatsapp,
      emailEnabled: features.familyAlertsEmail,
    });
    allDeliveries.push(...familyDeliveries);

    const sentChannels = new Set<NotificationChannel>();
    for (const d of allDeliveries) {
      if (d.delivered) {
        sentChannels.add(d.channel);
      }
    }
    for (const ch of sentChannels) {
      if (!alert.channels.includes(ch)) alert.channels.push(ch);
    }

    alert.familyNotified = familyDeliveries.some((d) => d.delivered);
    if (alert.familyNotified) {
      alert.familyNotifiedAt = createdAt;
      alert.familyNotifiedBy = 'Auto SOS';
    }
    alert.hospitalNotified = wsRecipientsCount > 0 || hospitalWhatsappSent;

    const publicDeliveries = allDeliveries.map(toNotificationDeliveryResult);

    store.runInTransaction(() => {
      store.addAlert(alert);
      store.addSosEvent({
        id: sosId,
        userId,
        alertId,
        latitude,
        longitude,
        accuracyMeters,
        note,
        symptoms,
        hospitalNotified: alert.hospitalNotified,
        wsRecipientsCount,
        deliveries: publicDeliveries,
        createdAt,
      });
    });

    emitPatientUpdated?.(userId, 'sos');

    const response: SosDispatchResponse = {
      sosId,
      alert,
      hospitalNotified: alert.hospitalNotified,
      wsRecipientsCount,
      deliveries: publicDeliveries,
      createdAt,
    };

    res.status(201).json(response);
  });

  return router;
}
