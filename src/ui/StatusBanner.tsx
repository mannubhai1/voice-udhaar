import { Label } from './Bilingual';
import type { MicNotice } from '../hooks/useVoiceUdhaar';

export const KEY_NOT_SET = 'key not set';

export interface FeatureStatus {
  name: string;
  available: boolean;
  /** "key not set" when the optional variable is empty or missing, otherwise "available". */
  message: string;
}

function readEnv(): Record<string, unknown> {
  try {
    return (import.meta.env ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * Reports whether an optional feature's env variable is set.
 * Never throws; an empty, whitespace-only or missing value gives "key not set".
 * `env` is injectable for tests.
 */
export function featureAvailable(
  name: string,
  env?: Record<string, unknown>,
): FeatureStatus {
  let value: unknown;
  try {
    value = (env ?? readEnv())[name];
  } catch {
    value = undefined;
  }
  const available = typeof value === 'string' && value.trim().length > 0;
  return { name, available, message: available ? 'available' : KEY_NOT_SET };
}

export const MIC_NOTICE_TEXT: Record<MicNotice, { en: string }> = {
  unsupported: {
    en: 'Voice is not supported in this browser, please type below',
  },
  'permission-denied': {
    en: 'Microphone permission denied, please type below',
  },
  'insecure-context': {
    en: 'Microphone requires HTTPS or localhost',
  },
};

export const NO_ENGLISH_VOICE_TEXT = {
  en: 'No English voice found — replies shown as text',
};

export function StatusBanner({
  micNotice = null,
  noEnglishVoice = false,
}: { micNotice?: MicNotice | null; noEnglishVoice?: boolean } = {}) {
  return (
    <>
      {micNotice && (
        <div role="alert" className="warning mic-notice">
          <Label en={MIC_NOTICE_TEXT[micNotice].en} />
        </div>
      )}
      {noEnglishVoice && (
        <div role="status" className="warning no-english-voice">
          <Label en={NO_ENGLISH_VOICE_TEXT.en} />
        </div>
      )}
    </>
  );
}
