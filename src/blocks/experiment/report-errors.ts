import { __ } from '@wordpress/i18n';
import type { EndpointValidationTarget } from '@wp-typia/rest';

export function reportValidationMessage( result: {
	validationTarget: EndpointValidationTarget;
	errors: readonly { path: string }[];
} ) {
	if ( result.validationTarget === 'response' ) {
		return __(
			'WordPress returned an invalid report. Refresh the page and try again.',
			'wptypia-ab-test-block'
		);
	}
	const path = result.errors[ 0 ]?.path ?? '';
	if (
		/\.(evaluationWindowDays|minimumClicksPerVariant|minimumImpressionsPerVariant)$/.test(
			path
		)
	) {
		return __(
			'Check the reporting period and minimum counts.',
			'wptypia-ab-test-block'
		);
	}
	return __( 'Check the block settings.', 'wptypia-ab-test-block' );
}
