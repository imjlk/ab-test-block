import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailySeries, relativeLift } from '../src/lib/trends';
import { sanitizeExperimentAttributes } from '../src/lib/experiment';
import { checkSetup } from '../src/blocks/experiment/setup-checks';
import type { AbTestReport } from '../src/api-types';
import type { BlockRecord } from '../src/blocks/experiment/editor-types';
import type { VariantKey } from '../src/types';

test( 'daily rates distinguish zero clicks from no data and invalid historical counts across UTC month boundaries', () => {
	const report: AbTestReport = {
		through: '2024-03-01',
		reasonCode: 'invalid-data',
		minimumActiveDays: 3,
		intervals: [],
		daily: [
			{ date: '2024-02-27', variantKey: 'a', impressions: 10, clicks: 0 },
			{ date: '2024-02-29', variantKey: 'a', impressions: 2, clicks: 3 },
			{ date: '2024-03-01', variantKey: 'a', impressions: 8, clicks: 2 },
			{ date: '2024-03-01', variantKey: 'c', impressions: 4, clicks: 3 },
		],
	};
	const keys: VariantKey[] = [ 'a', 'b', 'c' ];
	const rates = dailySeries( report, keys, 4, 'ctr' );
	assert.deepEqual( rates.dates, [
		'2024-02-27',
		'2024-02-28',
		'2024-02-29',
		'2024-03-01',
	] );
	assert.deepEqual( rates.series[ 0 ].values, [ 0, null, null, 0.25 ] );
	assert.deepEqual( rates.series[ 1 ].values, [ null, null, null, null ] );
	assert.deepEqual( rates.series[ 2 ].values, [ null, null, null, 0.75 ] );
	assert.deepEqual(
		dailySeries( report, keys, 4, 'clicks' ).series[ 0 ].values,
		[ 0, 0, 3, 2 ]
	);
	assert.deepEqual(
		dailySeries( report, keys, 1, 'impressions' ).series[ 0 ].values,
		[ 8 ]
	);
	assert.equal(
		dailySeries( report, keys, 365, 'ctr' ).series[ 1 ].values.length,
		365
	);
} );

test( 'relative lift is unavailable without a positive baseline', () => {
	assert.equal( relativeLift( 0, 0.3 ), undefined );
	assert.equal( relativeLift( 0.1, undefined ), undefined );
	assert.equal( relativeLift( 0.1, 0 ), -1 );
	assert.ok( Math.abs( relativeLift( 0.06, 0.096 )! - 0.6 ) < 1e-10 );
} );

test( 'minimum active dates default to three and fit the evaluation window', () => {
	assert.equal( sanitizeExperimentAttributes( {} ).minimumActiveDays, 3 );
	assert.equal(
		sanitizeExperimentAttributes( { evaluationWindowDays: 1 } )
			.minimumActiveDays,
		1
	);
	assert.equal(
		sanitizeExperimentAttributes( {
			evaluationWindowDays: 14,
			minimumActiveDays: 40,
		} ).minimumActiveDays,
		14
	);
	assert.equal(
		sanitizeExperimentAttributes( { minimumActiveDays: 0 } )
			.minimumActiveDays,
		1
	);
} );

test( 'launch checks identify nested sample links, missing actions, zero traffic and tracking settings', () => {
	const blocks = new Map< VariantKey, BlockRecord >( [
		[
			'a',
			{
				clientId: 'a',
				attributes: {},
				innerBlocks: [
					{
						clientId: 'group',
						name: 'core/group',
						attributes: {},
						innerBlocks: [
							{
								clientId: 'button',
								name: 'core/button',
								attributes: { url: '#starter-cta' },
							},
						],
					},
				],
			},
		],
		[ 'b', { clientId: 'b', attributes: {}, innerBlocks: [] } ],
	] );
	const attrs = sanitizeExperimentAttributes( {
		winnerMode: 'automatic',
		weights: { a: 100, b: 0 },
	} );
	const issues = checkSetup(
		attrs,
		blocks,
		( children ) => !! children.length
	);
	assert.deepEqual(
		issues.map( ( issue ) => issue.key ),
		[ 'a', 'b', 'b' ]
	);
	assert.ok(
		checkSetup( { ...attrs, trackClicks: false }, blocks, () => true ).some(
			( issue ) => ! issue.key
		)
	);
	assert.deepEqual(
		checkSetup(
			{ ...attrs, weights: { a: 50, b: 50 } },
			new Map(),
			() => true
		),
		[]
	);
} );
