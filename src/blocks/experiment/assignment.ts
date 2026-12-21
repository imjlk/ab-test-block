import typia from 'typia';
import { isVariantKey } from '../../lib/ids';
import type {
	AbTestAssignRequest,
	AbTestAssignResponse,
} from '../../api-types';
import type { AbTestViewContext } from '../../types';

const matches = typia.createIs< AbTestAssignResponse >();

function previewKey( context: AbTestViewContext ) {
	const params = new URLSearchParams( window.location.search );
	const [ id, scoped ] = ( params.get( 'abtest' ) ?? '' ).split( ':' );
	const key =
		id === context.experimentId && scoped
			? scoped
			: params.get( context.previewQueryKey );
	return isVariantKey( key ) ? key : undefined;
}

// Never store this response in a page cache. A failed or stale assignment
// leaves the first variant usable without starting a measurement.
export async function assignCached(
	element: HTMLElement,
	context: AbTestViewContext,
	signal: AbortSignal
) {
	if (
		! context.assignmentUrl ||
		! context.revision ||
		context.initialError
	) {
		return;
	}
	// Forward only the configured match, never the original URL.
	const params = new URLSearchParams( window.location.search );
	const source = params.get( 'utm_source' )?.trim().toLowerCase();
	const host = document.referrer
		? new URL( document.referrer ).hostname.toLowerCase()
		: '';
	const body: AbTestAssignRequest = {
		...( context.utmSource && context.utmSource === source
			? { utmSource: source }
			: {} ),
		...( context.referrerHost && context.referrerHost === host
			? { referrerHost: host }
			: {} ),
		postId: context.postId,
		blockInstanceId: context.blockInstanceId,
		experimentId: context.experimentId,
		revision: context.revision,
		preview: previewKey( context ),
	};
	const response = await window.fetch( context.assignmentUrl, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		credentials: 'same-origin',
		cache: 'no-store',
		signal,
		body: JSON.stringify( body ),
	} );
	if ( ! response.ok ) {
		return;
	}
	const data: unknown = await response.json();
	if ( ! matches( data ) || signal.aborted || ! element.isConnected ) {
		return;
	}
	const variants = Array.from(
		element.querySelectorAll< HTMLElement >(
			':scope > .wp-block-abtest-block-test__runtime-variants > [data-abtest-variant]'
		)
	);
	if (
		! variants.some(
			( node ) => node.dataset.abtestVariant === data.variant
		)
	) {
		return;
	}
	for ( const node of variants ) {
		const active = node.dataset.abtestVariant === data.variant;
		node.hidden = ! active;
		node.dataset.abtestActive = String( active );
	}
	if ( data.label ) {
		const label = document.createElement( 'p' );
		label.className = 'wp-block-abtest-block-test__runtime-label';
		label.textContent = data.label;
		element.prepend( label );
	}
	element.dataset.abtestReady = 'true';
	if ( ! data.tracking || data.source === 'query-preview' ) {
		return;
	}
	return {
		...context,
		resolvedVariant: data.variant,
		resolvedSource: data.source,
		publicWriteToken: data.publicWriteToken,
		stickyCookieTtlDays: data.stickyCookieTtlDays,
		stickyAssignment: !! data.stickyCookieTtlDays,
		winnerEvaluation: {
			status: data.winnerStatus,
			winner: data.winner,
			metric: context.automaticMetric,
			reasonCode: 'insufficient-data',
			windowDays: context.evaluationWindowDays,
			variants: [],
		},
	} satisfies AbTestViewContext;
}
