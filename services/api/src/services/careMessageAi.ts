import type { CareMessage, UserProfile } from '@dht/types';
import { env } from '../config/env';
import type { SqliteStore } from '../store/sqliteStore';

export interface DraftCareMessageParams {
  store: SqliteStore;
  hospitalId: string;
  patientId: string;
  profile: UserProfile;
  clinicianName: string;
  staffRole: string;
  instruction?: string;
  locale: 'en' | 'ar';
}

export interface DraftCareMessageResult {
  suggestion: string;
  liveAi: boolean;
  modelUsed: string;
}

function messagesForPrompt(messages: CareMessage[]) {
  return messages.slice(-20).map((message) => ({
    sender_role: message.senderRole,
    sender_name: message.senderName,
    content: message.content,
    created_at: message.createdAt,
  }));
}

function offlineDraft(params: DraftCareMessageParams, latestPatientMessage: string): string {
  const { locale, instruction } = params;
  const hospitalName = params.store.getHospital(params.hospitalId)?.name || 'Care Team';
  const isAr = locale === 'ar';

  let suggestion: string;
  if (isAr) {
    suggestion = latestPatientMessage
      ? `شكراً لتواصلك مع فريق ${hospitalName}. اطّلعنا على رسالتك وسنراجع حالتك ونعود إليك في أقرب وقت. إذا شعرت بألم في الصدر أو ضيق نفس أو دوخة شديدة، يرجى استخدام زر الطوارئ فوراً أو الاتصال بالطوارئ.`
      : `مرحباً، هنا فريق ${hospitalName}. كيف تشعر اليوم؟ يمكنك مشاركة آخر قراءة ضغط أو سكر لديك لنراجعها معك.`;
    if (instruction?.trim()) suggestion += ` ملاحظة الفريق: ${instruction.trim()}`;
  } else {
    suggestion = latestPatientMessage
      ? `Thank you for updating the ${hospitalName} care team. We have reviewed your message and will follow up shortly. If you develop chest pain, severe shortness of breath, or worsening dizziness, please use the SOS button or call emergency services immediately.`
      : `Hello from the ${hospitalName} care team. How are you feeling today? You can share your latest blood pressure or glucose reading so we can review it with you.`;
    if (instruction?.trim()) suggestion += ` Team note: ${instruction.trim()}`;
  }
  return suggestion;
}

/**
 * Produces a doctor-reviewable reply for the care-message thread. This function
 * never sends the message; the clinician edits and sends it explicitly.
 */
export async function draftCareMessage(
  params: DraftCareMessageParams
): Promise<DraftCareMessageResult> {
  const messages = params.store.listCareMessagesForHospitalPatient(
    params.hospitalId,
    params.patientId,
    20
  );
  const latestPatientMessage =
    [...messages].reverse().find((message) => message.senderRole === 'patient')?.content ?? '';
  const hospitalName =
    params.store.getHospital(params.hospitalId)?.name || 'DHT Partner Hospital';

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (env.aiInternalKey) {
      headers['X-Internal-Key'] = env.aiInternalKey;
    }

    const res = await fetch(`${env.aiServiceUrl}/insights/care-message-draft`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        hospital_name: hospitalName,
        clinician_name: params.clinicianName,
        staff_role: params.staffRole,
        locale: params.locale,
        instruction: params.instruction,
        patient: {
          user_id: params.profile.id,
          name: params.profile.name,
          nameAr: params.profile.nameAr,
          age: params.profile.age,
          conditions: params.profile.conditions,
          medications: params.profile.medications.map((m) => `${m.name} ${m.dosage}`),
        },
        messages: messagesForPrompt(messages),
      }),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        suggestion?: string;
        live_ai?: boolean;
        model_used?: string;
      };
      const suggestion = typeof json.suggestion === 'string' ? json.suggestion.trim() : '';
      if (suggestion) {
        return {
          suggestion,
          liveAi: Boolean(json.live_ai),
          modelUsed: json.model_used || (json.live_ai ? 'gemini-3.5-flash' : 'Local fallback'),
        };
      }
    }
  } catch {
    // Fall through to the deterministic clinical fallback.
  }

  return {
    suggestion: offlineDraft(params, latestPatientMessage),
    liveAi: false,
    modelUsed:
      params.locale === 'ar'
        ? 'المحرك السريري المحلي (غير متصل)'
        : 'DHT Local Clinical Engine (Offline Fallback)',
  };
}
