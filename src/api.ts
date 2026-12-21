import apiFetch from '@wordpress/api-fetch';
import { callEndpoint, createEndpoint } from '@wp-typia/rest';

import type {
	AbTestBlockReevaluateRequest,
	AbTestBlockReevaluateResponse,
	AbTestBlockStatsRequest,
	AbTestBlockStatsResponse,
} from './api-types';
import { routes } from './api-routes';
import { apiValidators } from './api-validators';

// Core supplies the REST root and nonce, including on sites using plain permalinks.
const reevaluate = createEndpoint<
	AbTestBlockReevaluateRequest,
	AbTestBlockReevaluateResponse
>( {
	...routes.reevaluate,
	validateRequest: apiValidators.reevaluateRequest,
	validateResponse: apiValidators.reevaluateResponse,
} );
const stats = createEndpoint<
	AbTestBlockStatsRequest,
	AbTestBlockStatsResponse
>( {
	...routes.stats,
	validateRequest: apiValidators.statsRequest,
	validateResponse: apiValidators.statsResponse,
} );

export function reevaluateExperiment( request: AbTestBlockReevaluateRequest ) {
	return callEndpoint( reevaluate, request, { fetchFn: apiFetch } );
}

export function fetchStats( request: AbTestBlockStatsRequest ) {
	return callEndpoint( stats, request, { fetchFn: apiFetch } );
}
