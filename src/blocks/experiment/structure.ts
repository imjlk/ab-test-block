import { variantName } from '../../lib/runtime-label';
import { parse, serialize } from '@wordpress/blocks';
import { __, sprintf } from '@wordpress/i18n';
import type { VariantKey } from '../../types';
import { isVariantKey } from '../../lib/ids';
import type {
	BlockRecord,
	VariantStructureIssue,
	VariantStructureMismatchReason,
	VariantStructureStatus,
	VariantStructureSyncResult,
} from './editor-types';

export function getVariantStructureIssue(
	innerBlocks: BlockRecord[],
	variantKeys: VariantKey[]
): VariantStructureIssue | undefined {
	const validVariantKeys = innerBlocks
		.map( ( block ) => block.attributes.variantKey )
		.filter( isVariantKey );
	const missingVariantKeys = variantKeys.filter(
		( key ) => ! validVariantKeys.includes( key )
	);
	const orderMismatch =
		validVariantKeys.length !== variantKeys.length ||
		validVariantKeys.some( ( key, index ) => variantKeys[ index ] !== key );

	if ( missingVariantKeys.length === 0 && ! orderMismatch ) {
		return undefined;
	}

	return {
		fallbackVariant: validVariantKeys[ 0 ],
		missingVariantKeys,
	};
}

export function getVariantStructureRepairNote( issue: VariantStructureIssue ) {
	if ( issue.fallbackVariant && issue.missingVariantKeys.length > 0 ) {
		return sprintf(
			/* translators: 1: fallback variant key, 2: comma-separated missing variant keys */
			__(
				'Saved content was missing Variant %2$s. The editor rebuilt the expected slots, and front-end output would fall back to Variant %1$s until you save this repaired block.',
				'wptypia-ab-test-block'
			),
			issue.fallbackVariant.toUpperCase(),
			issue.missingVariantKeys
				.map( ( key ) => key.toUpperCase() )
				.join( ', ' )
		);
	}

	if ( issue.fallbackVariant ) {
		return sprintf(
			/* translators: %s: fallback variant key */
			__(
				'Saved content was out of sync with the expected variant structure. The editor rebuilt the slots, and front-end output would currently fall back to Variant %s until you save the repaired block.',
				'wptypia-ab-test-block'
			),
			issue.fallbackVariant.toUpperCase()
		);
	}

	return __(
		'Saved content did not contain a renderable variant block. The editor rebuilt the expected slots; save the post to restore front-end output.',
		'wptypia-ab-test-block'
	);
}

export function cloneInnerBlocks( blocks: BlockRecord[] ) {
	if ( blocks.length === 0 ) {
		return [];
	}

	return parse(
		serialize( blocks as Parameters< typeof serialize >[ 0 ] )
	) as unknown as BlockRecord[];
}

function cloneBlockRecord( block: BlockRecord ) {
	return cloneInnerBlocks( [ block ] )[ 0 ] as BlockRecord;
}

export function syncVariantBlockTree(
	sourceBlocks: BlockRecord[],
	targetBlocks: BlockRecord[]
): VariantStructureSyncResult {
	return analyzeVariantStructure( sourceBlocks, targetBlocks );
}

function analyzeVariantStructure(
	sourceBlocks: BlockRecord[],
	targetBlocks: BlockRecord[]
): VariantStructureSyncResult {
	const targetBlocksByName = new Map< string, BlockRecord[] >();
	const sourceOccurrenceCounts = new Map< string, number >();
	let changed = sourceBlocks.length !== targetBlocks.length;
	const reasons = new Set< VariantStructureMismatchReason >();
	const matchedTargetClientIds = new Set< string >();

	targetBlocks.forEach( ( block ) => {
		const blockName = block.name ?? '';
		const existingEntries = targetBlocksByName.get( blockName ) ?? [];

		existingEntries.push( block );
		targetBlocksByName.set( blockName, existingEntries );
	} );

	const blocks = sourceBlocks.map( ( sourceBlock, index ) => {
		const blockName = sourceBlock.name ?? '';
		const occurrenceIndex = sourceOccurrenceCounts.get( blockName ) ?? 0;
		const matchingTargetBlock =
			targetBlocksByName.get( blockName )?.[ occurrenceIndex ];

		sourceOccurrenceCounts.set( blockName, occurrenceIndex + 1 );

		if ( ! matchingTargetBlock ) {
			changed = true;
			reasons.add( 'missing-block' );
			return cloneBlockRecord( sourceBlock );
		}

		matchedTargetClientIds.add( matchingTargetBlock.clientId );

		const didOrderChange =
			targetBlocks[ index ]?.clientId !== matchingTargetBlock.clientId;
		if ( didOrderChange ) {
			changed = true;
			reasons.add( 'reordered-block' );
		}

		const syncedInnerBlocks = analyzeVariantStructure(
			Array.isArray( sourceBlock.innerBlocks )
				? sourceBlock.innerBlocks
				: [],
			Array.isArray( matchingTargetBlock.innerBlocks )
				? matchingTargetBlock.innerBlocks
				: []
		);

		if ( ! syncedInnerBlocks.changed && ! didOrderChange ) {
			return matchingTargetBlock;
		}

		changed = true;
		syncedInnerBlocks.reasons.forEach( ( reason ) =>
			reasons.add( reason )
		);

		if ( syncedInnerBlocks.changed ) {
			reasons.add( 'nested-structure-mismatch' );
		}

		return cloneBlockRecord( {
			...matchingTargetBlock,
			innerBlocks: syncedInnerBlocks.blocks,
		} );
	} );

	if (
		targetBlocks.some(
			( block ) => ! matchedTargetClientIds.has( block.clientId )
		)
	) {
		changed = true;
		reasons.add( 'extra-block' );
	}

	return {
		blocks,
		changed,
		reasons: Array.from( reasons ),
	};
}

export function getVariantStructureStatuses(
	sourceVariantKey: VariantKey,
	variantKeys: VariantKey[],
	innerBlockByVariant: Map< VariantKey, BlockRecord >
) {
	const sourceVariantBlock = innerBlockByVariant.get( sourceVariantKey );
	const sourceInnerBlocks = Array.isArray( sourceVariantBlock?.innerBlocks )
		? sourceVariantBlock.innerBlocks
		: [];

	return variantKeys
		.filter( ( variantKey ) => variantKey !== sourceVariantKey )
		.map( ( variantKey ): VariantStructureStatus => {
			const targetVariantBlock = innerBlockByVariant.get( variantKey );

			if ( ! targetVariantBlock ) {
				return {
					matches: false,
					reasons: [ 'missing-block' ],
					variantKey,
				};
			}

			const targetInnerBlocks = Array.isArray(
				targetVariantBlock.innerBlocks
			)
				? targetVariantBlock.innerBlocks
				: [];
			const analysis = analyzeVariantStructure(
				sourceInnerBlocks,
				targetInnerBlocks
			);

			return {
				matches: ! analysis.changed,
				reasons: analysis.reasons,
				variantKey,
			};
		} );
}

export function formatVariantLabels( variantKeys: VariantKey[] ) {
	const labels = variantKeys.map( variantName );

	if ( labels.length <= 1 ) {
		return labels[ 0 ] ?? '';
	}

	if ( labels.length === 2 ) {
		return sprintf(
			/* translators: 1: first variant label, 2: second variant label */
			__( '%1$s and %2$s', 'wptypia-ab-test-block' ),
			labels[ 0 ],
			labels[ 1 ]
		);
	}

	return sprintf(
		/* translators: 1: comma-separated variant labels, 2: final variant label */
		__( '%1$s, and %2$s', 'wptypia-ab-test-block' ),
		labels.slice( 0, -1 ).join( ', ' ),
		labels[ labels.length - 1 ]
	);
}

function formatVariantSummaryLabel( variantKeys: VariantKey[] ) {
	const labels = variantKeys.map( ( variantKey ) =>
		variantKey.toUpperCase()
	);

	if ( labels.length === 0 ) {
		return '';
	}

	if ( labels.length === 1 ) {
		return sprintf(
			/* translators: %s: variant key */
			__( 'Variant %s', 'wptypia-ab-test-block' ),
			labels[ 0 ]
		);
	}

	if ( labels.length === 2 ) {
		return sprintf(
			/* translators: 1: first variant key, 2: second variant key */
			__( 'Variants %1$s and %2$s', 'wptypia-ab-test-block' ),
			labels[ 0 ],
			labels[ 1 ]
		);
	}

	return sprintf(
		/* translators: 1: comma-separated variant keys, 2: final variant key */
		__( 'Variants %1$s, and %2$s', 'wptypia-ab-test-block' ),
		labels.slice( 0, -1 ).join( ', ' ),
		labels[ labels.length - 1 ]
	);
}

export function getVariantStructureDriftSummary(
	driftedVariantKeys: VariantKey[],
	sourceVariantKey: VariantKey
) {
	if ( driftedVariantKeys.length === 1 ) {
		return sprintf(
			/* translators: 1: drifted variant key, 2: source variant key */
			__(
				'Variant %1$s differs from Variant %2$s.',
				'wptypia-ab-test-block'
			),
			driftedVariantKeys[ 0 ].toUpperCase(),
			sourceVariantKey.toUpperCase()
		);
	}

	return sprintf(
		/* translators: 1: drifted variants summary, 2: source variant key */
		__( '%1$s differ from Variant %2$s.', 'wptypia-ab-test-block' ),
		formatVariantSummaryLabel( driftedVariantKeys ),
		sourceVariantKey.toUpperCase()
	);
}

export function getVariantStructureCanvasNoticeText(
	driftedVariantKeys: VariantKey[],
	sourceVariantKey: VariantKey
) {
	if ( driftedVariantKeys.length === 1 ) {
		return sprintf(
			/* translators: 1: drifted variant key, 2: source variant key */
			__(
				'Variant %1$s differs from the active structure in Variant %2$s.',
				'wptypia-ab-test-block'
			),
			driftedVariantKeys[ 0 ].toUpperCase(),
			sourceVariantKey.toUpperCase()
		);
	}

	return sprintf(
		/* translators: 1: drifted variants summary, 2: source variant key */
		__(
			'%1$s differ from the active structure in Variant %2$s.',
			'wptypia-ab-test-block'
		),
		formatVariantSummaryLabel( driftedVariantKeys ),
		sourceVariantKey.toUpperCase()
	);
}
