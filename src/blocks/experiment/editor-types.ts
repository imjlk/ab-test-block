import type {
	VariantKey,
	WinnerReasonCode,
	WinnerLifecycleState,
} from '../../types';

export type BlockRecord = {
	clientId: string;
	attributes: Record< string, unknown > & {
		lock?: {
			move?: boolean;
			remove?: boolean;
		};
		variantKey?: VariantKey;
		variantLabel?: string;
	};
	innerBlocks?: BlockRecord[];
	name?: string;
};

export type WinnerPreviewState = {
	source:
		| 'automatic-candidate'
		| 'automatic-winner-locked'
		| 'manual-winner'
		| 'no-winner'
		| 'off';
	reasonCode: WinnerReasonCode;
	status: WinnerLifecycleState | 'manual' | 'off';
	variant?: VariantKey;
};

export type VariantStructureIssue = {
	fallbackVariant?: VariantKey;
	missingVariantKeys: VariantKey[];
};

export type SelectedCtaTarget = {
	blockName: string;
	className?: string;
	clientId: string;
	label: string;
	variantClientId: string;
	variantKey: VariantKey;
};

export type WinnerThresholdProgress = {
	variantKey: VariantKey;
	impressions: number;
	successes: number;
	rate: number | null;
	eligible: boolean;
};

export type VariantStructureMismatchReason =
	| 'extra-block'
	| 'missing-block'
	| 'nested-structure-mismatch'
	| 'reordered-block';

export type VariantStructureStatus = {
	variantKey: VariantKey;
	matches: boolean;
	reasons: VariantStructureMismatchReason[];
};

export type VariantStructureSyncFeedback = {
	kind: 'success' | 'warning';
	message: string;
};

export type VariantStructureSyncResult = {
	blocks: BlockRecord[];
	changed: boolean;
	reasons: VariantStructureMismatchReason[];
};

export type StarterTemplateId =
	| 'demo'
	| 'download'
	| 'newsletter'
	| 'headline-body-button'
	| 'hero-cta'
	| 'pricing-offer';

export type StarterTemplateOption = {
	description: string;
	id: StarterTemplateId;
	label: string;
};

type VariantCompareFieldKey = 'cta' | 'relevance' | 'structure' | 'weight';

export type VariantCompareField = {
	badges?: string[];
	baselineText?: string;
	key: VariantCompareFieldKey;
	label: string;
	listValues?: string[];
	valueText?: string;
};

export type VariantCompareCard = {
	badges: string[];
	fields: VariantCompareField[];
	isBaseline: boolean;
	matchesBaseline: boolean;
	variantKey: VariantKey;
};

export type VariantCompareSummary = {
	ctaText: string;
	relevanceBadges: string[];
	structureSummary: string[];
	variantKey: VariantKey;
	weightText: string;
};

export type VariantCtaAnalysis = {
	explicitLabel?: string;
	fallbackLabels: string[];
	status: 'explicit' | 'fallback' | 'none';
};
