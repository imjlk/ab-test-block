import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { BASE_URL, loginToWpAdmin, openEditor, runWp } from './playwright-site';
import { buildCanonicalExperimentMarkup } from './canonical-demo';

const posts: number[] = [];
function create( title: string, content: string ) {
	const id = Number(
		runWp( [
			'post',
			'create',
			'--post_title=' + title,
			'--post_content=' + content,
			'--post_status=publish',
			'--porcelain',
		] )
			.split( /\s+/ )
			.pop()
	);
	assert.ok( id > 0 );
	posts.push( id );
	return id;
}

async function testRelease() {
	const browser = await chromium.launch();
	const page = await browser.newPage( {
		viewport: { width: 1400, height: 950 },
	} );
	page.setDefaultTimeout( 10000 );
	const errors: string[] = [];
	page.on( 'pageerror', ( e ) => errors.push( e.message ) );
	page.on( 'console', ( m ) => {
		if (
			/Block validation failed|Maximum update depth|Non-equal value keys/i.test(
				m.text()
			)
		) {
			errors.push( m.text() );
		}
	} );
	try {
		const cached = create(
			'Delivery fixture',
			buildCanonicalExperimentMarkup( {
				blockInstanceId: 'releasecache',
				experimentId: 'launch_test',
				previewQueryKey: 'ab_launch',
				experimentLabel: 'Delivery fixture',
				goalKey: 'signup',
				frontRenderMode: 'cache',
			} )
		);
		const done = create(
			'Confirmation fixture',
			'<!-- wp:paragraph {"className":"abtest-goal-signup"} --><p class="abtest-goal-signup">Thanks</p><!-- /wp:paragraph -->'
		);
		const url = BASE_URL + '/?p=' + cached;
		const html = await ( await page.request.get( url ) ).text();
		assert.ok(
			html.includes( 'assignmentUrl' ) &&
				! html.includes( 'publicWriteToken' )
		);
		const assigned =
			'.wp-block-abtest-block-test[data-abtest-ready="true"] [data-abtest-active="true"]';
		const events: string[] = [];
		page.on( 'request', ( request ) => {
			if (
				request.method() === 'POST' &&
				decodeURIComponent( request.url() ).includes(
					'/abtest-block/v1/event'
				)
			) {
				events.push( request.postDataJSON().eventType );
			}
		} );
		await page.route( url + '*', ( route ) =>
			route.fulfill( { contentType: 'text/html', body: html } )
		);
		for ( const value of [ 'a', 'b' ] ) {
			await page.context().addCookies( [
				{
					url: BASE_URL,
					name: 'abtest_' + cached + '_releasecache',
					value,
				},
			] );
			await page.goto( url );
			await page.locator( assigned ).waitFor();
			assert.equal(
				await page
					.locator( assigned )
					.getAttribute( 'data-abtest-variant' ),
				value
			);
			assert.equal(
				await page.locator( '[data-abtest-variant]:visible' ).count(),
				1
			);
		}
		const counted = ( type: string ) =>
			page.waitForResponse(
				( response ) =>
					response.request().method() === 'POST' &&
					decodeURIComponent( response.url() ).includes(
						'/abtest-block/v1/event'
					) &&
					response.request().postDataJSON().eventType === type
			);
		const click = counted( 'click' );
		await page.locator( assigned + ' a' ).click();
		assert.equal( ( await ( await click ).json() ).counted, true );
		// Simulate a committed write whose response is lost before delivery.
		const receipts: string[] = [];
		await page.route( '**/*', async ( route ) => {
			const request = route.request();
			if (
				request.method() === 'POST' &&
				decodeURIComponent( request.url() ).includes(
					'/abtest-block/v1/event'
				) &&
				request.postDataJSON().eventType === 'conversion'
			) {
				receipts.push( request.postDataJSON().conversionId );
				if ( receipts.length === 1 ) {
					const stored = await route.fetch();
					assert.equal( ( await stored.json() ).counted, true );
					return route.fulfill( { status: 503, body: '' } );
				}
			}
			await route.fallback();
		} );
		const conversion = counted( 'conversion' );
		await page.goto( BASE_URL + '/?p=' + done );
		assert.equal( ( await conversion ).status(), 503 );
		const repeated = counted( 'conversion' );
		await page.reload();
		const ack = await ( await repeated ).json();
		assert.equal( ack.accepted, true );
		assert.equal( ack.counted, false );
		assert.ok(
			receipts.length === 2 &&
				receipts[ 0 ] &&
				receipts[ 0 ] === receipts[ 1 ]
		);
		await page.waitForFunction(
			() =>
				! Object.keys( window.sessionStorage ).some( ( key ) =>
					key.startsWith( 'abtest-retry:' )
				)
		);
		await page.reload();
		await page.goto( url + '&ab_launch=a' );
		await page.locator( assigned ).waitFor();
		assert.equal(
			await page
				.locator( assigned )
				.getAttribute( 'data-abtest-variant' ),
			'a'
		);
		const before = events.length;
		await page.locator( assigned + ' a' ).click();
		await page.waitForTimeout( 1150 );
		assert.equal( events.length, before );
		assert.equal(
			events.filter( ( name ) => name === 'conversion' ).length,
			2
		);
		await page.route( '**/*', async ( route ) => {
			if (
				decodeURIComponent( route.request().url() ).includes(
					'/abtest-block/v1/assign'
				)
			) {
				await route.abort();
			} else {
				await route.fallback();
			}
		} );
		await page.goto( url );
		await page.locator( assigned ).waitFor();
		assert.equal(
			await page
				.locator( assigned )
				.getAttribute( 'data-abtest-variant' ),
			'a'
		);
		await page.locator( assigned + ' a' ).click();
		assert.equal( events.length, before );
		await page.unrouteAll();
		process.stdout.write(
			'Identical HTML, separate assignments, previews, fallback, completion and reload passed.\n'
		);
		await loginToWpAdmin( page );
		await page.goto( BASE_URL + '/wp-admin/tools.php' );
		assert.equal(
			await page
				.locator(
					'#adminmenu a[href*="wptypia-ab-test-block"],#wpadminbar a[href*="wptypia-ab-test-block"]'
				)
				.count(),
			0
		);
		const post = create(
			'Publish winner',
			'<!-- wp:paragraph --><p>First invitation</p><!-- /wp:paragraph -->'
		);
		await openEditor( page, post );
		const sidebar = page.locator(
			'.interface-interface-skeleton__sidebar'
		);
		const frame = page.frameLocator( 'iframe[name="editor-canvas"]' );
		await frame.getByText( 'First invitation' ).click();
		await page
			.getByRole( 'button', { name: 'Create A/B Test', exact: true } )
			.click();
		await sidebar.getByLabel( 'Experiment label' ).waitFor();
		await sidebar
			.getByRole( 'button', { name: 'Schedule and goals' } )
			.click();
		await sidebar
			.getByLabel( 'Status', { exact: true } )
			.selectOption( 'paused' );
		await sidebar.getByLabel( 'Start (UTC)' ).fill( '2026-01-01T00:00' );
		await sidebar.getByLabel( 'Conversion goal' ).fill( 'lead' );
		await sidebar.getByLabel( 'Conversion goal' ).press( 'Tab' );
		await sidebar
			.getByText( 'abtest-goal-lead', { exact: true } )
			.waitFor();
		const testId = await page.evaluate( async () => {
			const { data } = window.wp;
			const block = data.select( 'core/block-editor' ).getBlocks()[ 0 ];
			const [ a, b ] = block.innerBlocks.map(
				( v: any ) => v.innerBlocks[ 0 ]
			);
			if (
				a.clientId === b.clientId ||
				String( a.attributes.content ) !==
					String( b.attributes.content )
			) {
				throw new Error( 'Variants must be independent copies' );
			}
			data.dispatch( 'core/block-editor' ).updateBlockAttributes(
				b.clientId,
				{
					content: 'Second invitation',
					className: 'original abtest-cta',
				}
			);
			await data.dispatch( 'core/editor' ).savePost();
			return block.attributes.blockInstanceId;
		} );
		await sidebar
			.getByRole( 'button', { name: 'A/B experiments' } )
			.click();
		const modal = page.getByRole( 'dialog' );
		await modal.getByRole( 'searchbox' ).fill( testId );
		await modal
			.getByText( 'Paused', { exact: true } )
			.filter( { visible: true } )
			.first()
			.waitFor();
		assert.equal( await modal.locator( '.abtb-run' ).count(), 1 );
		const download = page.waitForEvent( 'download' );
		await modal.getByRole( 'button', { name: 'Export CSV' } ).click();
		const file = await ( await download ).createReadStream();
		let csv = '';
		file.setEncoding( 'utf8' );
		for await ( const chunk of file ) {
			csv += chunk;
		}
		assert.ok(
			csv.includes( testId ) &&
				csv.includes( '"paused","2026-01-01T00:00"' ) &&
				! csv.includes( 'releasecache' )
		);
		await page.keyboard.press( 'Escape' );
		await sidebar
			.getByRole( 'button', { name: 'Experiment lifecycle' } )
			.click();
		await sidebar.getByRole( 'button', { name: 'Apply winner' } ).click();
		await modal.getByLabel( 'Winner', { exact: true } ).selectOption( 'b' );
		await modal.getByRole( 'button', { name: 'Apply winner' } ).click();
		await frame.getByText( 'Second invitation' ).waitFor();
		await page.evaluate( () =>
			window.wp.data.dispatch( 'core/editor' ).savePost()
		);
		const saved = runWp( [
			'post',
			'get',
			String( post ),
			'--field=post_content',
		] );
		assert.ok(
			saved.includes( 'Second invitation' ) &&
				saved.includes( 'original' ) &&
				! /First invitation|abtest-block|abtest-cta/.test( saved ),
			saved
		);
		const openHistory = async () => {
			await openEditor( page, post );
			await frame.getByText( 'Second invitation' ).waitFor();
			await page
				.locator( '.interface-interface-skeleton__header' )
				.getByRole( 'button', { name: 'Options', exact: true } )
				.click();
			const panels = page.getByRole( 'menuitem', {
				name: 'Panels',
				exact: true,
			} );
			await panels
				.or( page.getByText( 'A/B experiments', { exact: true } ) )
				.first()
				.waitFor();
			if ( await panels.isVisible() ) {
				await panels.press( 'ArrowRight' );
			}
			await page
				.getByRole( 'menuitem', { name: 'A/B experiments' } )
				.click();
			await modal.getByRole( 'searchbox' ).fill( testId );
			await modal.locator( '.abtb-run .is-archived' ).waitFor();
			await modal.getByText( 'Winner B', { exact: true } ).waitFor();
		};
		await openHistory();
		const publicPost = await (
			await page.request.get(
				BASE_URL + '/?rest_route=/wp/v2/posts/' + post
			)
		).json();
		assert.ok(
			publicPost.id === post &&
				! JSON.stringify( publicPost ).includes( 'First invitation' ),
			'Backups must remain private'
		);
		await modal
			.getByRole( 'button', { name: 'Restore experiment' } )
			.click();
		const prompt = page.getByRole( 'dialog', {
			name: 'Restore experiment',
		} );
		await prompt.getByText( /unchanged winner/ ).waitFor();
		await prompt.getByRole( 'button', { name: 'Cancel' } ).click();
		await page.evaluate( () => {
			const { data } = window.wp;
			const block = data.select( 'core/block-editor' ).getBlocks()[ 0 ];
			data.dispatch( 'core/block-editor' ).updateBlockAttributes(
				block.clientId,
				{ content: 'Edited after applying' }
			);
		} );
		await modal
			.getByRole( 'button', { name: 'Restore experiment' } )
			.click();
		await prompt.getByText( /Append a paused copy/ ).waitFor();
		await prompt
			.getByRole( 'button', { name: 'Restore experiment' } )
			.click();
		await modal.waitFor( { state: 'hidden' } );
		const appended = await page.evaluate( () => {
			const list = window.wp.data
				.select( 'core/block-editor' )
				.getBlocks();
			return [
				list.length,
				String( list[ 0 ].attributes.content ),
				list[ 1 ]?.attributes.runState,
				list[ 1 ]?.attributes.blockInstanceId,
			];
		} );
		assert.deepEqual( appended.slice( 0, 3 ), [
			2,
			'Edited after applying',
			'paused',
		] );
		assert.notEqual( appended[ 3 ], testId );
		await openHistory();
		await modal
			.getByRole( 'button', { name: 'Restore experiment' } )
			.click();
		await prompt.getByText( /unchanged winner/ ).waitFor();
		await prompt
			.getByRole( 'button', { name: 'Restore experiment' } )
			.click();
		await modal.waitFor( { state: 'hidden' } );
		const restored = await page.evaluate( async () => {
			const { data } = window.wp;
			await data.dispatch( 'core/editor' ).savePost();
			return data.select( 'core/block-editor' ).getBlocks()[ 0 ]
				.attributes;
		} );
		assert.equal( restored.runState, 'paused' );
		assert.equal( restored.blockInstanceId, testId );
		await openEditor( page, post );
		await frame.getByText( 'First invitation' ).first().waitFor();
		const original = runWp( [
			'post',
			'get',
			String( post ),
			'--field=post_content',
		] );
		assert.ok(
			original.includes( 'First invitation' ) &&
				original.includes( 'Second invitation' ) &&
				original.includes( 'abtest-cta' )
		);
		process.stdout.write(
			'Lost conversion response, private restoration, save and reload passed.\n'
		);
		const buttonPost = create(
			'Button conversion',
			'<!-- wp:paragraph --><p>Another fixture</p><!-- /wp:paragraph -->'
		);
		await openEditor( page, buttonPost );
		await frame.getByText( 'Another fixture' ).waitFor();
		await page.evaluate( () => {
			const { data, blocks } = window.wp;
			const editor = data.dispatch( 'core/block-editor' );
			const child = blocks.createBlock( 'core/button', {
				text: 'Main link',
				url: '#signup',
				className: 'is-style-outline',
				linkTarget: '_blank',
				rel: 'noreferrer noopener',
			} );
			editor.insertBlock(
				blocks.createBlock( 'core/buttons', {}, [ child ] )
			);
			editor.selectBlock( child.clientId );
		} );
		await page
			.getByRole( 'button', { name: 'Create A/B Test', exact: true } )
			.click();
		await sidebar.getByLabel( 'Experiment label' ).waitFor();
		const quick = frame.locator( '.abtb-quick' );
		await quick.getByLabel( 'Button text B' ).waitFor();
		assert.equal(
			await quick.getByLabel( 'Button text A' ).inputValue(),
			'Main link'
		);
		assert.equal(
			await quick.getByLabel( 'Shared link' ).inputValue(),
			'#signup'
		);
		const applyText = quick.getByRole( 'button', {
			name: 'Update buttons',
		} );
		assert.ok( await applyText.isDisabled() );
		await quick.getByLabel( 'Button text B' ).fill( 'Try this link' );
		await applyText.click();
		await quick.waitFor( { state: 'hidden' } );
		await page.evaluate( () =>
			window.wp.data.dispatch( 'core/editor' ).savePost()
		);
		await openEditor( page, buttonPost );
		await frame.getByText( 'Main link' ).first().waitFor();
		const savedButtons = await page.evaluate( () => {
			const store = window.wp.data.select( 'core/block-editor' );
			const test = store.getBlock(
				store.getBlocksByName( 'abtest-block/test' )[ 0 ]
			);
			return test.innerBlocks.map( ( v: any ) => {
				const buttons = v.innerBlocks[ 0 ];
				const button = buttons.innerBlocks[ 0 ];
				return [
					buttons.name,
					button.attributes.url,
					String( button.attributes.text ),
					button.attributes.className,
					button.attributes.linkTarget,
					button.attributes.rel,
					button.isValid &&
						buttons.isValid &&
						v.isValid &&
						test.isValid,
				];
			} );
		} );
		assert.deepEqual( savedButtons, [
			[
				'core/buttons',
				'#signup',
				'Main link',
				'is-style-outline',
				'_blank',
				'noreferrer noopener',
				true,
			],
			[
				'core/buttons',
				'#signup',
				'Try this link',
				'is-style-outline',
				'_blank',
				'noreferrer noopener',
				true,
			],
		] );
		assert.deepEqual( errors, [] );
		process.stdout.write(
			'No external menu, conversion, scheduling, filtered CSV, apply winner and archived reports passed.\n'
		);
	} catch ( error ) {
		process.stderr.write( errors.join( '\n' ).slice( 0, 500 ) );
		if ( process.env.ABTB_QA_IMAGE ) {
			await page.screenshot( { path: process.env.ABTB_QA_IMAGE } );
		}
		throw error;
	} finally {
		await browser.close();
		for ( const id of posts ) {
			runWp( [
				'eval',
				`global $wpdb; $wpdb->delete(ab_test_block_get_stats_table_name(), array('post_id'=>${ id }));wp_delete_post(${ id },true);`,
			] );
		}
	}
}
void testRelease();
