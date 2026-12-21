import { getBlockType } from '@wordpress/blocks';
import { __, sprintf } from '@wordpress/i18n';
import type { VariantKey } from '../../types';
import type { BlockRecord, VariantCtaAnalysis } from './editor-types';
export function getBlockSummaryLabel( block: BlockRecord ) {
	const title = block.name ? getBlockType( block.name )?.title : undefined;

	if ( title ) {
		return title.toString();
	}

	return block.name
		? block.name.replace( /^core\//, '' ).replace( /^abtest-block\//, '' )
		: __( 'Block', 'wptypia-ab-test-block' );
}

export function analyzeVariantCta( blocks: BlockRecord[] ): VariantCtaAnalysis {
	let explicitLabel: string | undefined;
	const fallbackLabels: string[] = [];

	const visit = ( entries: BlockRecord[] ) => {
		entries.forEach( ( block ) => {
			if ( ! explicitLabel && isExplicitCtaBlock( block ) ) {
				explicitLabel =
					getCtaCandidateLabel( block ) ??
					__( 'Primary CTA', 'wptypia-ab-test-block' );
			}

			const fallbackLabel = getFallbackCtaLabel( block );

			if ( fallbackLabel && ! fallbackLabels.includes( fallbackLabel ) ) {
				fallbackLabels.push( fallbackLabel );
			}

			if ( Array.isArray( block.innerBlocks ) ) {
				visit( block.innerBlocks );
			}
		} );
	};

	visit( blocks );

	if ( explicitLabel ) {
		return {
			explicitLabel,
			fallbackLabels,
			status: 'explicit',
		};
	}

	if ( fallbackLabels.length > 0 ) {
		return {
			fallbackLabels,
			status: 'fallback',
		};
	}

	return {
		fallbackLabels,
		status: 'none',
	};
}

function isExplicitCtaBlock( block: BlockRecord ) {
	if ( hasClassNameToken( getBlockClassName( block ), 'abtest-cta' ) ) {
		return true;
	}

	if ( block.name !== 'core/html' ) {
		return false;
	}

	return /data-abtest-cta(?:=("|')?true\1)?/i.test(
		String( block.attributes.content ?? '' )
	);
}

function getFallbackCtaLabel( block: BlockRecord ) {
	if ( block.name === 'core/button' ) {
		return (
			getPlainTextContent(
				block.attributes.text ?? block.attributes.content
			) || __( 'Button CTA', 'wptypia-ab-test-block' )
		);
	}

	if ( block.name === 'core/paragraph' || block.name === 'core/heading' ) {
		const content = String( block.attributes.content ?? '' );

		if ( /<a\b/i.test( content ) ) {
			return (
				getPlainTextContent( content ) ||
				__( 'Link CTA', 'wptypia-ab-test-block' )
			);
		}
	}

	if ( block.name === 'core/html' ) {
		const content = String( block.attributes.content ?? '' );

		if ( /<a\b/i.test( content ) ) {
			return (
				getPlainTextContent( content ) ||
				__( 'Custom HTML link', 'wptypia-ab-test-block' )
			);
		}

		if (
			/<button\b/i.test( content ) ||
			/role=(["'])button\1/i.test( content ) ||
			/type=(["'])submit\1/i.test( content )
		) {
			return __( 'Custom HTML button', 'wptypia-ab-test-block' );
		}
	}

	return undefined;
}

function getCtaCandidateLabel( block: BlockRecord ) {
	if ( block.name === 'core/button' ) {
		return (
			getPlainTextContent(
				block.attributes.text ?? block.attributes.content
			) || __( 'Button CTA', 'wptypia-ab-test-block' )
		);
	}

	if ( block.name === 'core/html' ) {
		return (
			getPlainTextContent( block.attributes.content ) ||
			__( 'Custom HTML CTA', 'wptypia-ab-test-block' )
		);
	}

	const contentLabel = getPlainTextContent( block.attributes.content );

	if ( contentLabel.length > 0 ) {
		return contentLabel;
	}

	return getBlockSummaryLabel( block );
}

export function getTrackingCtaSummaryText(
	activeVariantKey: VariantKey,
	analysis: VariantCtaAnalysis,
	trackClicks: boolean
) {
	if ( ! trackClicks ) {
		return sprintf(
			/* translators: %s: variant key */
			__(
				'Click tracking is off for Variant %s.',
				'wptypia-ab-test-block'
			),
			activeVariantKey.toUpperCase()
		);
	}

	if ( analysis.status === 'explicit' ) {
		return sprintf(
			/* translators: 1: variant key, 2: CTA label */
			__(
				'Primary CTA selected in Variant %1$s: %2$s.',
				'wptypia-ab-test-block'
			),
			activeVariantKey.toUpperCase(),
			analysis.explicitLabel ??
				__( 'Selected CTA', 'wptypia-ab-test-block' )
		);
	}

	if ( analysis.status === 'fallback' ) {
		return sprintf(
			/* translators: 1: variant key, 2: fallback CTA label */
			__(
				'No explicit CTA in Variant %1$s. Fallback tracking is active for %2$s.',
				'wptypia-ab-test-block'
			),
			activeVariantKey.toUpperCase(),
			analysis.fallbackLabels[ 0 ]
		);
	}

	return sprintf(
		/* translators: %s: variant key */
		__(
			'No explicit CTA in Variant %s, and no fallback link or button is ready yet.',
			'wptypia-ab-test-block'
		),
		activeVariantKey.toUpperCase()
	);
}

export function getTrackingCanvasBadgeText(
	activeVariantKey: VariantKey,
	analysis: VariantCtaAnalysis,
	trackClicks: boolean
) {
	if ( ! trackClicks ) {
		return __( 'Click tracking is off', 'wptypia-ab-test-block' );
	}

	if ( analysis.status === 'explicit' ) {
		return sprintf(
			/* translators: %s: variant key */
			__(
				'Variant %s CTA: Primary CTA selected',
				'wptypia-ab-test-block'
			),
			activeVariantKey.toUpperCase()
		);
	}

	if ( analysis.status === 'fallback' ) {
		return sprintf(
			/* translators: %s: variant key */
			__(
				'Variant %s CTA: Fallback tracking is active',
				'wptypia-ab-test-block'
			),
			activeVariantKey.toUpperCase()
		);
	}

	return sprintf(
		/* translators: %s: variant key */
		__( 'Variant %s CTA: No CTA detected yet', 'wptypia-ab-test-block' ),
		activeVariantKey.toUpperCase()
	);
}

function getBlockClassName( block: BlockRecord ) {
	return typeof block.attributes.className === 'string'
		? block.attributes.className
		: undefined;
}

export function getPlainTextContent( value: unknown ) {
	return String( value ?? '' )
		.replace( /<[^>]+>/g, ' ' )
		.replace( /&nbsp;/g, ' ' )
		.replace( /\s+/g, ' ' )
		.trim();
}

export function collectPrimaryCtaTargets( blocks: BlockRecord[] ) {
	const targets: Array< { className?: string; clientId: string } > = [];

	const visit = ( entries: BlockRecord[] ) => {
		entries.forEach( ( block ) => {
			const blockType = block.name
				? getBlockType( block.name )
				: undefined;

			if ( blockType && blockType.supports?.className !== false ) {
				targets.push( {
					className:
						typeof block.attributes.className === 'string'
							? block.attributes.className
							: undefined,
					clientId: block.clientId,
				} );
			}

			if ( Array.isArray( block.innerBlocks ) ) {
				visit( block.innerBlocks );
			}
		} );
	};

	visit( blocks );

	return targets;
}

export function hasClassNameToken(
	className: string | undefined,
	token: string
) {
	return (
		className?.split( /\s+/ ).some( ( item ) => item.trim() === token ) ??
		false
	);
}

export function toggleClassNameToken(
	className: string | undefined,
	token: string,
	enabled: boolean
) {
	const values = ( className ?? '' )
		.split( /\s+/ )
		.map( ( item ) => item.trim() )
		.filter( Boolean )
		.filter( ( item ) => item !== token );

	if ( enabled ) {
		values.push( token );
	}

	return values.join( ' ' );
}
