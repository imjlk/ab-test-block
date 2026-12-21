import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { runWp, loginToWpAdmin, openEditor } from './playwright-site';

// This content was serialized by the 0.5.1 editor. Never regenerate it
// with the version under test.
const fixture = readFileSync( 'tests/fixtures/0.5.1.html', 'utf8' );

async function readExperiments( page: Page, count: number ) {
	await page
		.frameLocator( 'iframe[name="editor-canvas"]' )
		.locator( '.wp-block-abtest-block-test' )
		.nth( count - 1 )
		.waitFor();
	await page.waitForFunction( ( expected ) => {
		const editor = window.wp.data.select( 'core/block-editor' );
		const ids = editor.getBlocksByName( 'abtest-block/test' );
		const keys = ids.map(
			( id: string ) => editor.getBlockAttributes( id ).blockInstanceId
		);
		return ids.length === expected && new Set( keys ).size === expected;
	}, count );
	return page.evaluate( () => {
		const editor = window.wp.data.select( 'core/block-editor' );
		return editor
			.getBlocksByName( 'abtest-block/test' )
			.map( ( id: string ) => {
				const block = editor.getBlock( id );
				return {
					...block.attributes,
					// JSON omits an explicitly cleared optional attribute on save.
					manualWinner: block.attributes.manualWinner,
					valid: [
						id,
						...editor.getClientIdsOfDescendants( [ id ] ),
					].every( ( item ) => editor.getBlock( item ).isValid ),
					keys: block.innerBlocks.map(
						( item: any ) => item.attributes.variantKey
					),
					content: window.wp.blocks.serialize( block.innerBlocks ),
				};
			} );
	} );
}

async function main() {
	const post = Number(
		runWp( [
			'post',
			'create',
			'--post_title=Saved with A/B Test Block 0.5.1',
			'--post_status=draft',
			'--post_content=' + fixture,
			'--porcelain',
		] )
			.split( /\s+/ )
			.pop()
	);
	assert.ok( post > 0 );
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		const errors: string[] = [];
		page.on( 'pageerror', ( error ) => errors.push( error.message ) );
		page.on( 'console', ( message ) => {
			if (
				/Block validation failed|Maximum update depth|Non-equal value keys/i.test(
					message.text()
				)
			) {
				errors.push( message.text() );
			}
		} );
		await loginToWpAdmin( page );
		await openEditor( page, post );
		const [ first, nested ] = await readExperiments( page, 2 );
		assert.equal( first.blockInstanceId, 'first051' );
		assert.equal( nested.blockInstanceId, 'nested051' );
		assert.equal( first.winnerMode, 'automatic' );
		assert.equal( nested.manualWinner, 'c' );
		assert.deepEqual( first.weights, { a: 60, b: 40 } );
		assert.deepEqual( nested.weights, { a: 50, b: 30, c: 20 } );
		assert.deepEqual( first.keys, [ 'a', 'b' ] );
		assert.deepEqual( nested.keys, [ 'a', 'b', 'c' ] );
		for ( const block of [ first, nested ] ) {
			assert.ok( block.valid );
			assert.equal( block.experimentId, 'shared_newsletter' );
			assert.equal( block.experimentLabel, '뉴스레터 신청 🎉' );
			assert.equal(
				block.previewQueryKey,
				'ab_' + block.blockInstanceId
			);
			assert.equal( block.stickyScope, 'experiment' );
			assert.match( block.content, /abtest-cta/ );
		}
		await page.evaluate( () => {
			const { data } = window.wp;
			const store = data.select( 'core/block-editor' );
			const child = store.getBlocksByName( 'abtest-block/test' )[ 1 ];
			if ( ! store.getBlockRootClientId( child ) ) {
				throw new Error( 'Expected an experiment inside a Group' );
			}
			data.dispatch( 'core/block-editor' ).duplicateBlocks( [ child ] );
		} );
		const [ , , copy ] = await readExperiments( page, 3 );
		assert.notEqual( copy.experimentId, nested.experimentId );
		assert.notEqual( copy.previewQueryKey, nested.previewQueryKey );
		assert.equal( copy.winnerMode, 'off' );
		assert.equal( copy.manualWinner, undefined );
		assert.equal( copy.content, nested.content );
		await page.evaluate( async () => {
			await window.wp.data.dispatch( 'core/editor' ).savePost();
		} );
		await openEditor( page, post );
		assert.deepEqual( await readExperiments( page, 3 ), [
			first,
			nested,
			copy,
		] );
		assert.deepEqual( errors, [] );
		process.stdout.write(
			'0.5.1 content, shared IDs, nested copy and reload passed.\n'
		);
	} finally {
		await browser.close();
		runWp( [ 'post', 'delete', String( post ), '--force' ] );
	}
}

main().catch( ( error ) => {
	process.stderr.write( String( error.stack ) + '\n' );
	process.exitCode = 1;
} );
