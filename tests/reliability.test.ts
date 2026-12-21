import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planSample, excludedBy, referringHost } from '../src/lib/planning';
import { sanitizeExperimentAttributes } from '../src/lib/experiment';
import { sendConversion } from '../includes/goals.js';

const rules = sanitizeExperimentAttributes( {} );
const january = Date.UTC( 2026, 0, 1 );

test( 'sample planner uses total daily impressions, absolute rates and the saved time limits', () => {
	const sample = planSample( rules, 5, 6, 1000, january )!;
	assert.deepEqual( sample.counts, [ 8158, 8158 ] );
	assert.equal( sample.total, 16316 );
	assert.equal( sample.days, 17 );
	assert.equal( sample.end, Date.UTC( 2026, 0, 18 ) );
	assert.equal( sample.tooLong, true );
	const faster = planSample(
		{ ...rules, startUTC: '2026-02-01T12:00', endUTC: '2026-02-10T12:00' },
		5,
		6,
		2000,
		january
	)!;
	assert.equal( faster.end, Date.UTC( 2026, 1, 10, 12 ) );
	assert.equal( faster.tooLong, false );
	const uneven = planSample(
		{ ...rules, variantCount: 3, weights: { a: 50, b: 30, c: 20 } },
		5,
		6,
		1000,
		january
	)!;
	assert.ok( uneven.total > sample.total );
	assert.equal( uneven.counts.length, 3 );
	assert.ok( Math.abs( uneven.counts[ 0 ] / uneven.total - 0.5 ) < 0.001 );
	for ( const pair of [
		[ 0, 1 ],
		[ 5, 5 ],
		[ 10, 100 ],
		[ 10, NaN ],
	] ) {
		assert.equal(
			planSample( rules, pair[ 0 ], pair[ 1 ], 1000 ),
			undefined
		);
	}
	assert.equal(
		planSample( { ...rules, weights: { a: 100, b: 0 } }, 5, 6, 1000 ),
		undefined
	);
	assert.equal( planSample( rules, 5, 6, 0 ), undefined );
	assert.equal(
		planSample(
			{
				...rules,
				automaticMetric: 'conversion',
				minimumConversionsPerVariant: 500,
			},
			1,
			20,
			1000,
			january
		)?.total,
		100000
	);
} );

test( 'simulated audience requires every configured filter and an exact domain', () => {
	const filters = {
		...rules,
		deviceTarget: 'desktop' as const,
		loginTarget: 'guest' as const,
		utmSource: 'mail',
		referrerHost: 'shop.example.org',
	};
	assert.deepEqual(
		excludedBy(
			filters,
			'desktop',
			'guest',
			' MAIL ',
			'https://Shop.example.org/a?campaign=x'
		),
		{ device: false, login: false, source: false, host: false }
	);
	assert.deepEqual(
		excludedBy( filters, 'mobile', 'member', 'mail2', 'example.org' ),
		{ device: true, login: true, source: true, host: true }
	);
	assert.equal(
		excludedBy( filters, 'desktop', 'guest', 'mail', '' ).host,
		true
	);
	assert.equal( referringHost( 'not a domain' ), undefined );
	assert.equal( referringHost( 'ftp://example.org' ), undefined );
	assert.deepEqual(
		Object.values( excludedBy( rules, 'mobile', 'member', '', '' ) ),
		[ false, false, false, false ]
	);
} );

test( 'retry network and transient failures with one receipt, stop on permanent rejection and expiry', async () => {
	const saved = new Map< string, string >();
	let requests = 0;
	let responses = [ 0, 429, 503, 200 ];
	const payload = {
		blockInstanceId: 'attempt01',
		experimentId: 'event',
		postId: 7,
		goalKey: 'lead',
		variant: 'a' as const,
		variantCount: 2 as const,
		evaluationWindowDays: 7,
		timestamp: 1,
		eventType: 'conversion' as const,
		publicWriteToken:
			String( Math.floor( Date.now() / 1000 ) + 90 ) + '.test',
		conversionId: 'a'.repeat( 32 ),
	};
	const browser = {
		location: new URL( 'https://example.test/' ),
		sessionStorage: {
			getItem: ( k: string ) => saved.get( k ),
			setItem: ( k: string, v: string ) => saved.set( k, v ),
			removeItem: ( k: string ) => saved.delete( k ),
		},
		setTimeout: ( f: () => void, ms: number ) => {
			if ( ms !== 8000 ) {
				queueMicrotask( f );
			}
			return 1;
		},
		clearTimeout: () => {},
		fetch: async ( url: URL, options: { body: string } ) => {
			requests++;
			assert.equal( url.origin, 'https://example.test' );
			assert.deepEqual( JSON.parse( options.body ), payload );
			const status = responses.shift();
			if ( ! status ) {
				throw new Error( 'offline' );
			}
			return new Response(
				JSON.stringify( { ...payload, accepted: true, counted: true } ),
				{ status }
			);
		},
	};
	Object.defineProperty( globalThis, 'window', {
		value: browser,
		configurable: true,
	} );
	try {
		const operation = sendConversion( '/event', payload );
		assert.equal( sendConversion( '/event', payload ), operation );
		assert.ok( await operation );
		assert.equal( requests, 4 );
		assert.equal( saved.size, 0 );
		responses = [ 403, 200 ];
		await sendConversion( '/event', payload );
		assert.equal( requests, 5 );
		await sendConversion( 'https://other.test/event', payload );
		await sendConversion( '/event', {
			...payload,
			publicWriteToken: '1.test',
		} );
		assert.equal( requests, 5 );
		responses = [ 503, 503, 503, 503, 200 ];
		await sendConversion( '/event', payload );
		assert.equal( requests, 9 );
		assert.equal( saved.size, 0 );
	} finally {
		Reflect.deleteProperty( globalThis, 'window' );
	}
} );
