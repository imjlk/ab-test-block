import typia from 'typia';

import { toValidationResult, type ValidationResult } from '@wp-typia/rest';
import type {
	AbTestBlockReevaluateRequest,
	AbTestBlockReevaluateResponse,
	AbTestBlockStatsRequest,
	AbTestBlockStatsResponse,
} from './api-types';

const validateReevaluateRequest =
	typia.createValidate< AbTestBlockReevaluateRequest >();
const validateReevaluateResponse =
	typia.createValidate< AbTestBlockReevaluateResponse >();
const validateStatsRequest = typia.createValidate< AbTestBlockStatsRequest >();
const validateStatsResponse =
	typia.createValidate< AbTestBlockStatsResponse >();

export const apiValidators = {
	reevaluateRequest: (
		input: unknown
	): ValidationResult< AbTestBlockReevaluateRequest > =>
		toValidationResult( validateReevaluateRequest( input ) ),
	reevaluateResponse: (
		input: unknown
	): ValidationResult< AbTestBlockReevaluateResponse > =>
		toValidationResult( validateReevaluateResponse( input ) ),
	statsRequest: (
		input: unknown
	): ValidationResult< AbTestBlockStatsRequest > =>
		toValidationResult( validateStatsRequest( input ) ),
	statsResponse: (
		input: unknown
	): ValidationResult< AbTestBlockStatsResponse > =>
		toValidationResult( validateStatsResponse( input ) ),
};
