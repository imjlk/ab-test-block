import { tags } from 'typia';

export type VariantKey = 'a' | 'b' | 'c';
export type VariantCount = 2 | 3;
export type WinnerMode = 'off' | 'manual' | 'automatic';
export type AutomaticMetric = 'ctr' | 'conversion';
export type EventType = 'impression' | 'click' | 'conversion';
export type StickyScope = 'instance' | 'experiment';
export type FrontRenderMode = 'dom-prune' | 'css-hide' | 'cache';
export type RunState = 'running' | 'paused' | 'ended';
export type WinnerReasonCode =
	| 'off'
	| 'manual'
	| 'locked'
	| 'candidate'
	| 'minimum-days'
	| 'allocation'
	| 'overlap'
	| 'invalid-data'
	| 'thresholds-not-met'
	| 'tie'
	| 'insufficient-data';
export type AssignmentSource =
	| 'query-preview'
	| 'locked-winner'
	| 'manual-winner'
	| 'automatic-winner'
	| 'sticky'
	| 'weighted-random';
export type WinnerLifecycleState = 'no-winner' | 'candidate' | 'winner-locked';
export type BrowserLayerEventName =
	| 'abtest:assigned'
	| 'abtest:impression'
	| 'abtest:click'
	| 'abtest:conversion'
	| 'abtest:winner_applied'
	| 'abtest:winner_changed'
	| 'abtest:stats';

export interface AbTestTrafficWeights {
	a: number & tags.Minimum< 0 > & tags.Maximum< 100 >;
	b: number & tags.Minimum< 0 > & tags.Maximum< 100 >;
	c?: number & tags.Minimum< 0 > & tags.Maximum< 100 >;
}

export interface AbTestExperimentAttributes {
	experimentId: string &
		tags.MinLength< 1 > &
		tags.MaxLength< 191 > &
		tags.Default< 'experiment' >;
	experimentLabel: string &
		tags.MinLength< 1 > &
		tags.MaxLength< 120 > &
		tags.Default< 'Experiment' >;
	variantCount: VariantCount & tags.Default< 2 >;
	weights: AbTestTrafficWeights;
	previewQueryKey: string &
		tags.MinLength< 1 > &
		tags.MaxLength< 50 > &
		tags.Default< 'abtest' >;
	frontRenderMode: FrontRenderMode & tags.Default< 'dom-prune' >;
	deviceTarget: ( 'all' | 'mobile' | 'desktop' ) & tags.Default< 'all' >;
	loginTarget: ( 'all' | 'member' | 'guest' ) & tags.Default< 'all' >;
	utmSource?: string & tags.MaxLength< 80 >;
	referrerHost?: string & tags.MaxLength< 253 >;
	productId?: number & tags.Type< 'uint32' >;
	minimumConversionsPerVariant: number &
		tags.Minimum< 0 > &
		tags.Type< 'uint32' > &
		tags.Default< 1 >;
	runState: RunState & tags.Default< 'running' >;
	startUTC?: string & tags.MaxLength< 16 >;
	endUTC?: string & tags.MaxLength< 16 >;
	goalKey?: string & tags.MaxLength< 48 >;
	showRuntimeLabel: boolean & tags.Default< false >;
	stickyAssignment: boolean & tags.Default< true >;
	stickyScope: StickyScope & tags.Default< 'instance' >;
	winnerMode: WinnerMode & tags.Default< 'off' >;
	manualWinner?: VariantKey;
	automaticMetric: AutomaticMetric & tags.Default< 'ctr' >;
	minimumImpressionsPerVariant: number &
		tags.Minimum< 0 > &
		tags.Type< 'uint32' > &
		tags.Default< 100 >;
	minimumClicksPerVariant: number &
		tags.Minimum< 0 > &
		tags.Type< 'uint32' > &
		tags.Default< 1 >;
	evaluationWindowDays: number &
		tags.Minimum< 1 > &
		tags.Maximum< 365 > &
		tags.Type< 'uint32' > &
		tags.Default< 14 >;
	minimumActiveDays: number &
		tags.Minimum< 1 > &
		tags.Maximum< 365 > &
		tags.Type< 'uint32' > &
		tags.Default< 3 >;
	lockWinnerAfterSelection: boolean & tags.Default< true >;
	trackImpressions: boolean & tags.Default< true >;
	trackClicks: boolean & tags.Default< true >;
	shareStats: boolean & tags.Default< false >;
	emitBrowserEvents: boolean & tags.Default< true >;
	emitKexpLayer: boolean & tags.Default< false >;
	emitDataLayer: boolean & tags.Default< false >;
	emitClarityHook: boolean & tags.Default< false >;
	blockInstanceId: string & tags.MinLength< 8 > & tags.MaxLength< 64 >;
}

export interface AbTestVariantAttributes {
	variantKey: VariantKey & tags.Default< 'a' >;
	variantLabel: string &
		tags.MinLength< 1 > &
		tags.MaxLength< 40 > &
		tags.Default< 'Variant A' >;
}

export interface AbTestVariantStatsSnapshot {
	variantKey: VariantKey;
	impressions: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	clicks: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	ctr?: number & tags.Minimum< 0 > & tags.Maximum< 1 >;
}

export interface AbTestWinnerEvaluationSnapshot {
	status: WinnerLifecycleState;
	metric: AutomaticMetric;
	reasonCode: WinnerReasonCode;
	winner?: VariantKey;
	evaluatedAt?: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	lockedAt?: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	windowDays: number &
		tags.Minimum< 1 > &
		tags.Maximum< 365 > &
		tags.Type< 'uint32' >;
	variants: AbTestVariantStatsSnapshot[];
}

export interface AbTestStatsScopeSnapshot {
	experimentId: string & tags.MinLength< 1 > & tags.MaxLength< 191 >;
	variantCount: VariantCount;
	variants: AbTestVariantStatsSnapshot[];
	postId?: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	blockInstanceId?: string & tags.MinLength< 8 > & tags.MaxLength< 64 >;
	postCount?: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	blockInstanceCount?: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	updatedAt?: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
}

export interface AbTestStatsResponse {
	instance: AbTestStatsScopeSnapshot;
	experiment: AbTestStatsScopeSnapshot;
}

export interface AbTestRuntimeConfiguration {
	postId: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	blockInstanceId: string & tags.MinLength< 8 > & tags.MaxLength< 64 >;
	experimentId: string & tags.MinLength< 1 > & tags.MaxLength< 191 >;
	variantCount: VariantCount;
	weights: AbTestTrafficWeights;
	stickyAssignment: boolean;
	stickyScope: StickyScope;
	frontRenderMode: FrontRenderMode;
	showRuntimeLabel: boolean;
	previewQueryKey: string & tags.MinLength< 1 > & tags.MaxLength< 50 >;
	winnerMode: WinnerMode;
	manualWinner?: VariantKey;
	automaticMetric: AutomaticMetric;
	minimumImpressionsPerVariant: number &
		tags.Minimum< 0 > &
		tags.Type< 'uint32' >;
	minimumClicksPerVariant: number & tags.Minimum< 0 > & tags.Type< 'uint32' >;
	evaluationWindowDays: number &
		tags.Minimum< 1 > &
		tags.Maximum< 365 > &
		tags.Type< 'uint32' >;
	lockWinnerAfterSelection: boolean;
	trackImpressions: boolean;
	trackClicks: boolean;
	emitBrowserEvents: boolean;
	emitKexpLayer: boolean;
	emitDataLayer: boolean;
	emitClarityHook: boolean;
}

export interface AbTestViewContext extends AbTestRuntimeConfiguration {
	initialError?: string;
	goalKey?: string;
	assignmentUrl?: string;
	utmSource?: string;
	referrerHost?: string;
	revision?: string;
	postId: number;
	publicWriteToken?: string;
	eventUrl: string;
	isPreview?: boolean;
	resolvedSource?: AssignmentSource;
	resolvedVariant?: VariantKey;
	stickyCookieName?: string;
	stickyCookieTtlDays?: number;
	stickyStorageKey?: string;
	variantKeys: VariantKey[];
	winnerEvaluation: AbTestWinnerEvaluationSnapshot;
}

export interface AbTestBrowserEventPayload {
	postId: number;
	blockInstanceId: string;
	experimentId: string;
	variant: VariantKey;
	variantCount: VariantCount;
	weights: AbTestTrafficWeights;
	source: AssignmentSource;
	winnerMode: WinnerMode;
	winner?: VariantKey;
	preview: boolean;
	eventType?: EventType;
	timestamp: number;
}

export interface AbTestBrowserStatsPayload extends AbTestBrowserEventPayload {
	stats: AbTestStatsResponse;
}
