import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
	createGeneratedSchemaValidator,
	validateResponseMatchesSchema,
} from '@wp-typia/block-runtime/schema-test';
import {
	validateBlockPatternContentNesting,
	validateInnerBlocksTemplates,
} from '@wp-typia/block-runtime/metadata-core';
import eventSchema from '../src/api-schemas/record-event-request.schema.json';
import responseSchema from '../src/api-schemas/record-event-response.schema.json';
import openApi from '../src/api-schemas/routes.openapi.json';
import { routes } from '../src/api-routes';
import { reportValidationMessage } from '../src/blocks/experiment/report-errors';
import parent from '../src/blocks/experiment/block.json';
import variant from '../src/blocks/variant/block.json';

test( 'the event contract requires the token and integer counts within the documented bounds', () => {
	const validate = createGeneratedSchemaValidator( eventSchema );
	const request = {
		postId: 1,
		blockInstanceId: 'example01',
		experimentId: 'newsletter',
		variantCount: 2,
		variant: 'a',
		eventType: 'click',
		evaluationWindowDays: 14,
		timestamp: 1,
	};
	assert.equal( validate( request ).isValid, false );
	const valid = { ...request, publicWriteToken: 'fixture' };
	assert.equal( validate( valid ).isValid, true );
	for ( const invalid of [
		{ publicWriteToken: '' },
		{ postId: 1.1 },
		{ postId: 2 ** 32 },
		{ evaluationWindowDays: 366 },
		{ timestamp: -1 },
		{ variantCount: 4 },
	] ) {
		assert.equal( validate( { ...valid, ...invalid } ).isValid, false );
	}
	assert.equal(
		validateResponseMatchesSchema( responseSchema, { counted: 'yes' } )
			.isValid,
		false
	);
} );

test( 'OpenAPI identifies the visitor token and all editor-only routes', () => {
	const paths = openApi.paths;
	assert.equal( Object.keys( paths ).length, 5 );
	assert.ok( paths[ routes.assign.path ].post );
	const event = paths[ routes.event.path ].post;
	assert.equal( event[ 'x-wp-typia-publicTokenField' ], 'publicWriteToken' );
	assert.ok(
		openApi.components.schemas.AbTestBlockRecordEventRequest.required.includes(
			'publicWriteToken'
		)
	);
	for ( const operation of [
		paths[ routes.stats.path ].get,
		paths[ routes.runs.path ].get,
		paths[ routes.reevaluate.path ].post,
	] ) {
		assert.deepEqual( operation.security, [ { wpRestNonce: [] } ] );
	}
} );

test( 'validation errors give actionable messages without exposing raw type descriptions', () => {
	const errors = [
		{ path: '$input.evaluationWindowDays', expected: 'uint32' },
	];
	assert.equal(
		reportValidationMessage( { validationTarget: 'request', errors } ),
		'Check the reporting period and minimum counts.'
	);
	assert.equal(
		reportValidationMessage( { validationTarget: 'response', errors } ),
		'WordPress returned an invalid report. Refresh the page and try again.'
	);
	assert.equal(
		reportValidationMessage( { validationTarget: 'request', errors: [] } ),
		'Check the block settings.'
	);
} );

test( 'both saved layouts keep compatible parent, child and default variant metadata', () => {
	assert.equal( parent.name, 'abtest-block/test' );
	assert.equal( variant.name, 'abtest-block/variant' );
	assert.deepEqual( parent.allowedBlocks, [ variant.name ] );
	assert.deepEqual( variant.parent, [ parent.name ] );
	assert.equal( variant.attributes.variantKey.default, 'a' );
	const nesting = {
		[ parent.name ]: { allowedBlocks: parent.allowedBlocks },
		[ variant.name ]: { parent: variant.parent },
	};
	const fixture = readFileSync( 'tests/fixtures/0.5.1.html', 'utf8' );
	const result = validateBlockPatternContentNesting( fixture, { nesting } );
	assert.deepEqual( result.errors, [] );
	const [ first, group ] = result.blocks;
	const nested = group.innerBlocks[ 0 ];
	for ( const [ index, experiment ] of [ first, nested ].entries() ) {
		assert.equal( experiment.blockName, parent.name );
		assert.equal( experiment.innerBlocks.length, index + 2 );
		validateInnerBlocksTemplates(
			{
				[ parent.name ]: experiment.innerBlocks.map( ( child ) => [
					child.blockName,
					child.attributes,
				] ),
			},
			{ nesting }
		);
	}
	assert.throws( () =>
		validateInnerBlocksTemplates(
			{ [ parent.name ]: [ [ 'core/button' ] ] },
			{ nesting }
		)
	);
} );
