import type { AbTestBlockRecordEventRequest } from '../src/api-types';

export function conversionId(): string;
export function resumeConversions( endpoint: string, goal: string ): void;
export function sendConversion(
	endpoint: string,
	payload: AbTestBlockRecordEventRequest
): Promise< unknown >;
