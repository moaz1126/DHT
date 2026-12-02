import { NextResponse } from 'next/server';
import type { ClinicalReport } from '@dht/types';
import { extractApiErrorMessage } from '@/lib/apiClient';
import { buildLocalClinicalReport, type ExtendedPatient } from '@/lib/demoData';

function extractHospitalIdFromJwt(authHeader: string): string | undefined {
  try {
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const parts = token.split('.');
    if (parts.length < 2) return undefined;
    const decoded = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as { hospitalId?: unknown };
    return typeof parsed.hospitalId === 'string' && parsed.hospitalId.trim()
      ? parsed.hospitalId.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

export async function POST(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !/^Bearer\s+\S+/i.test(authHeader)) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  let body: {
    hospitalId?: string;
    patientId?: string;
    patient?: ExtendedPatient;
    staffName?: string;
    scope?: ClinicalReport['scope'];
    locale?: 'en' | 'ar';
  };

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const patient = body.patient;
  const patientId = body.patientId?.trim() || patient?.userId?.trim();
  const hospitalId = body.hospitalId?.trim() || extractHospitalIdFromJwt(authHeader);
  const staffName = body.staffName?.trim() || 'Attending Physician';
  const scope: ClinicalReport['scope'] =
    body.scope === 'executive' || body.scope === 'ramadan_nutrition' ? body.scope : 'full';
  const locale: 'en' | 'ar' = body.locale === 'ar' ? 'ar' : 'en';

  if (!hospitalId || !patientId) {
    return NextResponse.json(
      { error: 'hospitalId and patientId are required' },
      { status: 400 }
    );
  }

  const apiUrl =
    process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);

    const apiRes = await fetch(
      `${apiUrl}/api/hospitals/${encodeURIComponent(hospitalId)}/patients/${encodeURIComponent(patientId)}/report`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          scope,
          locale,
          generatedBy: staffName,
        }),
        signal: controller.signal,
      }
    );

    clearTimeout(timeout);
    const payload = await apiRes.json().catch(() => null);

    if (apiRes.status >= 400 && apiRes.status < 500) {
      return NextResponse.json(
        { error: extractApiErrorMessage(payload, `Request rejected (${apiRes.status})`) },
        { status: apiRes.status }
      );
    }

    if (apiRes.ok && payload && typeof payload === 'object' && 'report' in payload) {
      const typed = payload as { report: ClinicalReport; liveAi?: boolean };
      return NextResponse.json({
        report: typed.report,
        liveAi: Boolean(typed.liveAi),
        fallbackUsed: false,
      });
    }

    // Backend 5xx: fall back explicitly only if patient telemetry was provided
    if (patient && patient.userId) {
      const sanitizedPatient: ExtendedPatient = {
        ...patient,
        timeline: (patient.timeline ?? []).filter((pt) => Boolean(pt.timestamp || pt.day)),
      };
      const fallbackReport = buildLocalClinicalReport(sanitizedPatient, staffName, scope, locale);
      return NextResponse.json({
        report: fallbackReport,
        liveAi: false,
        fallbackUsed: true,
        warning: extractApiErrorMessage(
          payload,
          locale === 'ar'
            ? 'تعذر الاتصال بخدمة التقارير السريرية — تم إعداد التقرير محلياً من القياسات.'
            : 'Hospital report service error — local telemetry synthesis used.'
        ),
      });
    }

    return NextResponse.json(
      { error: extractApiErrorMessage(payload, 'Hospital report API returned an error') },
      { status: 502 }
    );
  } catch {
    if (patient && patient.userId) {
      const sanitizedPatient: ExtendedPatient = {
        ...patient,
        timeline: (patient.timeline ?? []).filter((pt) => Boolean(pt.timestamp || pt.day)),
      };
      const fallbackReport = buildLocalClinicalReport(sanitizedPatient, staffName, scope, locale);
      return NextResponse.json({
        report: fallbackReport,
        liveAi: false,
        fallbackUsed: true,
        warning:
          locale === 'ar'
            ? 'خادم المستشفى غير متاح — تم إعداد التقرير محلياً من القياسات.'
            : 'Hospital API unreachable — local telemetry synthesis used.',
      });
    }

    return NextResponse.json(
      { error: 'Hospital report API is unreachable' },
      { status: 502 }
    );
  }
}
