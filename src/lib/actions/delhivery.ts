'use server';

import { requireAuthenticatedUser } from '@/lib/auth/session';
import {
  getDelhiveryTrackUrl,
  parseDelhiveryApiResponse,
  type DelhiveryTrackingSummary,
} from '@/lib/tracking/delhivery';
import type { BusinessProfile } from '@/types/database';

export interface DelhiveryTrackActionResult {
  hasToken: boolean;
  trackUrl: string;
  data?: DelhiveryTrackingSummary;
  error?: string;
}

export async function trackDelhiveryAwbAction(
  rawAwb: string
): Promise<DelhiveryTrackActionResult> {
  const awb = rawAwb.trim();
  const trackUrl = getDelhiveryTrackUrl(awb);

  if (!awb) {
    return { hasToken: false, trackUrl, error: 'Please enter a valid Delhivery AWB number.' };
  }

  const { db, user } = await requireAuthenticatedUser();
  if (!user) {
    return { hasToken: false, trackUrl, error: 'Unauthorized' };
  }

  const profile = await db
    .collection<BusinessProfile>('profiles')
    .findOne({ id: user.id }, { projection: { _id: 0, delhivery_api_token: 1 } });

  const token =
    profile?.delhivery_api_token?.trim() ||
    process.env.DELHIVERY_API_TOKEN?.trim() ||
    '';

  if (!token) {
    return {
      hasToken: false,
      trackUrl,
      error:
        'No Delhivery API token configured yet. Use "Open Live Tracking on Delhivery.com" below, or add your token in Business Settings.',
    };
  }

  try {
    const endpoint = `https://track.delhivery.com/api/v1/packages/json/?waybill=${encodeURIComponent(
      awb
    )}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Token ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      return {
        hasToken: true,
        trackUrl,
        error: `Delhivery API returned HTTP ${res.status}. Verify your token in Business Settings or open the public Delhivery link below.`,
      };
    }

    const json = await res.json();
    const parsed = parseDelhiveryApiResponse(awb, json);
    if (parsed.error) {
      return { hasToken: true, trackUrl, error: parsed.error };
    }

    return { hasToken: true, trackUrl, data: parsed.data };
  } catch (err) {
    return {
      hasToken: true,
      trackUrl,
      error:
        err instanceof Error
          ? `Delhivery API request failed: ${err.message}`
          : 'Unable to reach Delhivery API.',
    };
  }
}
