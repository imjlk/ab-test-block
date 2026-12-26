import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { loginToWpAdmin, openEditor, runWp, BASE_URL } from './playwright-site';

declare global {
	interface Window {
		wp: any;
	}
}

async function main() {
	assert.ok(
		[ '127.0.0.1', 'localhost' ].includes( new URL( BASE_URL ).hostname )
	);
	const browser = await chromium.launch();
	const page = await browser.newPage( {
		viewport: { width: 1440, height: 1024 },
	} );
	const errors: string[] = [];
	page.on( 'pageerror', ( error ) => errors.push( error.message ) );
	page.on( 'console', ( message ) => {
		if (
			/block validation failed|maximum update depth/i.test(
				message.text()
			)
		) {
			errors.push( message.text() );
		}
	} );
	const post = Number(
		runWp( [
			'post',
			'create',
			'--post_title=Quick setup',
			'--post_status=publish',
			'--porcelain',
		] )
			.split( /\s+/ )
			.pop()
	);
	assert.ok( post > 0 );
	try {
		await loginToWpAdmin( page );
		await openEditor( page, post );
		const frame = page.frameLocator( 'iframe[name="editor-canvas"]' );
		const quick = frame.locator( '.abtb-quick' );
		const insert = async ( count: 2 | 3 ) => {
			await page.waitForFunction(
				() => !! window.wp.blocks.getBlockType( 'abtest-block/test' )
			);
			await page.evaluate( ( variantCount ) => {
				const { blocks, data } = window.wp;
				const block = blocks.createBlock( 'abtest-block/test', {
					variantCount,
				} );
				data.dispatch( 'core/block-editor' ).insertBlock(
					block,
					0,
					''
				);
			}, count );
			await quick.waitFor();
		};
		const readButtons = () =>
			page.evaluate( () => {
				const parent = window.wp.data
					.select( 'core/block-editor' )
					.getBlocks()[ 0 ];
				return parent.innerBlocks.map( ( variant: any ) => {
					const buttons = variant.innerBlocks.find(
						( block: any ) => block.name === 'core/buttons'
					);
					const { url, className } =
						buttons.innerBlocks[ 0 ].attributes;
					return { url, className };
				} );
			} );
		const destination = quick.getByLabel( 'Shared link' );
		const create = quick.getByRole( 'button', { name: 'Create buttons' } );
		await insert( 2 );
		await quick.getByRole( 'button', { name: 'Use example text' } ).click();
		await destination.fill( 'javascript:alert(1)' );
		assert.ok( await create.isDisabled() );
		await destination.fill( '/join/?list=food&src=post' );
		await quick.getByLabel( 'Button text B' ).fill( 'Subscribe free' );
		assert.ok( await create.isDisabled() );
		await quick.getByLabel( 'Button text B' ).fill( 'Me & you <3' );
		await create.click();
		await frame.locator( '.abtb-next' ).waitFor();
		const expected = Array( 2 ).fill( {
			url: '/join/?list=food&src=post',
			className: 'abtest-cta',
		} );
		assert.deepEqual( await readButtons(), expected );
		await page.evaluate( () =>
			window.wp.data.dispatch( 'core/editor' ).undo()
		);
		await quick.waitFor( { timeout: 6000 } );
		await page.evaluate( () =>
			window.wp.data.dispatch( 'core/editor' ).redo()
		);
		await quick.waitFor( { state: 'hidden' } );
		assert.deepEqual( await readButtons(), expected );
		await page.evaluate( async () => {
			await window.wp.data.dispatch( 'core/editor' ).savePost();
		} );
		await page.reload();
		await frame.getByRole( 'button', { name: 'B 50%' } ).click();
		await frame.getByText( 'Me & you <3', { exact: true } ).waitFor();
		assert.deepEqual( await readButtons(), expected );
		const visit = await browser.newPage();
		await visit.goto( BASE_URL + '/?p=' + post );
		const link = visit.locator( '.abtest-cta a:visible' );
		await link.waitFor();
		assert.equal( await link.count(), 1 );
		assert.equal(
			await link.getAttribute( 'href' ),
			'/join/?list=food&src=post'
		);
		assert.equal(
			await visit.locator( '.abtb-quick,.abtb-next' ).count(),
			0
		);
		await visit.close();
		const edit = frame.getByRole( 'button', {
			name: 'Edit buttons together',
			exact: true,
		} );
		const update = quick.getByRole( 'button', { name: 'Update buttons' } );
		const readLabel = () =>
			page.evaluate(
				() =>
					window.wp.data
						.select( 'core/block-editor' )
						.getBlocks()[ 0 ].attributes.experimentLabel
			);
		const firstLabel = await readLabel();
		await edit.click();
		assert.ok( await update.isDisabled() );
		const b = quick.getByLabel( 'Button text B' );
		assert.equal( await b.inputValue(), 'Me & you <3' );
		await b.fill( 'Discard this change' );
		await destination.fill( '/discard/' );
		await quick.getByRole( 'button', { name: 'Cancel' } ).click();
		await edit.click();
		assert.equal( await b.inputValue(), 'Me & you <3' );
		assert.equal( await destination.inputValue(), expected[ 0 ].url );
		await b.fill( 'Get weekly recipes' );
		await destination.fill( '/subscribe/' );
		await update.click();
		await quick.waitFor( { state: 'hidden' } );
		const updated = Array( 2 ).fill( {
			url: '/subscribe/',
			className: 'abtest-cta',
		} );
		assert.deepEqual( await readButtons(), updated );
		assert.equal(
			await readLabel(),
			'Subscribe free / Get weekly recipes'
		);
		await page.evaluate( () =>
			window.wp.data.dispatch( 'core/editor' ).undo()
		);
		assert.deepEqual( await readButtons(), expected );
		assert.equal( await readLabel(), firstLabel );
		await page.evaluate( () =>
			window.wp.data.dispatch( 'core/editor' ).redo()
		);
		assert.deepEqual( await readButtons(), updated );
		await page.evaluate( () =>
			window.wp.data.dispatch( 'core/editor' ).savePost()
		);
		await page.reload();
		await edit.click();
		assert.equal( await b.inputValue(), 'Get weekly recipes' );
		await quick.getByRole( 'button', { name: 'Cancel' } ).click();
		assert.deepEqual( await readButtons(), updated );
		await insert( 3 );
		assert.ok( await quick.getByLabel( 'Button text C' ).isVisible() );
		await frame
			.getByText( 'Quick-start templates', { exact: true } )
			.click();
		await frame
			.getByRole( 'button', { name: 'Newsletter signup', exact: true } )
			.click();
		await quick.getByText( 'Replace sample links' ).waitFor();
		await page.evaluate( () => {
			const { data } = window.wp;
			const first = data.select( 'core/block-editor' ).getBlocks()[ 0 ]
				.innerBlocks[ 0 ];
			const buttons = first.innerBlocks.find(
				( block: any ) => block.name === 'core/buttons'
			);
			data.dispatch( 'core/block-editor' ).updateBlockAttributes(
				buttons.innerBlocks[ 0 ].clientId,
				{ url: '/preserve/' }
			);
		} );
		await destination.fill( '/target/' );
		await destination.press( 'Enter' );
		await quick.waitFor( { state: 'hidden' } );
		assert.deepEqual(
			( await readButtons() ).map(
				( item: { url: string } ) => item.url
			),
			[ '/preserve/', '/target/', '/target/' ]
		);
		await insert( 3 );
		await frame
			.getByText( 'Quick-start templates', { exact: true } )
			.click();
		await frame
			.getByRole( 'button', { name: 'Book a demo', exact: true } )
			.click();
		await quick.getByText( 'Replace sample links' ).waitFor();
		const goal = () =>
			page.evaluate(
				() =>
					window.wp.data
						.select( 'core/block-editor' )
						.getBlocks()[ 0 ].attributes.goalKey
			);
		assert.equal( await goal(), 'book_demo' );
		await page.evaluate( () =>
			window.wp.data.dispatch( 'core/editor' ).undo()
		);
		await quick.getByLabel( 'Button text C' ).waitFor( { timeout: 6000 } );
		assert.ok( ! ( await goal() ) );
		await quick.getByRole( 'button', { name: 'Use example text' } ).click();
		await destination.fill( '/triple/' );
		await create.click();
		await frame
			.locator( '.wp-block-abtest-block-test' )
			.first()
			.getByRole( 'button', { name: 'Edit buttons together' } )
			.click();
		await quick.getByLabel( 'Button text C' ).fill( 'Try C' );
		await destination.fill( '/all-three/' );
		await update.click();
		await quick.waitFor( { state: 'hidden' } );
		assert.deepEqual(
			await readButtons(),
			Array( 3 ).fill( { url: '/all-three/', className: 'abtest-cta' } )
		);
		assert.equal(
			await readLabel(),
			'Subscribe free / Send me the recipes / Try C'
		);
		assert.deepEqual( errors, [] );
		process.stdout.write(
			'Quick start, bulk editing, cancel, undo, reload, visitors and safe templates passed.\n'
		);
	} finally {
		await browser.close();
		runWp( [ 'post', 'delete', String( post ), '--force' ] );
	}
}
main().catch( ( error ) => {
	process.stderr.write( String( error.stack ?? error ) + '\n' );
	process.exitCode = 1;
} );
