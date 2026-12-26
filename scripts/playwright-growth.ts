import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { BASE_URL, loginToWpAdmin, openEditor, runWp } from './playwright-site';
import { buildCanonicalExperimentMarkup } from './canonical-demo';

async function testGrowth() {
	assert.ok(
		[ '127.0.0.1', 'localhost' ].includes( new URL( BASE_URL ).hostname )
	);
	const woo = process.env.AB_TEST_BLOCK_WC_TEST_FILE;
	const posts: number[] = [];
	const browser = await chromium.launch();
	const page = await browser.newPage( {
		viewport: { width: 1400, height: 950 },
	} );
	page.setDefaultTimeout( 12000 );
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
	const errors: string[] = [];
	page.on( 'pageerror', ( e ) => errors.push( e.message ) );
	try {
		const productId = woo
			? Number(
					runWp( [ 'eval-file', woo, 'product' ] )
						.split( /\s+/ )
						.pop()
			  )
			: undefined;
		if ( woo ) {
			assert.ok( productId );
		}
		// On older cores the navigation block can hydrate before a delayed block bundle.
		const viewUrl = '**/blocks/experiment/view.js*';
		await page.route( viewUrl, async ( route ) => {
			await page.waitForTimeout( 400 );
			await route.continue();
		} );
		const ref = 'https://shop.example.org/path?private=ignored';
		const visit = async (
			id: number,
			source: string,
			expect: string,
			referer = ref,
			track = false
		) => {
			const before = events.length;
			const sent =
				track &&
				page.waitForResponse(
					( response ) =>
						response.request().method() === 'POST' &&
						decodeURIComponent( response.url() ).includes(
							'/abtest-block/v1/event'
						)
				);
			await page.goto( BASE_URL + '/?p=' + id + '&utm_source=' + source, {
				referer,
			} );
			const variant = page.locator(
				'[data-abtest-ready="true"] [data-abtest-variant]:visible'
			);
			await variant.waitFor().catch( async ( issue ) => {
				const state = await page
					.locator( '.wp-block-abtest-block-test' )
					.evaluateAll( ( nodes ) =>
						nodes.map( ( el ) => ( {
							ready: el.getAttribute( 'data-abtest-ready' ),
							variants: el.querySelectorAll(
								'[data-abtest-variant]'
							).length,
							width: el.clientWidth,
							height: el.clientHeight,
						} ) )
					);
				process.stderr.write(
					JSON.stringify( { source, id, errors, state } ) + '\n'
				);
				throw issue;
			} );
			assert.equal(
				await variant.getAttribute( 'data-abtest-variant' ),
				expect,
				'Post ' + id + ' · ' + source + ' · ' + referer
			);
			if ( sent ) {
				await variant.scrollIntoViewIfNeeded();
				assert.equal( ( await ( await sent ).json() ).counted, true );
				assert.equal( events[ before ], 'impression' );
			} else {
				await variant.locator( 'a' ).click();
				await page.waitForTimeout( 1100 );
				assert.equal( events.length, before );
			}
		};
		for ( const frontRenderMode of [ 'dom-prune', 'cache' ] as const ) {
			const content = buildCanonicalExperimentMarkup( {
				blockInstanceId:
					frontRenderMode === 'cache' ? 'cohortcache' : 'cohortplain',
				experimentId: 'cohort_test',
				experimentLabel: 'Newsletter checkout',
				previewQueryKey: 'ab_cohort',
				frontRenderMode,
				goalKey: 'signup',
				loginTarget: 'guest',
				deviceTarget: 'desktop',
				referrerHost: 'shop.example.org',
				utmSource: 'news',
				winnerMode: 'manual',
				manualWinner: 'b',
				productId,
			} );
			const id = Number(
				runWp( [
					'post',
					'create',
					'--post_title=Audience fixture',
					'--post_content=' + content,
					'--post_status=publish',
					'--porcelain',
				] )
					.split( /\s+/ )
					.pop()
			);
			assert.ok( id > 0 );
			posts.push( id );
			await visit( id, 'other', 'a' );
			await visit( id, 'news', 'a', 'https://other.example.org/' );
			await visit( id, 'other&ab_cohort=b', 'b' );
			await visit( id, 'NEWS', 'b', ref, true );
			process.stdout.write(
				frontRenderMode +
					' targeting, preview and event suppression passed.\n'
			);
		}
		const cached = posts[ 1 ];
		const cookie = ( await page.context().cookies() ).find(
			( c ) => c.name === 'abtb_product_' + productId
		);
		if ( woo ) {
			assert.ok(
				cookie?.httpOnly &&
					cookie.sameSite === 'Lax' &&
					cookie.expires > Date.now() / 1000 + 3400
			);
			process.stdout.write(
				runWp( [
					'eval-file',
					woo,
					String( productId ),
					String( cached ),
					cookie.value,
				] ) + '\n'
			);
		}
		await page.unroute( viewUrl );
		await loginToWpAdmin( page );
		for ( const id of posts ) {
			await visit( id, 'news', 'a' );
		}
		await openEditor( page, cached );
		await page.evaluate( () => {
			const { data } = window.wp;
			data.dispatch( 'core/block-editor' ).selectBlock(
				data
					.select( 'core/block-editor' )
					.getBlocksByName( 'abtest-block/test' )[ 0 ]
			);
		} );
		const sidebar = page.locator(
			'.interface-interface-skeleton__sidebar'
		);
		const panel = ( name: string ) =>
			sidebar.getByRole( 'button', { name, exact: true } ).click();
		const field = ( name: string ) =>
			sidebar.getByLabel( name, { exact: true } );
		await panel( 'Schedule and goals' );
		if ( woo ) {
			assert.equal(
				await field( 'WooCommerce product ID' ).inputValue(),
				String( productId )
			);
			await panel( 'A/B experiments' );
			const dialog = page.locator( '.abtb-dashboard' );
			await dialog.getByRole( 'searchbox' ).fill( 'cohortcache' );
			await dialog.getByText( 'USD 30', { exact: true } ).waitFor();
			await dialog.getByText( /utm_source=news/ ).waitFor();
			await dialog.getByRole( 'searchbox' ).fill( 'shop.example.org' );
			await dialog.getByText( 'USD 30', { exact: true } ).waitFor();
			await page.keyboard.press( 'Escape' );
		} else {
			assert.equal( await field( 'WooCommerce product ID' ).count(), 0 );
		}
		await panel( 'Audience' );
		assert.equal( await field( 'Login status' ).inputValue(), 'guest' );
		assert.equal(
			await field( 'Referring domain' ).inputValue(),
			'shop.example.org'
		);
		await panel( 'Sample size planner' );
		await field( 'Baseline (%)' ).fill( '5' );
		await field( 'Target (%)' ).fill( '6' );
		await sidebar.getByText( /16,316/ ).waitFor();
		await field( 'Impressions per day' ).fill( '2000' );
		await sidebar.locator( 'time' ).first().waitFor();
		await panel( 'Test audience' );
		const probe = sidebar.getByRole( 'group', { name: 'Test audience' } );
		await probe.getByText( /Excluded/ ).waitFor();
		await probe.getByLabel( 'utm_source' ).fill( 'NEWS' );
		await probe
			.getByLabel( 'Referring domain' )
			.fill( 'https://shop.example.org/page' );
		await probe.getByText( 'Matches the audience.' ).waitFor();
		await probe.getByLabel( 'Device' ).selectOption( 'mobile' );
		await probe.getByText( /Excluded/ ).waitFor();
		assert.equal(
			await page.evaluate(
				() =>
					window.wp.data
						.select( 'core/block-editor' )
						.getBlocks()[ 0 ].attributes.blockInstanceId
			),
			'cohortcache'
		);
		await panel( 'Test audience' );
		await field( 'Device' ).selectOption( 'mobile' );
		assert.equal( await field( 'Winner mode' ).inputValue(), 'off' );
		await field( 'Winner mode' ).selectOption( 'automatic' );
		await field( 'Winner metric' ).selectOption( 'conversion' );
		await field( 'Minimum conversions per variant' ).waitFor();
		const updated = await page.evaluate( async () => {
			const { data } = window.wp;
			await data.dispatch( 'core/editor' ).savePost();
			return data.select( 'core/block-editor' ).getBlocks()[ 0 ]
				.attributes;
		} );
		assert.notEqual( updated.blockInstanceId, 'cohortcache' );
		await page.reload();
		await page.waitForFunction(
			() =>
				window.wp?.data
					?.select( 'core/block-editor' )
					?.getBlocks()?.[ 0 ]?.attributes?.automaticMetric ===
				'conversion'
		);
		const saved = await page.evaluate(
			() =>
				window.wp.data.select( 'core/block-editor' ).getBlocks()[ 0 ]
					.attributes
		);
		assert.equal( saved.deviceTarget, 'mobile' );
		assert.equal( saved.blockInstanceId, updated.blockInstanceId );
		const frame = page.frameLocator( 'iframe[name="editor-canvas"]' );
		for ( const [ label, goal ] of [
			[ 'Book a demo', 'book_demo' ],
			[ 'Download the guide', 'guide_download' ],
		] ) {
			await page.evaluate( () => {
				const { blocks, data } = window.wp;
				data.dispatch( 'core/block-editor' ).insertBlock(
					blocks.createBlock( 'abtest-block/test' )
				);
			} );
			await frame
				.getByText( 'Quick-start templates', { exact: true } )
				.first()
				.click();
			await frame
				.getByRole( 'button', { name: label, exact: true } )
				.first()
				.click();
			const details = await page.evaluate( ( key ) => {
				const { data, blocks } = window.wp;
				const editor = data.select( 'core/block-editor' );
				const test = editor
					.getBlocksByName( 'abtest-block/test' )
					.map( ( id: string ) => editor.getBlock( id ) )
					.find( ( block: any ) => block.attributes.goalKey === key );
				if ( ! test ) {
					return [];
				}
				return [
					test.attributes.automaticMetric,
					...test.innerBlocks.map( ( v: any ) =>
						blocks
							.serialize( v.innerBlocks )
							.includes( 'abtest-cta' )
					),
				];
			}, goal );
			assert.deepEqual( details, [ 'conversion', true, true ] );
		}
		await page.evaluate( () =>
			window.wp.data.dispatch( 'core/editor' ).savePost()
		);
		await openEditor( page, cached );
		await page.waitForFunction(
			() =>
				window.wp.data
					.select( 'core/block-editor' )
					.getBlocksByName( 'abtest-block/test' ).length === 3
		);
		process.stdout.write(
			'Audience simulation, sample planner and two goal starters passed.\n'
		);
		assert.deepEqual( errors, [] );
		process.stdout.write(
			'Signed-in exclusion, Gutenberg fields, fresh run and conversion metric save/reload passed.\n'
		);
	} finally {
		await browser.close();
		if ( posts.length ) {
			runWp( [ 'post', 'delete', ...posts.map( String ), '--force' ] );
		}
	}
}

testGrowth().catch( ( error ) => {
	process.stderr.write( String( error.stack ) + '\n' );
	process.exitCode = 1;
} );
