// Apple's own subject cut-out (ios/CutOutModule.swift). Null where there is no native module (browser preview, tests).
import { requireOptionalNativeModule } from 'expo';

/** A grey PNG the size of the photo, white where the subject is; null when there is no subject or iOS is older than 17. */
type Native = { subject(uri: string): Promise<string | null> };

export const CutOut = requireOptionalNativeModule<Native>('CutOut');
