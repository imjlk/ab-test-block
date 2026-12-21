import { __, sprintf } from '@wordpress/i18n';
import type { AbTestExperimentAttributes, VariantKey } from '../../types';
import type { EditorPreviewMode } from './editor-ui-store';
import type {
	BlockRecord,
	WinnerPreviewState,
	VariantStructureStatus,
	VariantCompareField,
	VariantCompareCard,
	VariantCompareSummary,
	VariantCtaAnalysis,
} from './editor-types';
import { analyzeVariantCta, getBlockSummaryLabel } from './cta';

export function getVariantCompareSummary( {
	attributes,
	baselineVariantKey,
	blocks,
	previewMode,
	variantKey,
	winnerPreviewState,
}: {
	attributes: AbTestExperimentAttributes;
	baselineVariantKey: VariantKey;
	blocks: BlockRecord[];
	previewMode: EditorPreviewMode;
	variantKey: VariantKey;
	winnerPreviewState: WinnerPreviewState;
} ): VariantCompareSummary {
	const ctaAnalysis = analyzeVariantCta( blocks );

	return {
		ctaText: getVariantCompareCtaText( ctaAnalysis ),
		relevanceBadges: getVariantCompareRelevanceBadges(
			baselineVariantKey,
			attributes,
			previewMode,
			variantKey,
			winnerPreviewState
		),
		structureSummary: summarizeBlockStructure( blocks ),
		variantKey,
		weightText: `${ String( attributes.weights[ variantKey ] ?? 0 ) }%`,
	};
}

export function getVariantCompareCards(
	baselineVariantKey: VariantKey,
	variantKeys: VariantKey[],
	compareSummaryByKey: Map< VariantKey, VariantCompareSummary >,
	variantStructureStatuses: VariantStructureStatus[]
): VariantCompareCard[] {
	const baselineSummary = compareSummaryByKey.get( baselineVariantKey );
	const structureStatusByKey = new Map(
		variantStructureStatuses.map( ( status ) => [
			status.variantKey,
			status,
		] )
	);
	const orderedVariantKeys = [
		baselineVariantKey,
		...variantKeys.filter(
			( variantKey ) => variantKey !== baselineVariantKey
		),
	];
	const cards: VariantCompareCard[] = [];

	orderedVariantKeys.forEach( ( variantKey ) => {
		const summary = compareSummaryByKey.get( variantKey );

		if ( ! summary || ! baselineSummary ) {
			return;
		}

		if ( variantKey === baselineVariantKey ) {
			const fields: VariantCompareField[] = [
				{
					key: 'structure',
					label: __( 'Structure', 'wptypia-ab-test-block' ),
					listValues: summary.structureSummary,
				},
				{
					key: 'cta',
					label: __( 'CTA', 'wptypia-ab-test-block' ),
					valueText: summary.ctaText,
				},
				{
					key: 'weight',
					label: __( 'Weight', 'wptypia-ab-test-block' ),
					valueText: summary.weightText,
				},
			];

			if ( summary.relevanceBadges.length > 0 ) {
				fields.push( {
					badges: summary.relevanceBadges,
					key: 'relevance',
					label: __( 'Relevance', 'wptypia-ab-test-block' ),
				} );
			}

			cards.push( {
				badges: [],
				fields,
				isBaseline: true,
				matchesBaseline: true,
				variantKey,
			} );
			return;
		}

		const fields = getChangedVariantCompareFields(
			summary,
			baselineSummary,
			structureStatusByKey.get( variantKey )
		);

		cards.push( {
			badges: getVariantCompareCardBadges( fields, summary ),
			fields,
			isBaseline: false,
			matchesBaseline: fields.length === 0,
			variantKey,
		} );
	} );

	return cards;
}

function getChangedVariantCompareFields(
	summary: VariantCompareSummary,
	baselineSummary: VariantCompareSummary,
	structureStatus: VariantStructureStatus | undefined
) {
	const fields: VariantCompareField[] = [];
	const structureDiffers =
		structureStatus?.matches === false ||
		! areStringArraysEqual(
			summary.structureSummary,
			baselineSummary.structureSummary
		);

	if ( structureDiffers ) {
		fields.push( {
			key: 'structure',
			label: __( 'Structure', 'wptypia-ab-test-block' ),
			listValues: getChangedStructureSummaryLines(
				baselineSummary.structureSummary,
				summary.structureSummary,
				summary.variantKey
			),
		} );
	}

	if ( summary.ctaText !== baselineSummary.ctaText ) {
		fields.push( {
			baselineText: baselineSummary.ctaText,
			key: 'cta',
			label: __( 'CTA', 'wptypia-ab-test-block' ),
			valueText: summary.ctaText,
		} );
	}

	if ( summary.weightText !== baselineSummary.weightText ) {
		fields.push( {
			baselineText: baselineSummary.weightText,
			key: 'weight',
			label: __( 'Weight', 'wptypia-ab-test-block' ),
			valueText: summary.weightText,
		} );
	}

	if (
		! areStringArraysEqual(
			summary.relevanceBadges,
			baselineSummary.relevanceBadges
		) &&
		( summary.relevanceBadges.length > 0 ||
			baselineSummary.relevanceBadges.length > 0 )
	) {
		fields.push( {
			badges:
				summary.relevanceBadges.length > 0
					? summary.relevanceBadges
					: undefined,
			baselineText:
				baselineSummary.relevanceBadges.length > 0
					? baselineSummary.relevanceBadges.join( ' · ' )
					: __( 'No special state', 'wptypia-ab-test-block' ),
			key: 'relevance',
			label: __( 'Relevance', 'wptypia-ab-test-block' ),
			valueText:
				summary.relevanceBadges.length === 0
					? __( 'No special state', 'wptypia-ab-test-block' )
					: undefined,
		} );
	}

	return fields;
}

function getVariantCompareCardBadges(
	fields: VariantCompareField[],
	summary: VariantCompareSummary
) {
	const badges: string[] = [];

	if ( fields.some( ( field ) => field.key === 'structure' ) ) {
		badges.push( __( 'Structure differs', 'wptypia-ab-test-block' ) );
	}

	if ( fields.some( ( field ) => field.key === 'cta' ) ) {
		badges.push( __( 'CTA differs', 'wptypia-ab-test-block' ) );
	}

	if ( fields.some( ( field ) => field.key === 'weight' ) ) {
		badges.push( __( 'Weight differs', 'wptypia-ab-test-block' ) );
	}

	summary.relevanceBadges.forEach( ( badge ) => {
		if ( ! badges.includes( badge ) ) {
			badges.push( badge );
		}
	} );

	return badges;
}

function getChangedStructureSummaryLines(
	baselineLines: string[],
	targetLines: string[],
	targetVariantKey: VariantKey
) {
	const summaryLines: string[] = [];
	const baselineTopLevelLabels = baselineLines.map(
		getTopLevelStructureLabel
	);
	const targetTopLevelLabels = targetLines.map( getTopLevelStructureLabel );
	const missingLabels = subtractStructureLabels(
		baselineTopLevelLabels,
		targetTopLevelLabels
	);
	const extraLabels = subtractStructureLabels(
		targetTopLevelLabels,
		baselineTopLevelLabels
	);

	if ( missingLabels.length > 0 ) {
		summaryLines.push(
			sprintf(
				/* translators: %s: missing baseline block labels */
				__( 'Added from baseline: %s', 'wptypia-ab-test-block' ),
				formatStructureLabelList( missingLabels )
			)
		);
	}

	if ( extraLabels.length > 0 ) {
		summaryLines.push(
			sprintf(
				/* translators: 1: target variant key, 2: extra block labels */
				__( 'Only in Variant %1$s: %2$s', 'wptypia-ab-test-block' ),
				targetVariantKey.toUpperCase(),
				formatStructureLabelList( extraLabels )
			)
		);
	}

	if (
		baselineTopLevelLabels.length === targetTopLevelLabels.length &&
		areMatchingStructureLabels(
			baselineTopLevelLabels,
			targetTopLevelLabels
		) &&
		! areStringArraysEqual( baselineTopLevelLabels, targetTopLevelLabels )
	) {
		summaryLines.push(
			sprintf(
				/* translators: %s: desired order summary */
				__( 'Order differs: %s', 'wptypia-ab-test-block' ),
				formatStructureOrderSummary( baselineTopLevelLabels )
			)
		);
	}

	const nestedMismatchLines = getNestedStructureMismatchLines(
		baselineLines,
		targetLines
	);

	summaryLines.push( ...nestedMismatchLines );

	return summaryLines.length > 0
		? summaryLines.slice( 0, 3 )
		: [
				__(
					'Structure differs from the active baseline.',
					'wptypia-ab-test-block'
				),
		  ];
}

function getTopLevelStructureLabel( summaryLine: string ) {
	return summaryLine.split( ' > ' )[ 0 ]?.trim() ?? summaryLine.trim();
}

function getNestedStructureLabel( summaryLine: string ) {
	return summaryLine.includes( ' > ' )
		? summaryLine.split( ' > ' ).slice( 1 ).join( ' > ' ).trim()
		: '';
}

function subtractStructureLabels( left: string[], right: string[] ) {
	const remaining = [ ...right ];

	return left.filter( ( label ) => {
		const matchIndex = remaining.findIndex(
			( candidate ) => candidate === label
		);

		if ( matchIndex >= 0 ) {
			remaining.splice( matchIndex, 1 );
			return false;
		}

		return true;
	} );
}

function areMatchingStructureLabels( left: string[], right: string[] ) {
	return areStringArraysEqual( [ ...left ].sort(), [ ...right ].sort() );
}

function getNestedStructureMismatchLines(
	baselineLines: string[],
	targetLines: string[]
) {
	const lines: string[] = [];
	const sharedLength = Math.min( baselineLines.length, targetLines.length );

	for ( let index = 0; index < sharedLength; index += 1 ) {
		const baselineLabel = getTopLevelStructureLabel(
			baselineLines[ index ]
		);
		const targetLabel = getTopLevelStructureLabel( targetLines[ index ] );

		if ( baselineLabel !== targetLabel ) {
			continue;
		}

		const baselineNested = getNestedStructureLabel(
			baselineLines[ index ]
		);
		const targetNested = getNestedStructureLabel( targetLines[ index ] );

		if ( baselineNested === targetNested ) {
			continue;
		}

		lines.push(
			sprintf(
				/* translators: 1: block label, 2: nested summary */
				__(
					'Nested structure differs in %1$s: %2$s',
					'wptypia-ab-test-block'
				),
				baselineLabel,
				baselineNested ||
					__( 'No nested baseline blocks', 'wptypia-ab-test-block' )
			)
		);
	}

	return lines.slice( 0, 1 );
}

function formatStructureLabelList( labels: string[] ) {
	return labels.slice( 0, 3 ).join( ', ' );
}

function formatStructureOrderSummary( labels: string[] ) {
	return labels.slice( 0, 3 ).join( ' before ' );
}

function summarizeBlockStructure( blocks: BlockRecord[] ) {
	if ( blocks.length === 0 ) {
		return [ __( 'No blocks yet', 'wptypia-ab-test-block' ) ];
	}

	return blocks.map( ( block ) => {
		const label = getBlockSummaryLabel( block );
		const childSummary = Array.isArray( block.innerBlocks )
			? block.innerBlocks.map( getBlockSummaryLabel ).filter( Boolean )
			: [];

		return childSummary.length > 0
			? `${ label } > ${ childSummary.join( ', ' ) }`
			: label;
	} );
}

function getVariantCompareCtaText( analysis: VariantCtaAnalysis ) {
	if ( analysis.status === 'explicit' ) {
		return sprintf(
			/* translators: %s: CTA label */
			__( 'Primary CTA: %s', 'wptypia-ab-test-block' ),
			analysis.explicitLabel ?? __( 'Selected', 'wptypia-ab-test-block' )
		);
	}

	if ( analysis.status === 'fallback' ) {
		return sprintf(
			/* translators: %s: CTA label */
			__( 'Fallback CTA: %s', 'wptypia-ab-test-block' ),
			analysis.fallbackLabels[ 0 ]
		);
	}

	return __( 'No CTA detected yet', 'wptypia-ab-test-block' );
}

function getVariantCompareRelevanceBadges(
	baselineVariantKey: VariantKey,
	attributes: AbTestExperimentAttributes,
	previewMode: EditorPreviewMode,
	variantKey: VariantKey,
	winnerPreviewState: WinnerPreviewState
) {
	const tags: string[] = [];

	if (
		previewMode === 'winner' &&
		winnerPreviewState.variant &&
		variantKey === winnerPreviewState.variant
	) {
		tags.push( __( 'Shown in winner preview', 'wptypia-ab-test-block' ) );
	}

	if (
		attributes.winnerMode === 'manual' &&
		attributes.manualWinner === variantKey
	) {
		tags.push( __( 'Manual winner', 'wptypia-ab-test-block' ) );
	}

	if (
		winnerPreviewState.status === 'candidate' &&
		winnerPreviewState.variant === variantKey
	) {
		tags.push( __( 'Automatic candidate', 'wptypia-ab-test-block' ) );
	}

	if (
		winnerPreviewState.status === 'winner-locked' &&
		winnerPreviewState.variant === variantKey
	) {
		tags.push( __( 'Locked winner', 'wptypia-ab-test-block' ) );
	}

	if (
		previewMode === 'traffic' &&
		variantKey === baselineVariantKey &&
		tags.length === 0
	) {
		return [];
	}

	return tags;
}

function areStringArraysEqual( left: string[], right: string[] ) {
	if ( left.length !== right.length ) {
		return false;
	}

	return left.every( ( value, index ) => value === right[ index ] );
}
