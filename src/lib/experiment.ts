import type {
	AbTestExperimentAttributes,
	AbTestTrafficWeights,
	AbTestWinnerEvaluationSnapshot,
	VariantCount,
	VariantKey,
	WinnerLifecycleState,
	WinnerMode,
} from '../types';
import {
	createDefaultVariantAttributes,
	createDefaultWinnerSnapshot,
	DEFAULT_EXPERIMENT_ATTRIBUTES,
	DEFAULT_EXPERIMENT_LABEL,
} from './defaults';
import {
	generateBlockInstanceId,
	generateExperimentId,
	isVariantKey,
} from './ids';

export const VARIANT_KEYS: VariantKey[] = [ 'a', 'b', 'c' ];

export function getVariantKeys( variantCount: VariantCount ): VariantKey[] {
	return VARIANT_KEYS.slice( 0, variantCount );
}

export function getVariantLabel( variantKey: VariantKey ): string {
	return createDefaultVariantAttributes( variantKey ).variantLabel;
}

export function clampWeight( value: number ): number {
	if ( Number.isNaN( value ) ) {
		return 0;
	}

	return Math.max( 0, Math.min( 100, Math.round( value ) ) );
}

export function sumWeights(
	weights: Partial< AbTestTrafficWeights >,
	variantCount: VariantCount
): number {
	return getVariantKeys( variantCount ).reduce(
		( total, key ) => total + clampWeight( Number( weights[ key ] ?? 0 ) ),
		0
	);
}

export function equalizeWeights(
	variantCount: VariantCount
): AbTestTrafficWeights {
	const keys = getVariantKeys( variantCount );
	const base = Math.floor( 100 / keys.length );
	let remainder = 100 - base * keys.length;
	const weights: AbTestTrafficWeights = {
		a: 0,
		b: 0,
	};

	keys.forEach( ( key ) => {
		const nextValue = base + ( remainder > 0 ? 1 : 0 );
		weights[ key ] = nextValue;
		remainder = Math.max( 0, remainder - 1 );
	} );

	if ( variantCount === 2 ) {
		delete weights.c;
	}

	return weights;
}

export function normalizeWeights(
	weights: Partial< AbTestTrafficWeights >,
	variantCount: VariantCount
): AbTestTrafficWeights {
	const keys = getVariantKeys( variantCount );
	const clamped = keys.map( ( key ) => ( {
		key,
		value: clampWeight( Number( weights[ key ] ?? 0 ) ),
	} ) );
	const total = clamped.reduce( ( sum, item ) => sum + item.value, 0 );

	if ( total <= 0 ) {
		return equalizeWeights( variantCount );
	}

	const scaled = clamped.map( ( item ) => {
		const raw = ( item.value / total ) * 100;
		return {
			fraction: raw - Math.floor( raw ),
			key: item.key,
			value: Math.floor( raw ),
		};
	} );

	let remainder = 100 - scaled.reduce( ( sum, item ) => sum + item.value, 0 );

	scaled
		.sort( ( left, right ) => {
			if ( right.fraction === left.fraction ) {
				return keys.indexOf( left.key ) - keys.indexOf( right.key );
			}
			return right.fraction - left.fraction;
		} )
		.forEach( ( item ) => {
			if ( remainder <= 0 ) {
				return;
			}

			item.value += 1;
			remainder -= 1;
		} );

	const normalized: AbTestTrafficWeights = {
		a: 0,
		b: 0,
	};

	keys.forEach( ( key ) => {
		const match = scaled.find( ( item ) => item.key === key );
		normalized[ key ] = match?.value ?? 0;
	} );

	if ( variantCount === 2 ) {
		delete normalized.c;
	}

	return normalized;
}

export function pickWeightedVariant(
	weights: Partial< AbTestTrafficWeights >,
	variantCount: VariantCount,
	randomValue = Math.random()
): VariantKey {
	const normalized = normalizeWeights( weights, variantCount );
	const keys = getVariantKeys( variantCount );
	let cursor = 0;
	const roll = Math.max( 0, Math.min( 0.999999, randomValue ) ) * 100;

	for ( const key of keys ) {
		cursor += normalized[ key ] ?? 0;
		if ( roll < cursor ) {
			return key;
		}
	}

	return keys[ keys.length - 1 ];
}

// Match the JSON Schema and PHP limit in Unicode code points.
export function normalizeExperimentLabel( value: string ) {
	return (
		Array.from( value.trim() ).slice( 0, 120 ).join( '' ) ||
		DEFAULT_EXPERIMENT_LABEL
	);
}

export function sanitizeExperimentAttributes(
	attributes: Partial< AbTestExperimentAttributes >,
	missingInstanceId?: string
): AbTestExperimentAttributes {
	const variantCount: VariantCount =
		attributes.variantCount === 3
			? 3
			: DEFAULT_EXPERIMENT_ATTRIBUTES.variantCount;
	const blockInstanceId =
		typeof attributes.blockInstanceId === 'string' &&
		sanitizeKey( attributes.blockInstanceId, 64 ).length >= 8
			? sanitizeKey( attributes.blockInstanceId, 64 )
			: missingInstanceId ?? generateBlockInstanceId();

	const existingId = sanitizeKey( attributes.experimentId ?? '', 191 );
	const experimentId =
		existingId && existingId !== 'experiment'
			? existingId
			: generateExperimentId( blockInstanceId );
	const experimentLabel = normalizeExperimentLabel(
		typeof attributes.experimentLabel === 'string'
			? attributes.experimentLabel
			: ''
	);

	const savedQueryKey = sanitizeKey( attributes.previewQueryKey ?? '', 50 );
	const previewQueryKey =
		! savedQueryKey ||
		( savedQueryKey === 'abtest' && ! attributes.blockInstanceId )
			? getDefaultPreviewQueryKey( experimentId )
			: savedQueryKey;

	const rawWeights = normalizeWeights(
		attributes.weights ?? equalizeWeights( variantCount ),
		variantCount
	);
	const fallbackWinner = getVariantKeys( variantCount )[ 0 ];
	const manualWinner =
		isVariantKey( attributes.manualWinner ) &&
		getVariantKeys( variantCount ).includes( attributes.manualWinner )
			? attributes.manualWinner
			: undefined;
	const winnerMode: WinnerMode =
		attributes.winnerMode === 'manual' ||
		attributes.winnerMode === 'automatic'
			? attributes.winnerMode
			: DEFAULT_EXPERIMENT_ATTRIBUTES.winnerMode;

	const evaluationWindowDays = clampInteger(
		attributes.evaluationWindowDays,
		1,
		365,
		DEFAULT_EXPERIMENT_ATTRIBUTES.evaluationWindowDays
	);
	return {
		...DEFAULT_EXPERIMENT_ATTRIBUTES,
		...attributes,
		automaticMetric:
			attributes.automaticMetric === 'conversion' &&
			sanitizeKey( attributes.goalKey ?? '', 48 )
				? 'conversion'
				: 'ctr',
		deviceTarget:
			attributes.deviceTarget === 'mobile' ||
			attributes.deviceTarget === 'desktop'
				? attributes.deviceTarget
				: 'all',
		loginTarget:
			attributes.loginTarget === 'member' ||
			attributes.loginTarget === 'guest'
				? attributes.loginTarget
				: 'all',
		utmSource: ( attributes.utmSource ?? '' )
			.trim()
			.toLowerCase()
			.slice( 0, 80 ),
		referrerHost: ( attributes.referrerHost ?? '' )
			.trim()
			.toLowerCase()
			.slice( 0, 253 ),
		productId: clampInteger( attributes.productId, 0, 4294967295, 0 ),
		minimumConversionsPerVariant: clampInteger(
			attributes.minimumConversionsPerVariant,
			0,
			1000000,
			1
		),
		blockInstanceId,
		evaluationWindowDays,
		minimumActiveDays: Math.min(
			evaluationWindowDays,
			clampInteger(
				attributes.minimumActiveDays,
				1,
				365,
				DEFAULT_EXPERIMENT_ATTRIBUTES.minimumActiveDays
			)
		),
		experimentId,
		experimentLabel,
		runState:
			attributes.runState === 'paused' || attributes.runState === 'ended'
				? attributes.runState
				: 'running',
		goalKey: sanitizeKey( attributes.goalKey ?? '', 48 ),
		frontRenderMode:
			attributes.frontRenderMode === 'css-hide' ||
			attributes.frontRenderMode === 'cache'
				? attributes.frontRenderMode
				: DEFAULT_EXPERIMENT_ATTRIBUTES.frontRenderMode,
		lockWinnerAfterSelection:
			typeof attributes.lockWinnerAfterSelection === 'boolean'
				? attributes.lockWinnerAfterSelection
				: DEFAULT_EXPERIMENT_ATTRIBUTES.lockWinnerAfterSelection,
		manualWinner:
			winnerMode === 'manual'
				? manualWinner ?? fallbackWinner
				: undefined,
		minimumClicksPerVariant: clampInteger(
			attributes.minimumClicksPerVariant,
			0,
			1000000,
			DEFAULT_EXPERIMENT_ATTRIBUTES.minimumClicksPerVariant
		),
		minimumImpressionsPerVariant: clampInteger(
			attributes.minimumImpressionsPerVariant,
			0,
			100000000,
			DEFAULT_EXPERIMENT_ATTRIBUTES.minimumImpressionsPerVariant
		),
		previewQueryKey,
		showRuntimeLabel:
			typeof attributes.showRuntimeLabel === 'boolean'
				? attributes.showRuntimeLabel
				: DEFAULT_EXPERIMENT_ATTRIBUTES.showRuntimeLabel,
		stickyAssignment:
			typeof attributes.stickyAssignment === 'boolean'
				? attributes.stickyAssignment
				: DEFAULT_EXPERIMENT_ATTRIBUTES.stickyAssignment,
		stickyScope:
			attributes.stickyScope === 'experiment'
				? 'experiment'
				: DEFAULT_EXPERIMENT_ATTRIBUTES.stickyScope,
		trackClicks:
			typeof attributes.trackClicks === 'boolean'
				? attributes.trackClicks
				: DEFAULT_EXPERIMENT_ATTRIBUTES.trackClicks,
		trackImpressions:
			typeof attributes.trackImpressions === 'boolean'
				? attributes.trackImpressions
				: DEFAULT_EXPERIMENT_ATTRIBUTES.trackImpressions,
		variantCount,
		weights: rawWeights,
		winnerMode,
	};
}

export function getDefaultPreviewQueryKey( experimentId: string ): string {
	return `ab_${ experimentId
		.replace( /[^a-z0-9_]+/gi, '_' )
		.toLowerCase() }`.slice( 0, 50 );
}

export function sanitizeWinnerSnapshot(
	snapshot: Partial< AbTestWinnerEvaluationSnapshot > | undefined,
	variantCount: VariantCount
): AbTestWinnerEvaluationSnapshot {
	const normalized = createDefaultWinnerSnapshot();
	const variantKeys = getVariantKeys( variantCount );
	const status: WinnerLifecycleState =
		snapshot?.status === 'candidate' || snapshot?.status === 'winner-locked'
			? snapshot.status
			: normalized.status;
	const winner =
		isVariantKey( snapshot?.winner ) &&
		variantKeys.includes( snapshot.winner )
			? snapshot.winner
			: undefined;
	const reasonCode =
		snapshot?.reasonCode === 'off' ||
		snapshot?.reasonCode === 'manual' ||
		snapshot?.reasonCode === 'locked' ||
		snapshot?.reasonCode === 'candidate' ||
		snapshot?.reasonCode === 'thresholds-not-met' ||
		snapshot?.reasonCode === 'minimum-days' ||
		snapshot?.reasonCode === 'allocation' ||
		snapshot?.reasonCode === 'overlap' ||
		snapshot?.reasonCode === 'invalid-data' ||
		snapshot?.reasonCode === 'tie'
			? snapshot.reasonCode
			: normalized.reasonCode;
	let nextReasonCode = reasonCode;

	if ( winner ) {
		nextReasonCode = 'winner-locked' === status ? 'locked' : 'candidate';
	}

	return {
		evaluatedAt:
			typeof snapshot?.evaluatedAt === 'number'
				? snapshot.evaluatedAt
				: undefined,
		lockedAt:
			typeof snapshot?.lockedAt === 'number'
				? snapshot.lockedAt
				: undefined,
		metric:
			snapshot?.metric === 'conversion'
				? 'conversion'
				: normalized.metric,
		reasonCode: nextReasonCode,
		status: winner ? status : normalized.status,
		variants: Array.isArray( snapshot?.variants ) ? snapshot.variants : [],
		windowDays:
			typeof snapshot?.windowDays === 'number'
				? snapshot.windowDays
				: normalized.windowDays,
		winner,
	};
}

function clampInteger(
	value: number | undefined,
	minimum: number,
	maximum: number,
	fallback: number
): number {
	if ( typeof value !== 'number' || Number.isNaN( value ) ) {
		return fallback;
	}

	return Math.min( maximum, Math.max( minimum, Math.round( value ) ) );
}

/**
 * Keep the edited share exact. For three variants, adjust the last other share first.
 * @param weights
 * @param count
 * @param key
 * @param value
 */
export function allocateTraffic(
	weights: AbTestTrafficWeights,
	count: VariantCount,
	key: VariantKey,
	value: number
): AbTestTrafficWeights {
	const next = normalizeWeights( weights, count );
	const others = getVariantKeys( count ).filter( ( item ) => item !== key );
	if ( others.length === count ) {
		return next;
	}
	next[ key ] = clampWeight( value );
	let remaining = 100 - next[ key ];
	for ( const [ index, other ] of others.entries() ) {
		const share =
			index === others.length - 1
				? remaining
				: Math.min( remaining, next[ other ] ?? 0 );
		next[ other ] = share;
		remaining -= share;
	}
	return next;
}

export function sanitizeKey( input: string, maxLength: number ) {
	return input
		.toLowerCase()
		.replace( /[^a-z0-9_-]/g, '' )
		.slice( 0, maxLength );
}
