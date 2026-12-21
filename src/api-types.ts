import { tags } from 'typia';

import type {
	AssignmentSource,
	AutomaticMetric,
	EventType,
	AbTestStatsResponse,
	VariantCount,
	VariantKey,
	WinnerReasonCode,
	WinnerLifecycleState,
} from './types';

export interface AbTestBlockStatsRow {
	postId: number & tags.Type< 'uint32' >;
	blockInstanceId: string & tags.MinLength< 8 > & tags.MaxLength< 64 >;
	experimentId: string & tags.MinLength< 1 > & tags.MaxLength< 191 >;
	variantKey: VariantKey;
	eventType: EventType;
	eventDate: string & tags.MinLength< 10 > & tags.MaxLength< 10 >;
	eventCount: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
}

export interface AbTestBlockVariantAggregate {
	randomized?: number & tags.Type< 'uint32' >;
	conversions?: number & tags.Type< 'uint32' >;
	variant: VariantKey;
	impressions: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	clicks: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	activeDays: number & tags.Type< 'uint32' >;
	ctr?: number & tags.Minimum< 0 > & tags.Maximum< 1 >;
}

export interface AbTestBlockRecordEventRequest {
	postId: number & tags.Type< 'uint32' >;
	blockInstanceId: string & tags.MinLength< 8 > & tags.MaxLength< 64 >;
	experimentId: string & tags.MinLength< 1 > & tags.MaxLength< 191 >;
	publicWriteToken: string & tags.MinLength< 1 > & tags.MaxLength< 512 >;
	variantCount: VariantCount;
	variant: VariantKey;
	eventType: EventType;
	evaluationWindowDays: number &
		tags.Minimum< 1 > &
		tags.Maximum< 365 > &
		tags.Type< 'uint32' >;
	includeImpression?: boolean;
	conversionId?: string & tags.Pattern< '^[a-f0-9]{32}$' >;
	goalKey?: string & tags.MaxLength< 48 >;
	preview?: boolean & tags.Default< false >;
	source?: AssignmentSource;
	timestamp: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
}

export interface AbTestBlockRecordEventResponse {
	accepted: boolean;
	counted: boolean;
	impressionIncluded?: boolean;
	postId: number & tags.Type< 'uint32' >;
	blockInstanceId: string & tags.MinLength< 8 > & tags.MaxLength< 64 >;
	experimentId: string & tags.MinLength< 1 > & tags.MaxLength< 191 >;
	variant: VariantKey;
	eventType: EventType;
	stats?: AbTestStatsResponse;
	winnerStatus?: WinnerLifecycleState;
	winner?: VariantKey;
}

export interface AbTestBlockReevaluateRequest {
	minimumConversionsPerVariant?: number & tags.Type< 'uint32' >;
	postId: number & tags.Type< 'uint32' >;
	blockInstanceId: string & tags.MinLength< 8 > & tags.MaxLength< 64 >;
	experimentId: string & tags.MinLength< 1 > & tags.MaxLength< 191 >;
	variantCount: VariantCount;
	metric: AutomaticMetric;
	minimumImpressionsPerVariant: number &
		tags.Minimum< 0 > &
		tags.Type< 'uint32' >;
	minimumClicksPerVariant: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	evaluationWindowDays: number &
		tags.Minimum< 1 > &
		tags.Maximum< 365 > &
		tags.Type< 'uint32' >;
	minimumActiveDays?: number &
		tags.Minimum< 1 > &
		tags.Maximum< 365 > &
		tags.Type< 'uint32' >;
	lockWinnerAfterSelection: boolean;
}

export interface AbTestBlockStatsRequest {
	postId: number & tags.Type< 'uint32' >;
	blockInstanceId: string & tags.MinLength< 8 > & tags.MaxLength< 64 >;
	experimentId: string & tags.MinLength< 1 > & tags.MaxLength< 191 >;
	variantCount: VariantCount;
	evaluationWindowDays: number &
		tags.Minimum< 1 > &
		tags.Maximum< 365 > &
		tags.Type< 'uint32' >;
}

export interface AbTestAssignRequest {
	postId: number & tags.Type< 'uint32' > & tags.Minimum< 1 >;
	blockInstanceId: string & tags.MinLength< 8 > & tags.MaxLength< 64 >;
	experimentId: string & tags.MinLength< 1 > & tags.MaxLength< 191 >;
	revision: string & tags.MinLength< 16 > & tags.MaxLength< 16 >;
	preview?: VariantKey;
	utmSource?: string & tags.MaxLength< 80 >;
	referrerHost?: string & tags.MaxLength< 253 >;
}

export interface AbTestAssignResponse {
	variant: VariantKey;
	source: AssignmentSource;
	tracking: boolean;
	publicWriteToken?: string;
	stickyCookieTtlDays?: number;
	label?: string;
	winner?: VariantKey;
	winnerStatus: WinnerLifecycleState;
}

export interface AbTestDailyCounts {
	conversions?: number & tags.Type< 'uint32' >;
	date: string & tags.MinLength< 10 > & tags.MaxLength< 10 >;
	variantKey: VariantKey;
	impressions: number & tags.Type< 'uint32' >;
	clicks: number & tags.Type< 'uint32' >;
}

export interface AbTestRateInterval {
	variantKey: VariantKey;
	activeDays: number & tags.Type< 'uint32' >;
	lower?: number & tags.Minimum< 0 > & tags.Maximum< 1 >;
	upper?: number & tags.Minimum< 0 > & tags.Maximum< 1 >;
}

export interface ProductSales {
	variant: VariantKey;
	currency: string;
	orders: number & tags.Type< 'uint32' >;
	revenue: number & tags.Minimum< 0 >;
}

export interface AbTestReport {
	allocation?: {
		status: 'balanced' | 'pending' | 'mismatch';
		samples: Array< {
			variant: VariantKey;
			expected: number;
			observed: number;
		} >;
	};
	metric?: AutomaticMetric;
	productId?: number & tags.Type< 'uint32' >;
	sales?: ProductSales[];
	goalKey?: string;
	through: string & tags.MinLength< 10 > & tags.MaxLength< 10 >;
	daily: AbTestDailyCounts[];
	intervals: AbTestRateInterval[];
	reasonCode: WinnerReasonCode;
	candidate?: VariantKey;
	minimumActiveDays: number & tags.Type< 'uint32' >;
}

export interface AbTestBlockStatsResponse extends AbTestStatsResponse {
	report?: AbTestReport;
}

export interface AbTestBlockReevaluateResponse {
	status: WinnerLifecycleState;
	metric: AutomaticMetric;
	reasonCode: WinnerReasonCode;
	winner?: VariantKey;
	evaluatedAt: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	lockedAt?: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	variants: AbTestBlockVariantAggregate[];
	stats: AbTestBlockStatsResponse;
}

export interface AbTestRunsRequest {
	before: number & tags.Type< 'uint32' >;
}

export interface ExperimentRun {
	deviceTarget?: 'mobile' | 'desktop' | 'all';
	loginTarget?: 'guest' | 'member' | 'all';
	utmSource?: string;
	referrerHost?: string;
	productId?: number & tags.Type< 'uint32' >;
	sales?: ProductSales[];
	metric?: AutomaticMetric;
	postId: number & tags.Type< 'uint32' >;
	title: string;
	editUrl: string;
	experimentId: string;
	experimentLabel: string;
	blockInstanceId: string;
	status: 'running' | 'paused' | 'scheduled' | 'ended' | 'draft' | 'archived';
	startUTC: string;
	endUTC: string;
	archivedAt: number & tags.Type< 'uint32' >;
	goalKey: string;
	winner: string;
	variants: Array< {
		variant: VariantKey;
		impressions: number & tags.Type< 'uint32' >;
		clicks: number & tags.Type< 'uint32' >;
		conversions: number & tags.Type< 'uint32' >;
	} >;
}

export interface AbTestRunsResponse {
	before: number & tags.Type< 'uint32' >;
	runs: ExperimentRun[];
}
