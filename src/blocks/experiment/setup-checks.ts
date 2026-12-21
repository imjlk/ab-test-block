import { __ } from '@wordpress/i18n';
import type { AbTestExperimentAttributes, VariantKey } from '../../types';
import { getVariantKeys } from '../../lib/experiment';
import type { BlockRecord } from './editor-types';

function hasUnfinishedLink( blocks: BlockRecord[] ): boolean {
	return blocks.some( ( block ) => {
		const url = String( block.attributes.url ?? '' ).trim();
		return (
			( block.name === 'core/button' &&
				( ! url ||
					[ '#', '#starter-cta', '#subscribe' ].includes( url ) ) ) ||
			( [ 'core/paragraph', 'core/heading', 'core/html' ].includes(
				block.name ?? ''
			) &&
				/href\s*=\s*["']\s*(?:#|#starter-cta|#subscribe)?\s*["']/i.test(
					String( block.attributes.content ?? '' )
				) ) ||
			hasUnfinishedLink( block.innerBlocks ?? [] )
		);
	} );
}

export function checkSetup(
	config: AbTestExperimentAttributes,
	blocks: Map< VariantKey, BlockRecord >,
	hasAction: ( children: BlockRecord[] ) => boolean
) {
	const issues: Array< { key?: VariantKey; message: string } > = [];
	if (
		config.automaticMetric === 'conversion' &&
		! config.trackImpressions
	) {
		issues.push( {
			message: __(
				'Enable impression tracking to measure conversions.',
				'wptypia-ab-test-block'
			),
		} );
	} else if (
		config.automaticMetric !== 'conversion' &&
		( ! config.trackClicks || ! config.trackImpressions )
	) {
		issues.push( {
			message: __(
				'Turn on both clicks and impressions in Tracking to evaluate automatically.',
				'wptypia-ab-test-block'
			),
		} );
	}
	for ( const key of getVariantKeys( config.variantCount ) ) {
		const content = blocks.get( key )?.innerBlocks ?? [];
		if ( config.winnerMode !== 'manual' && ! config.weights[ key ] ) {
			issues.push( {
				key,
				message: __( 'No traffic allocated', 'wptypia-ab-test-block' ),
			} );
		}
		if ( hasUnfinishedLink( content ) ) {
			issues.push( {
				key,
				message: __(
					'Check empty or sample links.',
					'wptypia-ab-test-block'
				),
			} );
		} else if ( config.trackClicks && ! hasAction( content ) ) {
			issues.push( {
				key,
				message: __( 'No CTA detected yet', 'wptypia-ab-test-block' ),
			} );
		}
	}
	return issues;
}
