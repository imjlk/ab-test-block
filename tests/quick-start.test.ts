import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	buttonText,
	checkButtonLabels,
	isStarterTemplateSeedState,
	isTestDestination,
	readButtonTest,
	templateButtonIds,
	TEMPLATE_LINK,
} from '../src/blocks/experiment/quick-start';
import type { BlockRecord } from '../src/blocks/experiment/editor-types';
import type { VariantKey } from '../src/types';

function buttonVariant(
	id: string,
	text: string,
	url = '/join/'
): BlockRecord {
	return {
		clientId: 'variant-' + id,
		name: 'abtest-block/variant',
		attributes: {},
		innerBlocks: [
			{
				clientId: 'buttons-' + id,
				name: 'core/buttons',
				attributes: {},
				innerBlocks: [
					{
						clientId: id,
						name: 'core/button',
						attributes: {
							text,
							url,
							className: 'is-style-outline',
						},
					},
				],
			},
		],
	};
}

test( 'the shared editor follows variant order and decodes plain labels exactly once', () => {
	const variants = new Map< VariantKey, BlockRecord >( [
		[ 'b', buttonVariant( 'second', buttonText( 'Me & you <3' ) ) ],
		[ 'a', buttonVariant( 'first', buttonText( 'R&D' ) ) ],
		[ 'c', buttonVariant( 'third', buttonText( '&lt;tag&gt;' ) ) ],
	] );
	assert.deepEqual( readButtonTest( [ 'a', 'b', 'c' ], variants ), {
		labels: { a: 'R&D', b: 'Me & you <3', c: '&lt;tag&gt;' },
		ids: [ 'first', 'second', 'third' ],
		url: '/join/',
	} );
} );

test( 'shared editing cannot replace unrelated links, bindings, formatting or other content', () => {
	const a = buttonVariant( 'a', 'A' );
	const read = ( b: BlockRecord ) =>
		readButtonTest(
			[ 'a', 'b' ],
			new Map( [
				[ 'a', a ],
				[ 'b', b ],
			] )
		);
	assert.ok( read( buttonVariant( 'b', 'A' ) ) );
	for ( const value of [
		'<strong>B</strong>',
		'A<br>B',
		'A&nbsp;B',
		'A\nB',
	] ) {
		assert.equal( read( buttonVariant( 'b', value ) ), undefined );
	}
	for ( const url of [
		'',
		'/different/',
		TEMPLATE_LINK,
		'javascript:alert(1)',
	] ) {
		assert.equal( read( buttonVariant( 'b', 'B', url ) ), undefined );
	}
	const bound = buttonVariant( 'bound', 'B' );
	bound.innerBlocks![ 0 ].innerBlocks![ 0 ].attributes.metadata = {
		bindings: { text: {} },
	};
	assert.equal( read( bound ), undefined );
	const multiple = buttonVariant( 'multi', 'B' );
	multiple.innerBlocks![ 0 ].innerBlocks!.push( {
		name: 'core/button',
		clientId: 'extra',
		attributes: {},
	} );
	assert.equal( read( multiple ), undefined );
	assert.equal(
		read( { ...a, innerBlocks: [ ...a.innerBlocks!, ...a.innerBlocks! ] } ),
		undefined
	);
} );

test( 'quick creation requires distinct, nonempty labels including the third variant', () => {
	assert.equal( checkButtonLabels( [ ' A ', ' B ' ] ), 'ready' );
	assert.equal( checkButtonLabels( [ ' A ', '  ' ] ), 'empty' );
	assert.equal( checkButtonLabels( [ 'A', 'B', ' B ' ] ), 'duplicate' );
	assert.equal( checkButtonLabels( [ '한 글', '한   글' ] ), 'duplicate' );
	assert.equal( checkButtonLabels( [ 'é', 'e\u0301' ] ), 'duplicate' );
	assert.equal( buttonText( ' <b>R&D</b> ' ), '&lt;b&gt;R&amp;D&lt;/b&gt;' );
} );

test( 'shared destinations accept web links, site paths and anchors and reject placeholders and unsafe input', () => {
	for ( const url of [
		'/신청',
		'https://example.org/page?a=1&b=2',
		'http://localhost:8888',
		'#join',
		'/?p=12',
	] ) {
		assert.ok( isTestDestination( url ), url );
	}
	for ( const url of [
		'',
		' ',
		'#',
		TEMPLATE_LINK,
		'#subscribe',
		'not a url',
		'//example.org',
		'/\\host',
		'https://',
		'https:///invalid',
		'https://a@b',
		'javascript:alert(1)',
		'data:text/html,bad',
		'/a b',
		'/path"test',
	] ) {
		assert.ok( ! isTestDestination( url ), url );
	}
} );

test( 'quick setup never replaces an image or a customized or populated paragraph', () => {
	const p = ( attributes: Record< string, unknown > ) => ( {
		name: 'core/paragraph',
		clientId: 'p',
		attributes,
	} );
	assert.ok( isStarterTemplateSeedState( [] ) );
	assert.ok(
		isStarterTemplateSeedState( [
			p( { content: '', dropCap: false, placeholder: 'Start' } ),
		] )
	);
	for ( const attributes of [
		{ content: 'Already written' },
		{ content: '<img src="img.jpg"/>' },
		{ anchor: 'id' },
		{ className: 'keep' },
		{ metadata: { bindings: {} } },
	] ) {
		assert.ok( ! isStarterTemplateSeedState( [ p( attributes ) ] ) );
	}
} );

test( 'only the marked template buttons are eligible for a shared URL change', () => {
	const button = (
		clientId: string,
		url: string,
		className = 'custom abtest-cta'
	) => ( { clientId, name: 'core/button', attributes: { url, className } } );
	const blocks = [
		button( 'keep', '/done' ),
		button( 'other', TEMPLATE_LINK, 'abtest-cta-alt' ),
		button( 'demo', '#subscribe' ),
		{
			clientId: 'nested',
			name: 'abtest-block/test',
			attributes: {},
			innerBlocks: [ button( 'elsewhere', TEMPLATE_LINK ) ],
		},
		{
			clientId: 'g',
			name: 'core/group',
			attributes: {},
			innerBlocks: [
				button( 'b', TEMPLATE_LINK ),
				button( 'c', TEMPLATE_LINK ),
			],
		},
	];
	assert.deepEqual( templateButtonIds( blocks ), [ 'b', 'c' ] );
} );
