import { __ } from '@wordpress/i18n';
import {
	createAttributeUpdater as createValidatedAttributeUpdater,
	toValidationResult,
	toValidationState,
	type ValidationResult,
	type ValidationState,
} from '@wp-typia/block-runtime/validation';
import typia from 'typia';

import type { AbTestExperimentAttributes } from '../../types';
import {
	sanitizeExperimentAttributes,
	sumWeights,
	getVariantKeys,
} from '../../lib/experiment';

const validate = typia.createValidate< AbTestExperimentAttributes >();

export function validateExperimentAttributes(
	attributes: AbTestExperimentAttributes
): ValidationResult< AbTestExperimentAttributes > {
	return toValidationResult( validate( attributes ) );
}

export function sanitizeParentAttributes(
	attributes: Partial< AbTestExperimentAttributes >,
	missingInstanceId?: string
): AbTestExperimentAttributes {
	return sanitizeExperimentAttributes( attributes, missingInstanceId );
}

export function getExperimentValidationState(
	attributes: AbTestExperimentAttributes
): ValidationState< AbTestExperimentAttributes > {
	const validationState = toValidationState(
		validateExperimentAttributes( attributes )
	);
	const typiaErrorMessages = validationState.isValid
		? []
		: [ __( 'Check the block settings.', 'wptypia-ab-test-block' ) ];
	const businessRuleErrors = validateBusinessRules( attributes );

	return {
		...validationState,
		errorMessages: [ ...typiaErrorMessages, ...businessRuleErrors ],
		isValid: validationState.isValid && businessRuleErrors.length === 0,
	};
}

export function getExperimentValidationErrors(
	attributes: AbTestExperimentAttributes
): string[] {
	return getExperimentValidationState( attributes ).errorMessages;
}

export function createExperimentAttributeUpdater(
	attributes: AbTestExperimentAttributes,
	setAttributes: ( attrs: Partial< AbTestExperimentAttributes > ) => void
) {
	return createValidatedAttributeUpdater(
		attributes,
		setAttributes,
		validateExperimentAttributes
	);
}

function validateBusinessRules(
	attributes: AbTestExperimentAttributes
): string[] {
	const errors: string[] = [];
	const variantKeys = getVariantKeys( attributes.variantCount );

	if ( sumWeights( attributes.weights, attributes.variantCount ) !== 100 ) {
		errors.push(
			__(
				'Traffic allocation weights must sum to 100.',
				'wptypia-ab-test-block'
			)
		);
	}

	if (
		attributes.winnerMode === 'manual' &&
		( ! attributes.manualWinner ||
			! variantKeys.includes( attributes.manualWinner ) )
	) {
		errors.push(
			__(
				'Manual winner must match one of the active variants.',
				'wptypia-ab-test-block'
			)
		);
	}

	if ( attributes.previewQueryKey.trim().length < 1 ) {
		errors.push(
			__( 'Preview query key is required.', 'wptypia-ab-test-block' )
		);
	}

	if ( attributes.blockInstanceId.trim().length < 8 ) {
		errors.push(
			__(
				'Block instance ID must be at least 8 characters.',
				'wptypia-ab-test-block'
			)
		);
	}

	return errors;
}
