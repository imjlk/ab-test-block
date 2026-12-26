import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { isTestDestination } from '../src/blocks/experiment/quick-start';

test( 'both Playground recipes launch the same editable button test', () => {
	const root = '.wordpress-org/blueprints/';
	const content = fs
		.readFileSync( root + 'demo-post-content.html', 'utf8' )
		.trim();
	for ( const file of [ 'blueprint.json', 'github-blueprint.json' ] ) {
		const recipe = JSON.parse( fs.readFileSync( root + file, 'utf8' ) );
		assert.equal(
			recipe.landingPage,
			'/wp-admin/post.php?post=1001&action=edit'
		);
		assert.ok( recipe.steps.at( -1 ).code.includes( content ) );
	}
	const variants = [
		...content.matchAll(
			/<!-- wp:abtest-block\/variant .*?-->([\s\S]*?)<!-- \/wp:abtest-block\/variant -->/g
		),
	];
	assert.equal( variants.length, 2 );
	const labels = new Set();
	for ( const [ , variant ] of variants ) {
		assert.deepEqual(
			[ ...variant.matchAll( /<!-- wp:([\w/-]+)/g ) ].map(
				( match ) => match[ 1 ]
			),
			[ 'buttons', 'button' ]
		);
		const button = variant.match( /href="(#[^"]+)">([^<]+)<\/a>/ );
		assert.ok( button && isTestDestination( button[ 1 ] ) );
		assert.ok( content.includes( 'id="' + button[ 1 ].slice( 1 ) + '"' ) );
		assert.ok( variant.includes( '"url":"' + button[ 1 ] + '"' ) );
		labels.add( button[ 2 ] );
	}
	assert.equal( labels.size, 2 );
} );
