import { __, sprintf } from '@wordpress/i18n';
import type { AssignmentSource, VariantKey } from '../types';

export function getAssignmentSourceLabel( source: AssignmentSource ) {
	switch ( source ) {
		case 'query-preview':
			return __( 'preview override', 'wptypia-ab-test-block' );
		case 'locked-winner':
			return __( 'locked winner', 'wptypia-ab-test-block' );
		case 'manual-winner':
			return __( 'manual winner', 'wptypia-ab-test-block' );
		case 'automatic-winner':
			return __( 'automatic winner', 'wptypia-ab-test-block' );
		case 'sticky':
			return __( 'sticky assignment', 'wptypia-ab-test-block' );
		case 'weighted-random':
		default:
			return __( 'traffic split', 'wptypia-ab-test-block' );
	}
}

export function formatRuntimeLabel(
	experimentId: string,
	variant?: VariantKey,
	source?: AssignmentSource,
	fallback?: string
) {
	if ( ! variant || ! source ) {
		return fallback ? `${ experimentId }: ${ fallback }` : '';
	}

	return sprintf(
		/* translators: 1: experiment ID, 2: variant letter, 3: how this version was selected. */
		__( '%1$s: Variant %2$s (%3$s)', 'wptypia-ab-test-block' ),
		experimentId,
		variant.toUpperCase(),
		getAssignmentSourceLabel( source )
	);
}

export function variantName( key: VariantKey ) {
	return sprintf(
		/* translators: %s: variant key */
		__( 'Variant %s', 'wptypia-ab-test-block' ),
		key.toUpperCase()
	);
}

export function editorLocale() {
	return document.documentElement.lang || 'en-US';
}
