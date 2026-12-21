/** Bounded same-tab delivery. Never take the destination from browser storage. */
const prefix = 'abtest-retry:';
const sending = new Map();
const limit = 4;

export function conversionId() {
	return Array.from(
		window.crypto.getRandomValues( new Uint8Array( 16 ) ),
		( n ) => n.toString( 16 ).padStart( 2, '0' )
	).join( '' );
}

function valid( payload ) {
	return (
		Number( String( payload?.publicWriteToken ).split( '.' )[ 0 ] ) >
		Date.now() / 1000
	);
}

function save( key, item ) {
	try {
		if ( item ) {
			window.sessionStorage.setItem( key, JSON.stringify( item ) );
		} else {
			window.sessionStorage.removeItem( key );
		}
		return true;
	} catch {
		// With storage disabled the mounted page can still retry in memory.
		return false;
	}
}

function read( key ) {
	try {
		return JSON.parse( window.sessionStorage.getItem( key ) );
	} catch {
		return null;
	}
}

function clearExposure( payload ) {
	const key = 'abtest-goal:' + payload.postId + ':' + payload.blockInstanceId;
	const existing = read( key );
	if (
		existing &&
		( existing.conversionId === payload.conversionId ||
			( ! existing.conversionId &&
				existing.publicWriteToken === payload.publicWriteToken ) )
	) {
		save( key );
	}
}

async function deliver( url, item ) {
	const { payload } = item;
	const key = prefix + payload.conversionId;
	while ( valid( payload ) && item.attempt < limit ) {
		const wait = item.next - Date.now();
		if ( wait > 0 ) {
			await new Promise( ( resolve ) =>
				window.setTimeout( resolve, wait )
			);
		}
		if ( ! valid( payload ) ) {
			break;
		}
		item.attempt++;
		item.next = Date.now() + 1000 * 3 ** ( item.attempt - 1 );
		if ( save( key, item ) ) {
			clearExposure( payload );
		}
		const abort = new AbortController();
		const timer = window.setTimeout( () => abort.abort(), 8000 );
		try {
			const response = await window.fetch( url, {
				method: 'POST',
				credentials: 'same-origin',
				keepalive: true,
				signal: abort.signal,
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify( payload ),
			} );
			if ( response.ok ) {
				const data = await response.json();
				if (
					data?.accepted === true &&
					data.postId === payload.postId &&
					data.blockInstanceId === payload.blockInstanceId &&
					data.experimentId === payload.experimentId &&
					data.variant === payload.variant &&
					data.eventType === 'conversion'
				) {
					save( key );
					clearExposure( payload );
					return data;
				}
			} else if (
				response.status < 500 &&
				! [ 408, 429 ].includes( response.status )
			) {
				break;
			} else {
				const retry = response.headers.get( 'Retry-After' );
				if ( retry ) {
					const after = /^\d+$/.test( retry )
						? Date.now() + Number( retry ) * 1000
						: Date.parse( retry );
					if ( Number.isFinite( after ) && after > item.next ) {
						item.next = Math.min(
							after,
							Number(
								payload.publicWriteToken.split( '.' )[ 0 ]
							) * 1000
						);
						save( key, item );
					}
				}
			}
		} catch {
			// A lost response can follow a successful write. Reuse the same ID.
		} finally {
			window.clearTimeout( timer );
		}
	}
	save( key );
	clearExposure( payload );
}

export function sendConversion( endpoint, payload, attempt = 0, next = 0 ) {
	const url = new URL( endpoint, window.location.href );
	const id = payload.conversionId;
	if (
		url.origin !== window.location.origin ||
		payload.eventType !== 'conversion' ||
		! /^[a-f0-9]{32}$/.test( id ) ||
		! Number.isInteger( attempt ) ||
		attempt < 0 ||
		! Number.isFinite( next ) ||
		next > Date.now() + 3600000
	) {
		return Promise.resolve();
	}
	if ( ! sending.has( id ) ) {
		sending.set(
			id,
			deliver( url, { payload, attempt, next } ).finally( () =>
				sending.delete( id )
			)
		);
	}
	return sending.get( id );
}

export function resumeConversions( endpoint, goal, marker = false ) {
	try {
		for ( const key of Object.keys( window.sessionStorage ) ) {
			const queued = key.startsWith( prefix );
			if (
				! queued &&
				( ! marker || ! key.startsWith( 'abtest-goal:' ) )
			) {
				continue;
			}
			const item = read( key );
			const payload = queued ? item?.payload : item;
			if ( ! valid( payload ) ) {
				save( key );
			} else if ( payload.goalKey === goal ) {
				if ( queued ) {
					void sendConversion(
						endpoint,
						payload,
						item.attempt,
						item.next
					);
				} else {
					void sendConversion( endpoint, {
						...payload,
						conversionId: payload.conversionId || conversionId(),
						eventType: 'conversion',
						includeImpression: false,
						timestamp: Math.floor( Date.now() / 1000 ),
					} );
				}
			}
		}
	} catch {
		// Storage may be unavailable. The confirmation page must still work.
	}
}

if (
	typeof document !== 'undefined' &&
	! new URLSearchParams( window.location.search ).has( 'abtest' )
) {
	for ( const marker of document.querySelectorAll(
		'[data-abtest-complete]'
	) ) {
		const { abtestEndpoint, abtestComplete } = marker.dataset;
		if (
			abtestEndpoint &&
			abtestComplete &&
			! marker.dataset.abtestConsumed
		) {
			marker.dataset.abtestConsumed = 'true';
			resumeConversions( abtestEndpoint, abtestComplete, true );
		}
	}
}
