import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	getExperimentRepair,
	getDuplicateAttributes,
} from '../src/blocks/experiment/identity';
import {
	allocateTraffic,
	equalizeWeights,
	getVariantKeys,
	normalizeWeights,
	sanitizeExperimentAttributes,
	sumWeights,
} from '../src/lib/experiment';

test( 'an edited percentage stays exact and the total stays at 100', () => {
	for ( const count of [ 2, 3 ] as const ) {
		let weights = equalizeWeights( count );
		for ( const key of getVariantKeys( count ) ) {
			for ( const amount of [ 0, 10, 99, 50, 65, 100 ] ) {
				weights = allocateTraffic( weights, count, key, amount );
				assert.equal( weights[ key ], amount );
				assert.equal( sumWeights( weights, count ), 100 );
				assert.deepEqual( normalizeWeights( weights, count ), weights );
			}
		}
	}
} );

test( 'normalization distributes rounding remainders and restores all-zero splits', () => {
	assert.deepEqual( normalizeWeights( { a: 1, b: 1, c: 1 }, 3 ), {
		a: 34,
		b: 33,
		c: 33,
	} );
	assert.deepEqual( normalizeWeights( { a: 0, b: 0 }, 2 ), { a: 50, b: 50 } );
	assert.deepEqual( normalizeWeights( { a: -1, b: 120 }, 2 ), {
		a: 0,
		b: 100,
	} );
} );

test( 'identities, labels, default preview keys and legacy settings survive normalization', () => {
	const fresh = sanitizeExperimentAttributes( {
		variantCount: 3,
		previewQueryKey: 'abtest',
	} );
	assert.equal( fresh.previewQueryKey, 'ab_' + fresh.experimentId );
	assert.deepEqual( fresh.weights, equalizeWeights( 3 ) );
	assert.deepEqual( sanitizeExperimentAttributes( fresh ), fresh );
	const previous = sanitizeExperimentAttributes( {
		blockInstanceId: 'Existing_01',
		experimentId: 'Home-Hero',
		previewQueryKey: 'abtest',
		experimentLabel: '홈페이지 버튼 테스트',
		stickyAssignment: false,
		trackClicks: false,
	} );
	assert.equal( previous.experimentLabel, '홈페이지 버튼 테스트' );
	assert.equal( previous.experimentId, 'home-hero' );
	assert.equal( previous.blockInstanceId, 'existing_01' );
	assert.equal( previous.previewQueryKey, 'abtest' );
	assert.equal( previous.stickyAssignment, false );
	assert.equal( previous.trackClicks, false );
	assert.equal( previous.shareStats, false );
} );

test( 'label normalization preserves whole Unicode code points at the 120 character boundary', () => {
	const normalize = ( experimentLabel: string ) =>
		sanitizeExperimentAttributes( { experimentLabel } ).experimentLabel;
	for ( const character of [ '가', '🎉' ] ) {
		for ( const length of [ 119, 120, 121 ] ) {
			const value = character.repeat( length );
			assert.equal(
				normalize( '  ' + value + ' ' ),
				character.repeat( Math.min( length, 120 ) )
			);
		}
	}
	const mixed = '가'.repeat( 119 ) + '🎉';
	assert.equal( normalize( mixed + 'Z' ), mixed );
	assert.equal( normalize( '  ' ), 'Experiment' );
} );

test( 'the first placement keeps its counters, only duplicates get new experiments, and shared IDs survive', () => {
	const block = ( clientId: string, blockInstanceId?: string ) => ( {
		clientId,
		name: 'abtest-block/test',
		attributes: { experimentId: 'shared', blockInstanceId },
	} );
	const tree = [
		block( 'original', 'instance01' ),
		{
			clientId: 'wrapper',
			name: 'core/group',
			innerBlocks: [
				block( 'duplicate', 'instance01' ),
				block( 'shared', 'instance02' ),
				block( 'missing' ),
				block( 'another', 'instance01' ),
			],
		},
		{
			clientId: 'foreign',
			name: 'core/paragraph',
			attributes: { blockInstanceId: 'instance01' },
		},
	];
	for ( const id of [ 'original', 'shared', 'wrapper', 'foreign' ] ) {
		assert.equal( getExperimentRepair( tree, id ), undefined );
	}
	const copy = getExperimentRepair( tree, 'duplicate' )!;
	assert.equal( getExperimentRepair( tree, 'duplicate' ), copy );
	assert.equal( copy.reason, 'duplicate' );
	const missing = getExperimentRepair( tree, 'missing' )!;
	assert.equal( missing.reason, 'missing' );
	const replacements = [
		copy.nextValue,
		missing.nextValue,
		getExperimentRepair( tree, 'another' )!.nextValue,
	];
	assert.equal(
		new Set( [ 'instance01', 'instance02', ...replacements ] ).size,
		5
	);
	const attrs = sanitizeExperimentAttributes(
		{ experimentId: 'shared' },
		missing.nextValue
	);
	assert.equal( attrs.experimentId, 'shared' );
	assert.equal( attrs.blockInstanceId, missing.nextValue );
	const fresh = getDuplicateAttributes( copy.nextValue );
	assert.equal( fresh.blockInstanceId, copy.nextValue );
	assert.notEqual( fresh.experimentId, 'shared' );
	assert.equal( fresh.previewQueryKey, 'ab_' + fresh.experimentId );
	assert.equal( fresh.winnerMode, 'off' );
	assert.equal( fresh.manualWinner, undefined );
} );
