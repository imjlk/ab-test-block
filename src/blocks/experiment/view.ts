import {
	conversionId,
	resumeConversions,
	sendConversion,
} from '../../../includes/goals.js';
import typia from 'typia';
import { assignCached } from './assignment';
import { getContext, getElement, store } from '@wordpress/interactivity';

import { getVariantKeys, normalizeWeights } from '../../lib/experiment';
import { isVariantKey } from '../../lib/ids';
import type {
	AbTestBlockRecordEventRequest,
	AbTestBlockRecordEventResponse,
} from '../../api-types';
import type {
	AbTestBrowserEventPayload,
	AbTestBrowserStatsPayload,
	AbTestStatsResponse,
	AbTestViewContext,
	AssignmentSource,
	BrowserLayerEventName,
	EventType,
	VariantKey,
} from '../../types';

const isEventResponse = typia.createIs< AbTestBlockRecordEventResponse >();

const CTA_MARKER_SELECTOR = '.abtest-cta, [data-abtest-cta]';
const CTA_FALLBACK_SELECTOR =
	'a, button, [role="button"], input[type="submit"]';

// The navigation block may hydrate the page before our module arrives on
// WordPress 6.9. Both paths must share one observer and one set of listeners.
const mounted = new WeakMap< HTMLElement, () => void >();

function mountOnce( element: HTMLElement, context: AbTestViewContext ) {
	const current = mounted.get( element );
	if ( current ) {
		return current;
	}
	const cleanup = mountDelivery( element, context );
	const remove = () => {
		if ( mounted.get( element ) === remove ) {
			cleanup?.();
			mounted.delete( element );
		}
	};
	mounted.set( element, remove );
	return remove;
}

store( 'abtest-block', {
	callbacks: {
		mount() {
			const element = getElement().ref;
			if ( element ) {
				return mountOnce( element, getContext< AbTestViewContext >() );
			}
		},
	},
} );

function resumeLateBlocks() {
	const recovered = new Map< HTMLElement, () => void >();
	for ( const element of document.querySelectorAll< HTMLElement >(
		'.wp-block-abtest-block-test[data-wp-interactive="abtest-block"][data-wp-init="callbacks.mount"][data-wp-context]'
	) ) {
		if ( mounted.has( element ) || ! element.isConnected ) {
			continue;
		}
		try {
			const context = JSON.parse(
				element.dataset.wpContext || '{}'
			) as AbTestViewContext;
			if (
				! context.eventUrl ||
				[ context.eventUrl, context.assignmentUrl ].some(
					( url ) =>
						url &&
						new URL( url, window.location.href ).origin !==
							window.location.origin
				)
			) {
				continue;
			}
			recovered.set( element, mountOnce( element, context ) );
		} catch {
			// Leave the server-rendered content usable on malformed or stale pages.
		}
	}
	if ( recovered.size ) {
		const observer = new MutationObserver( () => {
			for ( const [ node, dispose ] of recovered ) {
				if ( ! node.isConnected || mounted.get( node ) !== dispose ) {
					dispose();
					recovered.delete( node );
				}
			}
			if ( ! recovered.size ) {
				observer.disconnect();
			}
		} );
		observer.observe( document.body, { childList: true, subtree: true } );
	}
}

// Give the standard Interactivity API callback the first opportunity to run.
const checkMounts = () => window.setTimeout( resumeLateBlocks, 150 );
if ( document.readyState === 'loading' ) {
	document.addEventListener( 'DOMContentLoaded', checkMounts, {
		once: true,
	} );
} else {
	checkMounts();
}

function mountDelivery( element: HTMLElement, context: AbTestViewContext ) {
	if ( context.frontRenderMode !== 'cache' ) {
		return mountVariant( element, context );
	}
	const controller = new AbortController();
	let unmount: ( () => void ) | undefined;
	const timer = window.setTimeout( () => controller.abort(), 1400 );
	void assignCached( element, context, controller.signal )
		.then( ( live ) => {
			if ( live && ! controller.signal.aborted ) {
				unmount = mountVariant( element, live );
			}
		} )
		.catch( () => {} )
		.finally( () => {
			window.clearTimeout( timer );
			element.dataset.abtestReady = 'true';
		} );
	return () => {
		controller.abort();
		window.clearTimeout( timer );
		unmount?.();
	};
}

function mountVariant( element: HTMLElement, context: AbTestViewContext ) {
	const { resolvedVariant: variant, resolvedSource: source } = context;
	if ( ! variant || ! source ) {
		return;
	}
	element.dataset.abtestReady = 'true';
	const active = element.querySelector< HTMLElement >(
		`:scope > .wp-block-abtest-block-test__runtime-variants > [data-abtest-variant="${ variant }"]`
	);
	if ( ! active || context.isPreview || context.initialError ) {
		return;
	}

	context.variantKeys = getVariantKeys( context.variantCount );
	context.weights = normalizeWeights( context.weights, context.variantCount );
	if (
		context.stickyAssignment &&
		( source === 'sticky' || source === 'weighted-random' )
	) {
		const legacy = readLegacyStickyAssignment( context );
		if (
			source === 'weighted-random' &&
			legacy &&
			legacy !== variant &&
			shouldReloadAfterLegacyMigration( context )
		) {
			persistStickyAssignment( context, legacy );
			if ( readStickyCookie( context ) === legacy ) {
				window.location.reload();
				return;
			}
		}
		persistStickyAssignment( context, variant );
	}

	emitEventOutputs( context, 'abtest:assigned', variant, source, false );
	if ( source.endsWith( '-winner' ) ) {
		emitEventOutputs(
			context,
			'abtest:winner_applied',
			variant,
			source,
			false
		);
	}

	// State belongs to this mounted block, even across client navigation.
	const sent = new Set< EventType >();
	const storageKey =
		'abtest-goal:' + context.postId + ':' + context.blockInstanceId;
	const goal = context.trackImpressions && context.goalKey;
	const exposureId = goal ? conversionId() : undefined;
	if ( goal ) {
		resumeConversions( context.eventUrl, goal );
	}
	function rememberGoal( payload: AbTestBlockRecordEventRequest ) {
		try {
			window.sessionStorage.setItem(
				storageKey,
				JSON.stringify( { ...payload, conversionId: exposureId } )
			);
		} catch {
			// Same-page completions still work without browser storage.
		}
	}
	const track = async ( eventType: EventType ) => {
		if ( sent.has( eventType ) || ! context.publicWriteToken ) {
			return;
		}
		sent.add( eventType );
		// A CTA click demonstrates exposure even before the timer expires.
		// Reserve both events synchronously so a delayed observer cannot
		// submit a second impression while the keepalive request is in flight.
		const includeImpression =
			eventType !== 'impression' &&
			context.trackImpressions &&
			! sent.has( 'impression' );
		if ( includeImpression ) {
			sent.add( 'impression' );
		}
		const payload: AbTestBlockRecordEventRequest = {
			...( includeImpression ? { includeImpression: true } : {} ),
			...( goal ? { goalKey: goal } : {} ),
			blockInstanceId: context.blockInstanceId,
			evaluationWindowDays: context.evaluationWindowDays,
			eventType,
			experimentId: context.experimentId,
			postId: context.postId,
			publicWriteToken: context.publicWriteToken,
			source,
			timestamp: Math.floor( Date.now() / 1000 ),
			variantCount: context.variantCount,
			variant,
		};

		if ( goal && eventType === 'conversion' ) {
			payload.conversionId = exposureId;
		} else if (
			goal &&
			( eventType === 'impression' || includeImpression )
		) {
			// Reserve before a CTA can navigate the tab to a completion page.
			rememberGoal( payload );
		}
		try {
			let data: unknown;
			if ( eventType === 'conversion' ) {
				data = await sendConversion( context.eventUrl, payload );
			} else {
				const response = await window.fetch( context.eventUrl, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify( payload ),
					credentials: 'same-origin',
					keepalive: true,
				} );
				if ( ! response.ok ) {
					return;
				}
				data = await response.json();
			}
			if (
				! isEventResponse( data ) ||
				! data.accepted ||
				! data.counted ||
				data.blockInstanceId !== payload.blockInstanceId ||
				data.experimentId !== payload.experimentId ||
				data.postId !== payload.postId ||
				data.variant !== variant ||
				data.eventType !== eventType
			) {
				return;
			}
			if ( includeImpression && data.impressionIncluded ) {
				emitEventOutputs(
					context,
					'abtest:impression',
					variant,
					source,
					false,
					'impression'
				);
			}
			emitEventOutputs(
				context,
				`abtest:${ eventType }`,
				variant,
				source,
				false,
				eventType
			);
			if ( data.stats ) {
				emitStatsOutputs(
					context,
					variant,
					source,
					false,
					eventType,
					data.stats
				);
			}
			if (
				data.winnerStatus &&
				( data.winnerStatus !== context.winnerEvaluation.status ||
					data.winner !== context.winnerEvaluation.winner )
			) {
				context.winnerEvaluation.status = data.winnerStatus;
				context.winnerEvaluation.winner = data.winner;
				emitEventOutputs(
					context,
					'abtest:winner_changed',
					data.winner ?? variant,
					source,
					false
				);
			}
		} catch {
			// A blocked request must never replace the visitor's content.
		}
	};
	const onClick = ( event: Event ) => {
		const target = event.target;
		if (
			! ( target instanceof Element ) ||
			target.closest( '[data-abtest-variant]' ) !== active
		) {
			return;
		}
		const selector = active.querySelector( CTA_MARKER_SELECTOR )
			? CTA_MARKER_SELECTOR
			: CTA_FALLBACK_SELECTOR;
		const trigger = target.closest( selector );
		if ( trigger && active.contains( trigger ) ) {
			void track( 'click' );
		}
	};
	if ( context.trackClicks ) {
		active.addEventListener( 'click', onClick );
	}
	const onConversion = ( event: Event ) => {
		if (
			goal &&
			( event as CustomEvent ).detail?.goal === goal &&
			( sent.has( 'impression' ) || sent.has( 'click' ) )
		) {
			void track( 'conversion' );
		}
	};
	if ( goal ) {
		window.addEventListener( 'abtest:convert', onConversion );
	}
	const cleanup = context.trackImpressions
		? observeImpression( active, () => void track( 'impression' ) )
		: undefined;
	return () => {
		active.removeEventListener( 'click', onClick );
		window.removeEventListener( 'abtest:convert', onConversion );
		cleanup?.();
	};
}

function observeImpression( element: HTMLElement, count: () => void ) {
	if ( typeof window.IntersectionObserver !== 'function' ) {
		return;
	}
	let visible = false;
	let timer: number | undefined;
	let observer: IntersectionObserver | undefined;
	let stopped = false;
	let threshold = 0;
	const resize =
		typeof ResizeObserver === 'function'
			? new ResizeObserver( measure )
			: undefined;

	function cleanup() {
		stopped = true;
		window.clearTimeout( timer );
		observer?.disconnect();
		resize?.disconnect();
		window.removeEventListener( 'resize', measure );
		document.removeEventListener( 'visibilitychange', update );
	}
	function update() {
		window.clearTimeout( timer );
		if ( visible && ! document.hidden && ! stopped ) {
			timer = window.setTimeout( () => {
				if (
					element.isConnected &&
					visible &&
					! document.hidden &&
					! stopped
				) {
					cleanup();
					count();
				}
			}, 1000 );
		}
	}
	function measure() {
		if ( stopped ) {
			return;
		}
		const { width, height } = element.getBoundingClientRect();
		// Require half of the area that can fit on this screen. A two-screen
		// section would otherwise never meet a fixed 50% intersection ratio.
		const next =
			width && height
				? 0.5 *
				  Math.min( 1, window.innerHeight / height ) *
				  Math.min( 1, window.innerWidth / width )
				: 0;
		if ( threshold === next ) {
			return;
		}
		threshold = next;
		visible = false;
		update();
		observer?.disconnect();
		if ( ! threshold ) {
			return;
		}
		observer = new window.IntersectionObserver(
			( entries, source ) => {
				if ( source !== observer || stopped ) {
					return;
				}
				for ( const entry of entries ) {
					visible =
						entry.isIntersecting &&
						entry.intersectionRatio >= threshold;
					update();
				}
			},
			{ threshold: [ 0, threshold ] }
		);
		observer.observe( element );
	}
	resize?.observe( element );
	window.addEventListener( 'resize', measure );
	document.addEventListener( 'visibilitychange', update );
	measure();
	return cleanup;
}

function readLegacyStickyAssignment(
	context: AbTestViewContext
): VariantKey | undefined {
	if ( typeof window === 'undefined' || ! context.stickyStorageKey ) {
		return undefined;
	}

	try {
		const storedValue = window.localStorage.getItem(
			context.stickyStorageKey
		);
		if (
			isVariantKey( storedValue ) &&
			context.variantKeys.includes( storedValue )
		) {
			return storedValue;
		}
	} catch ( error ) {
		void error;
	}

	return undefined;
}

function readStickyCookie(
	context: AbTestViewContext
): VariantKey | undefined {
	if ( typeof document === 'undefined' || ! context.stickyCookieName ) {
		return undefined;
	}

	const cookieEntry = document.cookie
		.split( ';' )
		.map( ( entry ) => entry.trim() )
		.find( ( entry ) =>
			entry.startsWith( `${ context.stickyCookieName }=` )
		);

	if ( ! cookieEntry ) {
		return undefined;
	}

	const value = cookieEntry.slice( context.stickyCookieName.length + 1 );

	return isVariantKey( value ) && context.variantKeys.includes( value )
		? value
		: undefined;
}

function persistStickyAssignment(
	context: AbTestViewContext,
	variant: VariantKey
) {
	if ( typeof document === 'undefined' || ! context.stickyCookieName ) {
		return;
	}

	try {
		const segments = [
			`${ context.stickyCookieName }=${ encodeURIComponent( variant ) }`,
			'path=/',
			`max-age=${
				Math.max( 1, Number( context.stickyCookieTtlDays ?? 30 ) ) *
				24 *
				60 *
				60
			}`,
			'samesite=lax',
		];

		if ( window.location.protocol === 'https:' ) {
			segments.push( 'secure' );
		}

		document.cookie = segments.join( '; ' );
	} catch ( error ) {
		void error;
	}
}

function emitEventOutputs(
	context: AbTestViewContext,
	eventName: BrowserLayerEventName,
	variant: VariantKey,
	source: AssignmentSource,
	preview: boolean,
	eventType?: EventType
) {
	const payload: AbTestBrowserEventPayload = {
		blockInstanceId: context.blockInstanceId,
		eventType,
		experimentId: context.experimentId,
		postId: context.postId,
		preview,
		source,
		timestamp: Math.floor( Date.now() / 1000 ),
		variant,
		variantCount: context.variantCount,
		weights: context.weights,
		winner: context.winnerEvaluation.winner,
		winnerMode: context.winnerMode,
	};

	if ( context.emitBrowserEvents && typeof window !== 'undefined' ) {
		window.dispatchEvent(
			new CustomEvent( eventName, { detail: payload } )
		);
	}

	if ( context.emitKexpLayer && typeof window !== 'undefined' ) {
		const kexpLayer = (
			window as Window & {
				kexpLayer?: Array< unknown >;
			}
		 ).kexpLayer;
		if ( Array.isArray( kexpLayer ) ) {
			kexpLayer.push( payload );
		}
	}

	if ( context.emitDataLayer && typeof window !== 'undefined' ) {
		const dataLayer = (
			window as Window & {
				dataLayer?: Array< unknown >;
			}
		 ).dataLayer;
		if ( Array.isArray( dataLayer ) ) {
			dataLayer.push( {
				...payload,
				event: eventName.replace( ':', '_' ),
			} );
		}
	}

	if (
		context.emitClarityHook &&
		typeof window !== 'undefined' &&
		typeof (
			window as unknown as Window & {
				clarity?: (
					command: string,
					key: string,
					value: string
				) => void;
			}
		 ).clarity === 'function'
	) {
		(
			window as unknown as Window & {
				clarity: (
					command: string,
					key: string,
					value: string
				) => void;
			}
		 ).clarity( 'set', `abtest_${ context.experimentId }`, variant );
	}
}

function emitStatsOutputs(
	context: AbTestViewContext,
	variant: VariantKey,
	source: AssignmentSource,
	preview: boolean,
	eventType: EventType,
	stats: AbTestStatsResponse
) {
	const payload: AbTestBrowserStatsPayload = {
		blockInstanceId: context.blockInstanceId,
		eventType,
		experimentId: context.experimentId,
		postId: context.postId,
		preview,
		source,
		stats,
		timestamp: Math.floor( Date.now() / 1000 ),
		variant,
		variantCount: context.variantCount,
		weights: context.weights,
		winner: context.winnerEvaluation.winner,
		winnerMode: context.winnerMode,
	};

	if ( context.emitBrowserEvents && typeof window !== 'undefined' ) {
		window.dispatchEvent(
			new CustomEvent( 'abtest:stats', { detail: payload } )
		);
	}

	if ( context.emitKexpLayer && typeof window !== 'undefined' ) {
		const kexpLayer = (
			window as Window & {
				kexpLayer?: Array< unknown >;
			}
		 ).kexpLayer;
		if ( Array.isArray( kexpLayer ) ) {
			kexpLayer.push( payload );
		}
	}

	if ( context.emitDataLayer && typeof window !== 'undefined' ) {
		const dataLayer = (
			window as Window & {
				dataLayer?: Array< unknown >;
			}
		 ).dataLayer;
		if ( Array.isArray( dataLayer ) ) {
			dataLayer.push( {
				...payload,
				event: 'abtest_stats',
			} );
		}
	}
}

function shouldReloadAfterLegacyMigration( context: AbTestViewContext ) {
	if ( typeof window === 'undefined' || ! context.stickyCookieName ) {
		return false;
	}

	const markerKey = `abtest-migrated:${ context.stickyCookieName }`;

	try {
		if ( window.sessionStorage.getItem( markerKey ) === '1' ) {
			return false;
		}

		window.sessionStorage.setItem( markerKey, '1' );
		return true;
	} catch ( error ) {
		void error;
		return false;
	}
}
